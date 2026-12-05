/**
 * Prepares a self-contained, relocatable Python 3.12 + faster-whisper + SoundDevice
 * runtime under `build/whisper-runtime/` so packaged Windows builds ship built-in
 * open-source speech recognition & document parsing with zero user setup.
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const repoRoot = path.resolve(__dirname, '..');
const venvDir = path.join(repoRoot, '.venv-whisper');
const sitePackagesSrc = path.join(venvDir, 'Lib', 'site-packages');
const targetDir = path.join(repoRoot, 'build', 'whisper-runtime');
const stampPath = path.join(targetDir, '.runtime-ready.json');
const modelDir = path.join(repoRoot, '.whisper-models', 'models--Systran--faster-whisper-small.en');

const TOP_DLLS = [
  'python.exe',
  'python3.dll',
  'python312.dll',
  'vcruntime140.dll',
  'vcruntime140_1.dll',
  'LICENSE.txt',
];

const EXCLUDED_STDLIB_DIRS = new Set([
  'site-packages',
  'test',
  'tkinter',
  'idlelib',
  'ensurepip',
  'turtledemo',
  'lib2to3',
  'pydoc_data',
  'venv',
  '__pycache__',
]);

const EXCLUDED_SITE_PREFIXES = [
  'pip',
  'setuptools',
  'wheel',
  'google',
  'pytest',
];

function resolvePythonHome() {
  const cfgPath = path.join(venvDir, 'pyvenv.cfg');
  if (fs.existsSync(cfgPath)) {
    const cfg = fs.readFileSync(cfgPath, 'utf8');
    const match = cfg.match(/^\s*home\s*=\s*(.+)$/m);
    if (match) {
      const candidate = match[1].trim();
      if (fs.existsSync(path.join(candidate, 'python.exe'))) {
        return candidate;
      }
    }
  }
  if (process.env.PYTHON_HOME && fs.existsSync(path.join(process.env.PYTHON_HOME, 'python.exe'))) {
    return process.env.PYTHON_HOME;
  }
  if (fs.existsSync('C:\\Python312\\python.exe')) {
    return 'C:\\Python312';
  }
  const whereRes = spawnSync('where', ['python'], { encoding: 'utf8', windowsHide: true });
  if (whereRes.status === 0 && whereRes.stdout) {
    const first = whereRes.stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l && !/WindowsApps/i.test(l) && fs.existsSync(l));
    if (first) return path.dirname(first);
  }
  return null;
}

function copyFilteredDir(src, dst, { excludeNames = new Set(), excludePrefixes = [] } = {}) {
  fs.mkdirSync(dst, { recursive: true });
  const entries = fs.readdirSync(src, { withFileTypes: true });
  for (const entry of entries) {
    const name = entry.name;
    const lower = name.toLowerCase();
    if (lower === '__pycache__' || lower.endsWith('.pyc') || lower.endsWith('.pyo')) continue;
    if (excludeNames.has(name) || excludeNames.has(lower)) continue;
    if (excludePrefixes.some((p) => lower === p || lower.startsWith(`${p}-`) || lower.startsWith(`${p}.`))) {
      continue;
    }

    const srcPath = path.join(src, name);
    const dstPath = path.join(dst, name);
    if (entry.isDirectory()) {
      copyFilteredDir(srcPath, dstPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, dstPath);
    }
  }
}

function isRuntimeValid() {
  const pyExe = path.join(targetDir, 'python.exe');
  if (!fs.existsSync(pyExe) || !fs.existsSync(stampPath)) return false;
  try {
    const stamp = JSON.parse(fs.readFileSync(stampPath, 'utf8'));
    if (stamp.scriptVersion !== 1) return false;
  } catch (_) {
    return false;
  }
  const probe = spawnSync(
    pyExe,
    ['-I', '-c', 'import faster_whisper, ctranslate2, sounddevice, numpy, pypdf, docx; print("OK")'],
    { encoding: 'utf8', timeout: 60000, windowsHide: true }
  );
  return probe.status === 0 && (probe.stdout || '').includes('OK');
}

function main() {
  if (process.platform !== 'win32') {
    console.log('Non-Windows host detected; skipping Windows bundled whisper-runtime preparation.');
    return;
  }

  if (!fs.existsSync(sitePackagesSrc)) {
    throw new Error(`Missing .venv-whisper site-packages at ${sitePackagesSrc}`);
  }
  if (!fs.existsSync(modelDir)) {
    throw new Error(`Missing bundled small.en model directory at ${modelDir}`);
  }

  if (isRuntimeValid() && !process.argv.includes('--force')) {
    console.log('Bundled whisper-runtime already verified -> build/whisper-runtime');
    return;
  }

  const pyHome = resolvePythonHome();
  if (!pyHome) {
    throw new Error('Could not locate Python 3.12 runtime home to bundle build/whisper-runtime');
  }

  console.log(`Preparing standalone whisper-runtime from ${pyHome} + .venv-whisper...`);
  fs.rmSync(targetDir, { recursive: true, force: true });
  fs.mkdirSync(targetDir, { recursive: true });

  for (const file of TOP_DLLS) {
    const src = path.join(pyHome, file);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(targetDir, file));
    }
  }

  const dllsSrc = path.join(pyHome, 'DLLs');
  if (fs.existsSync(dllsSrc)) {
    copyFilteredDir(dllsSrc, path.join(targetDir, 'DLLs'), {
      excludeNames: new Set(['_tkinter.pyd', 'tcl86t.dll', 'tk86t.dll']),
    });
  }

  const stdlibSrc = path.join(pyHome, 'Lib');
  if (fs.existsSync(stdlibSrc)) {
    copyFilteredDir(stdlibSrc, path.join(targetDir, 'Lib'), {
      excludeNames: EXCLUDED_STDLIB_DIRS,
    });
  }

  const sitePackagesDst = path.join(targetDir, 'Lib', 'site-packages');
  copyFilteredDir(sitePackagesSrc, sitePackagesDst, {
    excludePrefixes: EXCLUDED_SITE_PREFIXES,
  });

  // Verify standalone isolated execution with zero external PYTHONPATH / registry dependency
  const pyExe = path.join(targetDir, 'python.exe');
  const testRes = spawnSync(
    pyExe,
    ['-I', '-c', 'import sys, faster_whisper, ctranslate2, sounddevice, numpy, pypdf, docx; print(sys.prefix)'],
    { encoding: 'utf8', timeout: 60000, windowsHide: true }
  );
  if (testRes.status !== 0) {
    throw new Error(`Bundled whisper-runtime verification failed (status=${testRes.status}):\n${(testRes.error && testRes.error.message) || ''}\n${testRes.stderr || testRes.stdout}`);
  }

  fs.writeFileSync(
    stampPath,
    JSON.stringify({
      scriptVersion: 1,
      builtAt: new Date().toISOString(),
      pythonHome: pyHome,
      verifiedPrefix: (testRes.stdout || '').trim(),
    }, null, 2),
    'utf8'
  );
  console.log('Verified self-contained whisper-runtime -> build/whisper-runtime');
}

main();
