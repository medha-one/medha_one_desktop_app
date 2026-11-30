const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { ENCRYPTED_PATH, deriveKey, isPlaceholder, isGeminiFormatKey } = require('../src/core/runtime-secrets');

function readEnvFile(envPath) {
  if (!fs.existsSync(envPath)) return {};
  const result = {};
  for (const rawLine of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    result[key] = val;
  }
  return result;
}

function main() {
  const repoEnv = readEnvFile(path.resolve(__dirname, '..', '.env'));
  const rawOr = String(process.env.OPENROUTER_API_KEY || repoEnv.OPENROUTER_API_KEY || '').trim();
  const rawGem = String(process.env.GEMINI_API_KEY || repoEnv.GEMINI_API_KEY || '').trim();

  let openrouterKey = '';
  let geminiKey = '';

  if (!isPlaceholder(rawOr)) {
    if (isGeminiFormatKey(rawOr)) {
      geminiKey = rawOr;
    } else {
      openrouterKey = rawOr;
    }
  }
  if (!isPlaceholder(rawGem) && !geminiKey) {
    geminiKey = rawGem;
  }

  let llmProvider = String(process.env.LLM_PROVIDER || repoEnv.LLM_PROVIDER || '').trim().toLowerCase();
  if (llmProvider === 'openrouter' && !openrouterKey && geminiKey) {
    llmProvider = 'gemini';
  } else if (llmProvider === 'gemini' && !geminiKey && openrouterKey) {
    llmProvider = 'openrouter';
  } else if (!llmProvider) {
    llmProvider = openrouterKey ? 'openrouter' : (geminiKey ? 'gemini' : 'openrouter');
  }

  const secretPayload = {
    llmProvider,
    openrouterKey,
    geminiKey,
    openrouterModel: String(repoEnv.OPENROUTER_MODEL || 'auto').trim() || 'auto'
  };

  if (!openrouterKey && !geminiKey) {
    console.warn('generate-runtime-secrets: no active API keys found in .env; skipping encrypted vault.');
    return;
  }

  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = deriveKey(salt);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(secretPayload), 'utf8');
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();

  const out = {
    v: 1,
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    data: ciphertext.toString('base64')
  };

  fs.writeFileSync(ENCRYPTED_PATH, JSON.stringify(out), 'utf8');
  console.log(`Generated encrypted backend runtime vault (${llmProvider}) -> ${path.relative(process.cwd(), ENCRYPTED_PATH)}`);
}

main();
