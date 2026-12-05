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
  return /^(your[-_].*[-_]here|placeholder|changeme|example)$/i.test(s) ||
    s.includes('your-project-ref');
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

function getSupabaseConfig({ includeSecret = false } = {}) {
  const secrets = getManagedSecrets();
  const pick = (envName, secretField) => {
    const e = String(process.env[envName] || '').trim();
    if (!isPlaceholder(e)) return e;
    const s = String(secrets[secretField] || '').trim();
    return !isPlaceholder(s) ? s : '';
  };

  const url = pick('SUPABASE_URL', 'supabaseUrl').replace(/\/+$/, '');
  const publishableKey =
    pick('SUPABASE_PUBLISHABLE_KEY', 'supabasePublishableKey') ||
    pick('SUPABASE_KEY', 'supabaseKey');
  const jwksUrl = pick('SUPABASE_JWKS_URL', 'supabaseJwksUrl') || (url ? `${url}/auth/v1/.well-known/jwks.json` : '');
  const webappUrl = pick('WEBAPP_URL', 'webappUrl') || 'https://medha-one.techycsr.dev';
  const environment = String(process.env.ENVIRONMENT || process.env.NODE_ENV || secrets.environment || 'production').trim().toLowerCase();
  const cfg = {
    url,
    publishableKey,
    jwksUrl,
    webappUrl,
    environment,
    configured: !!(url && publishableKey)
  };
  if (includeSecret) {
    cfg.secretKey = pick('SUPABASE_SECRET_KEY', 'supabaseSecretKey');
    cfg.databaseUrl = pick('DATABASE_URL', 'databaseUrl');
  }
  return cfg;
}

module.exports = {
  ENCRYPTED_PATH,
  APP_PEPPER,
  deriveKey,
  getManagedSecrets,
  getManagedKey,
  getManagedProvider,
  hasManagedLlmKey,
  getSupabaseConfig,
  isPlaceholder,
  isGeminiFormatKey
};
