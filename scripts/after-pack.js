const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

/**
 * Resolve rcedit-x64.exe / rcedit-ia32.exe from the electron-builder
 * winCodeSign cache without triggering 7za's darwin symlink extraction error
 * on Windows.
 */
function findRceditBinary(archName) {
  const exeName = archName === 'ia32' ? 'rcedit-ia32.exe' : 'rcedit-x64.exe';
  const localAppData = process.env.LOCALAPPDATA || '';
  const cacheDir = path.join(localAppData, 'electron-builder', 'Cache', 'winCodeSign');

  if (fs.existsSync(cacheDir)) {
    const entries = fs.readdirSync(cacheDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => path.join(cacheDir, d.name, exeName))
      .filter((p) => fs.existsSync(p));
    if (entries.length > 0) {
      return entries[0];
    }

    // Extract only rcedit binaries from any cached winCodeSign .7z archive if missing
    const archives = fs.readdirSync(cacheDir)
      .filter((f) => f.endsWith('.7z'))
      .map((f) => path.join(cacheDir, f));
    const sevenZip = path.resolve(
      __dirname,
      '..',
      'node_modules',
      '7zip-bin',
      'win',
      process.arch === 'ia32' ? 'ia32' : 'x64',
      '7za.exe'
    );
    if (archives.length > 0 && fs.existsSync(sevenZip)) {
      const targetDir = path.join(cacheDir, 'rcedit-only');
      fs.mkdirSync(targetDir, { recursive: true });
      execFileSync(sevenZip, ['e', '-y', archives[0], `-o${targetDir}`, 'rcedit-x64.exe', 'rcedit-ia32.exe'], {
        stdio: 'pipe',
        windowsHide: true
      });
      const extracted = path.join(targetDir, exeName);
      if (fs.existsSync(extracted)) {
        return extracted;
      }
    }
  }

  return null;
}

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') {
    return;
  }

  const archMap = { 0: 'ia32', 1: 'x64', 2: 'armv7l', 3: 'arm64' };
  const archName = typeof context.arch === 'number' ? (archMap[context.arch] || 'x64') : String(context.arch || 'x64');
  const productFilename = context.packager?.appInfo?.productFilename || 'Medha-one';
  const exePath = path.join(context.appOutDir, `${productFilename}.exe`);
  const iconPath = path.resolve(__dirname, '..', 'assests', 'icons', 'app-icon.ico');
  const pkg = require(path.resolve(__dirname, '..', 'package.json'));

  if (!fs.existsSync(exePath)) {
    throw new Error(`afterPack: EXE not found at ${exePath}`);
  }
  if (!fs.existsSync(iconPath)) {
    throw new Error(`afterPack: Icon not found at ${iconPath}`);
  }

  const rceditPath = findRceditBinary(archName);
  if (!rceditPath) {
    throw new Error(`afterPack: rcedit binary not found in electron-builder cache for ${archName}`);
  }

  const version = pkg.version || '1.0.0';
  execFileSync(
    rceditPath,
    [
      exePath,
      '--set-icon', iconPath,
      '--set-version-string', 'ProductName', productFilename,
      '--set-version-string', 'FileDescription', pkg.description || `${productFilename} AI Assistant`,
      '--set-version-string', 'CompanyName', pkg.author?.name || productFilename,
      '--set-file-version', version,
      '--set-product-version', version
    ],
    { stdio: 'pipe', windowsHide: true }
  );

  console.log(`  • afterPack       embedded icon & metadata (${archName}) -> ${path.relative(process.cwd(), exePath)}`);
};
