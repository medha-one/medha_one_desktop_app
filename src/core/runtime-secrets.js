const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ENCRYPTED_PATH = path.join(__dirname, '.runtime-secrets.enc');
// App-level derivation material combined with per-build salt stored alongside ciphertext
const APP_PEPPER = Buffer.from('Medha-one::BackendCredentialVault::v1::2026', 'utf8');

let cachedSecrets = null;

function isPlaceholder(val) {
  const s = String(val || '').trim();
  if (!s) return true;
  return /^(your[-_].*[-_]here|placeholder|changeme|example)$/i.test(s);
}

function isGeminiFormatKey(val) {
  return /^(AIza|AQ\.)/i.test(String(val || '').trim());
}

function deriveKey(salt) {
  return crypto.scryptSync(APP_PEPPER, salt, 32);
}

function getManagedSecrets() {
  if (cachedSecrets !== null) {
    return cachedSecrets;
  }

  try {
    if (!fs.existsSync(ENCRYPTED_PATH)) {
      cachedSecrets = {};
      return cachedSecrets;
    }

    const payload = JSON.parse(fs.readFileSync(ENCRYPTED_PATH, 'utf8'));
    if (!payload || !payload.salt || !payload.iv || !payload.tag || !payload.data) {
      cachedSecrets = {};
      return cachedSecrets;
    }

    const salt = Buffer.from(payload.salt, 'base64');
    const iv = Buffer.from(payload.iv, 'base64');
    const tag = Buffer.from(payload.tag, 'base64');
    const ciphertext = Buffer.from(payload.data, 'base64');

    const key = deriveKey(salt);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);

    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    const parsed = JSON.parse(plaintext);

    cachedSecrets = parsed && typeof parsed === 'object' ? parsed : {};
    return cachedSecrets;
  } catch (_) {
    cachedSecrets = {};
    return cachedSecrets;
  }
}

function getManagedKey(service) {
  const secrets = getManagedSecrets();
  const target = String(service || '').toUpperCase();
  if (target === 'OPENROUTER') {
    const k = String(secrets.openrouterKey || '').trim();
    return !isPlaceholder(k) && !isGeminiFormatKey(k) ? k : '';
  }
  if (target === 'GEMINI') {
    const k = String(secrets.geminiKey || '').trim();
    if (!isPlaceholder(k)) return k;
    const or = String(secrets.openrouterKey || '').trim();
    return isGeminiFormatKey(or) ? or : '';
  }
  return '';
}

function getManagedProvider() {
  const secrets = getManagedSecrets();
  const explicit = String(secrets.llmProvider || '').trim().toLowerCase();
  const hasOr = !!getManagedKey('OPENROUTER');
  const hasGem = !!getManagedKey('GEMINI');
  if (explicit === 'openrouter' && hasOr) return 'openrouter';
  if (explicit === 'gemini' && hasGem) return 'gemini';
  if (hasOr) return 'openrouter';
  if (hasGem) return 'gemini';
  return null;
}

function hasManagedLlmKey() {
  const provider = getManagedProvider();
  return {
    configured: !!provider,
    provider
  };
}

module.exports = {
  ENCRYPTED_PATH,
  APP_PEPPER,
  deriveKey,
  getManagedSecrets,
  getManagedKey,
  getManagedProvider,
  hasManagedLlmKey,
  isPlaceholder,
  isGeminiFormatKey
};
