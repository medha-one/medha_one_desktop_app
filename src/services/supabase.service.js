const crypto = require('crypto');
const EventEmitter = require('events');
const fs = require('fs');
const http = require('http');
const https = require('https');
const path = require('path');
const tls = require('tls');
const runtimeSecrets = require('../core/runtime-secrets');
const logger = require('../core/logger').createServiceLogger('SUPABASE');

/**
 * Minimal RFC 6455 WebSocket client over TLS/TCP using Node built-ins so
 * Supabase Realtime works in both dev and packaged Electron builds without
 * requiring an external WebSocket dependency.
 */
class MinimalRealtimeSocket extends EventEmitter {
  constructor(urlString) {
    super();
    this.url = new URL(urlString);
    this.socket = null;
    this.buffer = Buffer.alloc(0);
    this.readyState = 0; // 0 CONNECTING, 1 OPEN, 3 CLOSED
    this._connect();
  }

  _connect() {
    const isSecure = this.url.protocol === 'wss:';
    const port = Number(this.url.port || (isSecure ? 443 : 80));
    const host = this.url.hostname;
    const key = crypto.randomBytes(16).toString('base64');
    const pathAndQuery = `${this.url.pathname || '/'}${this.url.search || ''}`;

    const onConnected = () => {
      const req = [
        `GET ${pathAndQuery} HTTP/1.1`,
        `Host: ${host}${this.url.port ? `:${this.url.port}` : ''}`,
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Key: ${key}`,
        'Sec-WebSocket-Version: 13',
        '',
        ''
      ].join('\r\n');
      this.socket.write(req);
    };

    this.socket = isSecure
      ? tls.connect({ host, port, servername: host }, onConnected)
      : require('net').connect({ host, port }, onConnected);

    let handshakeDone = false;
    this.socket.on('data', (chunk) => {
      this.buffer = Buffer.concat([this.buffer, chunk]);
      if (!handshakeDone) {
        const headerEnd = this.buffer.indexOf('\r\n\r\n');
        if (headerEnd === -1) return;
        const headerStr = this.buffer.slice(0, headerEnd).toString('utf8');
        this.buffer = this.buffer.slice(headerEnd + 4);
        if (!/^HTTP\/1\.[01]\s+101\b/i.test(headerStr)) {
          this.close();
          this.emit('error', new Error(`WebSocket upgrade failed: ${headerStr.split('\r\n')[0]}`));
          return;
        }
        handshakeDone = true;
        this.readyState = 1;
        this.emit('open');
      }
      this._drainFrames();
    });

    this.socket.on('error', (err) => this.emit('error', err));
    this.socket.on('close', () => {
      if (this.readyState !== 3) {
        this.readyState = 3;
        this.emit('close');
      }
    });
  }

  _drainFrames() {
    while (this.buffer.length >= 2) {
      const b0 = this.buffer[0];
      const b1 = this.buffer[1];
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f;
      let offset = 2;

      if (len === 126) {
        if (this.buffer.length < 4) return;
        len = this.buffer.readUInt16BE(2);
        offset = 4;
      } else if (len === 127) {
        if (this.buffer.length < 10) return;
        const hi = this.buffer.readUInt32BE(2);
        const lo = this.buffer.readUInt32BE(6);
        len = hi * 4294967296 + lo;
        offset = 10;
      }

      const maskLen = masked ? 4 : 0;
      if (this.buffer.length < offset + maskLen + len) return;

      let payload = this.buffer.slice(offset + maskLen, offset + maskLen + len);
      if (masked) {
        const mask = this.buffer.slice(offset, offset + 4);
        const unmasked = Buffer.alloc(len);
        for (let i = 0; i < len; i++) {
          unmasked[i] = payload[i] ^ mask[i % 4];
        }
        payload = unmasked;
      }
      this.buffer = this.buffer.slice(offset + maskLen + len);

      if (opcode === 0x8) {
        this.close();
        return;
      }
      if (opcode === 0x9) {
        this._sendFrame(0xA, payload);
        continue;
      }
      if (opcode === 0x1 || opcode === 0x2 || opcode === 0x0) {
        this.emit('message', payload.toString('utf8'));
      }
    }
  }

  _sendFrame(opcode, dataBuf) {
    if (!this.socket || this.readyState !== 1) return;
    const payload = Buffer.isBuffer(dataBuf) ? dataBuf : Buffer.from(String(dataBuf), 'utf8');
    const len = payload.length;
    const mask = crypto.randomBytes(4);
    let header;
    if (len < 126) {
      header = Buffer.alloc(2);
      header[0] = 0x80 | opcode;
      header[1] = 0x80 | len;
    } else if (len < 65536) {
      header = Buffer.alloc(4);
      header[0] = 0x80 | opcode;
      header[1] = 0x80 | 126;
      header.writeUInt16BE(len, 2);
    } else {
      header = Buffer.alloc(10);
      header[0] = 0x80 | opcode;
      header[1] = 0x80 | 127;
      header.writeUInt32BE(0, 2);
      header.writeUInt32BE(len, 6);
    }
    const maskedPayload = Buffer.alloc(len);
    for (let i = 0; i < len; i++) {
      maskedPayload[i] = payload[i] ^ mask[i % 4];
    }
    try {
      this.socket.write(Buffer.concat([header, mask, maskedPayload]));
    } catch (_) {}
  }

  send(text) {
    this._sendFrame(0x1, Buffer.from(String(text), 'utf8'));
  }

  close() {
    if (this.readyState === 3) return;
    this.readyState = 3;
    try {
      if (this.socket && !this.socket.destroyed) {
        this.socket.destroy();
      }
    } catch (_) {}
    this.emit('close');
  }
}

function base64UrlEncode(buf) {
  return Buffer.from(buf)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function base64UrlDecode(str) {
  const padded = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

class SupabaseService extends EventEmitter {
  constructor() {
    super();
    this.session = null;
    this.user = null;
    this.publicUser = null;
    this.publicUserId = null;
    this.profile = null;
    this.cloudSummary = {
      resume: null,
      questionCount: 0,
      sessionCount: 0,
      lastSyncedAt: null
    };
    this._jwksCache = { keys: [], fetchedAt: 0 };
    this._activeOAuthServer = null;
    this._activeOAuthReject = null;
    this._localWebServer = null;
    this._localWebPort = null;
    this._activeSessionId = null;
    this._realtimeSocket = null;
    this._realtimeHeartbeat = null;
    this._realtimeReconnectTimer = null;
    this._realtimeTopic = null;
    this._realtimeRef = 0;
    this._realtimeConnected = false;
    this._realtimeBackoffMs = 2000;
    this._syncPollTimer = null;
    this.sessionPath = this._resolveSessionPath();
  }

  _resolveSessionPath() {
    try {
      const { app } = require('electron');
      if (app && typeof app.getPath === 'function') {
        return path.join(app.getPath('userData'), 'auth-session.json');
      }
    } catch (_) {
      // Running outside Electron (CLI / tests)
    }
    return path.join(process.cwd(), '.medha-one-auth-session.json');
  }

  _getConfig() {
    return runtimeSecrets.getSupabaseConfig({ includeSecret: true });
  }

  isConfigured() {
    return this._getConfig().configured;
  }

  isAuthenticated() {
    return !!(this.session && this.session.access_token && this.user && this.user.email);
  }

  getAuthStatus() {
    const cfg = this._getConfig();
    const meta = this.user?.user_metadata || {};
    const appMeta = this.user?.app_metadata || {};
    const rawWebUrl = String(cfg.webappUrl || '').trim();
    const resolvedWebappUrl = this._localWebPort
      ? `http://127.0.0.1:${this._localWebPort}`
      : (rawWebUrl.toLowerCase() === 'local'
        ? 'http://127.0.0.1:4173'
        : (rawWebUrl || 'https://medha-one.techycsr.dev'));
    return {
      configured: cfg.configured,
      supabaseUrl: cfg.url || '',
      environment: cfg.environment || 'development',
      authenticated: this.isAuthenticated(),
      realtimeConnected: !!this._realtimeConnected,
      webappUrl: resolvedWebappUrl,
      syncToken: this.profile?.sync_token || null,
      user: this.user ? {
        id: this.user.id,
        publicUserId: this.publicUserId || this.user.id,
        email: this.user.email,
        fullName: this.publicUser?.full_name || meta.full_name || meta.name || this.user.email?.split('@')[0] || 'User',
        avatarUrl: meta.avatar_url || meta.picture || '',
        provider: appMeta.provider || 'email',
        planType: this.publicUser?.plan_type || 'starter',
        isVerified: Boolean(this.publicUser?.is_verified || this.user.email_confirmed_at || this.user.confirmed_at)
      } : null,
      profile: this.profile || null,
      cloudSummary: this.cloudSummary
    };
  }

  _httpRequest(urlString, { method = 'GET', headers = {}, body = null, timeoutMs = 15000 } = {}) {
    return new Promise((resolve, reject) => {
      const url = new URL(urlString);
      const client = url.protocol === 'http:' ? http : https;
      const payload = body === null || body === undefined
        ? null
        : (typeof body === 'string' ? body : JSON.stringify(body));

      const reqHeaders = { ...headers };
      if (payload !== null && !reqHeaders['Content-Type']) {
        reqHeaders['Content-Type'] = 'application/json';
      }
      if (payload !== null) {
        reqHeaders['Content-Length'] = Buffer.byteLength(payload);
      }

      const req = client.request(url, { method, headers: reqHeaders, timeout: timeoutMs }, (res) => {
        let raw = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => { raw += chunk; });
        res.on('end', () => {
          let parsed = null;
          try {
            parsed = raw ? JSON.parse(raw) : null;
          } catch (_) {
            parsed = raw;
          }
          resolve({ status: res.statusCode, data: parsed, raw });
        });
      });

      req.on('error', (err) => reject(err));
      req.on('timeout', () => {
        req.destroy();
        reject(new Error('Supabase request timed out'));
      });
      if (payload !== null) req.write(payload);
      req.end();
    });
  }

  _extractAuthError(resp, fallback) {
    const d = resp?.data;
    if (d && typeof d === 'object') {
      return d.error_description || d.msg || d.message || d.error || fallback;
    }
    return fallback;
  }

  _authHeaders(accessToken = null, useSecret = false) {
    const cfg = this._getConfig();
    const key = useSecret && cfg.secretKey ? cfg.secretKey : cfg.publishableKey;
    const headers = {
      apikey: key,
      Accept: 'application/json'
    };
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    } else if (useSecret && cfg.secretKey) {
      headers.Authorization = `Bearer ${cfg.secretKey}`;
    }
    return headers;
  }

  async _fetchJwks(force = false) {
    const cfg = this._getConfig();
    if (!cfg.jwksUrl) return [];
    const ageMs = Date.now() - this._jwksCache.fetchedAt;
    if (!force && this._jwksCache.keys.length > 0 && ageMs < 10 * 60 * 1000) {
      return this._jwksCache.keys;
    }
    const resp = await this._httpRequest(cfg.jwksUrl, { timeoutMs: 10000 });
    if (resp.status === 200 && resp.data && Array.isArray(resp.data.keys)) {
      this._jwksCache = { keys: resp.data.keys, fetchedAt: Date.now() };
      return this._jwksCache.keys;
    }
    return this._jwksCache.keys;
  }

  async verifyJwt(token) {
    if (!token || typeof token !== 'string') {
      throw new Error('Missing JWT access token');
    }
    const parts = token.split('.');
    if (parts.length !== 3) {
      throw new Error('Malformed JWT');
    }
    const header = JSON.parse(base64UrlDecode(parts[0]).toString('utf8'));
    const payload = JSON.parse(base64UrlDecode(parts[1]).toString('utf8'));

    const now = Math.floor(Date.now() / 1000);
    if (payload.exp && now >= payload.exp + 30) {
      throw new Error('JWT expired');
    }

    const cfg = this._getConfig();
    if (cfg.url && payload.iss && !String(payload.iss).startsWith(`${cfg.url}/auth/v1`)) {
      throw new Error('Unexpected JWT issuer');
    }

    // Verify asymmetric JWTs against SUPABASE_JWKS_URL (ES256 / RS256)
    if (header.alg === 'ES256' || header.alg === 'RS256') {
      let keys = await this._fetchJwks(false);
      let jwk = keys.find((k) => !header.kid || k.kid === header.kid);
      if (!jwk) {
        keys = await this._fetchJwks(true);
        jwk = keys.find((k) => !header.kid || k.kid === header.kid);
      }
      if (!jwk) {
        throw new Error('Matching JWKS public key not found');
      }

      const publicKey = crypto.createPublicKey({ key: jwk, format: 'jwk' });
      const signingInput = Buffer.from(`${parts[0]}.${parts[1]}`, 'utf8');
      const signature = base64UrlDecode(parts[2]);

      const verifyOpts = header.alg === 'ES256'
        ? { key: publicKey, dsaEncoding: 'ieee-p1363' }
        : publicKey;

      const valid = crypto.verify('sha256', signingInput, verifyOpts, signature);
      if (!valid) {
        throw new Error('Invalid JWT signature');
      }
    }

    return payload;
  }

  _persistSession() {
    try {
      const dir = path.dirname(this.sessionPath);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

      if (!this.session) {
        if (fs.existsSync(this.sessionPath)) fs.unlinkSync(this.sessionPath);
        return;
      }

      const serialized = JSON.stringify({
        session: this.session,
        user: this.user,
        publicUserId: this.publicUserId,
        profile: this.profile
      });

      let envelope;
      try {
        const { safeStorage } = require('electron');
        if (safeStorage && safeStorage.isEncryptionAvailable()) {
          envelope = {
            encrypted: true,
            payload: safeStorage.encryptString(serialized).toString('base64')
          };
        }
      } catch (_) { /* ignore */ }

      if (!envelope) {
        envelope = {
          encrypted: false,
          payload: Buffer.from(serialized, 'utf8').toString('base64')
        };
      }

      fs.writeFileSync(this.sessionPath, JSON.stringify(envelope), 'utf8');
    } catch (error) {
      logger.warn('Failed to persist auth session', { error: error.message });
    }
  }

  _loadPersistedSession() {
    try {
      if (!fs.existsSync(this.sessionPath)) return null;
      const envelope = JSON.parse(fs.readFileSync(this.sessionPath, 'utf8'));
      if (!envelope || !envelope.payload) return null;

      let jsonText;
      if (envelope.encrypted) {
        const { safeStorage } = require('electron');
        if (!safeStorage || !safeStorage.isEncryptionAvailable()) return null;
        jsonText = safeStorage.decryptString(Buffer.from(envelope.payload, 'base64'));
      } else {
        jsonText = Buffer.from(envelope.payload, 'base64').toString('utf8');
      }

      const parsed = JSON.parse(jsonText);
      return parsed && parsed.session ? parsed : null;
    } catch (error) {
      logger.warn('Failed to read saved auth session', { error: error.message });
      return null;
    }
  }

  async restoreSession() {
    if (!this.isConfigured()) {
      return this.getAuthStatus();
    }

    const saved = this._loadPersistedSession();
    if (!saved || !saved.session) {
      return this.getAuthStatus();
    }

    this.session = saved.session;
    this.user = saved.user || saved.session.user || null;
    this.publicUserId = saved.publicUserId || null;
    this.profile = saved.profile || null;

    const expiresAt = Number(this.session.expires_at || 0);
    const now = Math.floor(Date.now() / 1000);

    try {
      if (expiresAt && now >= expiresAt - 90) {
        await this.refreshSession();
      } else if (this.session.access_token) {
        await this.verifyJwt(this.session.access_token);
        await this._syncUserAndProfile(this.user).catch((e) => {
          logger.debug('Background profile sync skipped on boot', { error: e.message });
        });
        await this.fetchAccountDetails({ skipEmit: true }).catch(() => {});
        this.connectRealtime();
      }
    } catch (error) {
      logger.warn('Saved session invalid/expired; attempting refresh or sign out', { error: error.message });
      if (this.session?.refresh_token) {
        try {
          await this.refreshSession();
        } catch (refreshErr) {
          logger.warn('Session refresh failed; user must sign in again', { error: refreshErr.message });
          this._clearLocalSession();
        }
      } else {
        this._clearLocalSession();
      }
    }

    return this.getAuthStatus();
  }

  _clearLocalSession() {
    this.disconnectRealtime();
    this.session = null;
    this.user = null;
    this.publicUser = null;
    this.publicUserId = null;
    this.profile = null;
    this.cloudSummary = {
      resume: null,
      questionCount: 0,
      sessionCount: 0,
      lastSyncedAt: null
    };
    this._activeSessionId = null;
    this._persistSession();
  }

  async _applyAuthenticatedSession(tokenPayload) {
    const accessToken = tokenPayload?.access_token;
    if (!accessToken) {
      throw new Error('Authentication did not return an access token');
    }

    await this.verifyJwt(accessToken);

    let authUser = tokenPayload.user;
    if (!authUser || !authUser.email) {
      const cfg = this._getConfig();
      const userResp = await this._httpRequest(`${cfg.url}/auth/v1/user`, {
        method: 'GET',
        headers: this._authHeaders(accessToken)
      });
      if (userResp.status === 200 && userResp.data) {
        authUser = userResp.data;
      }
    }

    if (!authUser || !authUser.id) {
      throw new Error('Could not resolve authenticated user profile');
    }

    const expiresAt = tokenPayload.expires_at ||
      (tokenPayload.expires_in ? Math.floor(Date.now() / 1000) + Number(tokenPayload.expires_in) : 0);

    this.session = {
      access_token: accessToken,
      refresh_token: tokenPayload.refresh_token || '',
      token_type: tokenPayload.token_type || 'bearer',
      expires_in: tokenPayload.expires_in || 3600,
      expires_at: expiresAt
    };
    this.user = authUser;

    try {
      await this._syncUserAndProfile(authUser);
      await this.fetchAccountDetails({ skipEmit: true });
    } catch (syncErr) {
      logger.warn('Supabase user/profile sync warning', { error: syncErr.message });
    }

    this._persistSession();
    this.connectRealtime();
    const status = this.getAuthStatus();
    this.emit('auth-changed', status);
    this.emit('account-updated', status);
    this.broadcastRealtimeSync('desktop-login');
    logger.info('User authenticated with Supabase', {
      email: status.user?.email,
      provider: status.user?.provider
    });
    return status;
  }

  async checkConnection() {
    const cfg = this._getConfig();
    if (!cfg.configured) {
      return {
        ok: false,
        configured: false,
        reachable: false,
        supabaseUrl: cfg.url || '',
        environment: cfg.environment || 'development',
        error: 'Supabase URL or publishable key is missing'
      };
    }

    const resp = await this._httpRequest(`${cfg.url}/auth/v1/settings`, {
      method: 'GET',
      headers: this._authHeaders(),
      timeoutMs: 8000
    });

    if (resp.status !== 200 || !resp.data) {
      return {
        ok: false,
        configured: true,
        reachable: false,
        supabaseUrl: cfg.url,
        environment: cfg.environment,
        error: this._extractAuthError(resp, `Supabase returned HTTP ${resp.status}`)
      };
    }

    const ext = resp.data.external || {};
    return {
      ok: true,
      configured: true,
      reachable: true,
      supabaseUrl: cfg.url,
      environment: cfg.environment,
      providers: {
        email: Boolean(ext.email),
        google: Boolean(ext.google)
      },
      mailerAutoconfirm: Boolean(resp.data.mailer_autoconfirm),
      hasSecretKey: Boolean(cfg.secretKey),
      hasDatabaseUrl: Boolean(cfg.databaseUrl)
    };
  }

  async refreshSession() {
    const cfg = this._getConfig();
    if (!cfg.configured || !this.session?.refresh_token) {
      throw new Error('No refresh token available');
    }

    const resp = await this._httpRequest(`${cfg.url}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: this._authHeaders(),
      body: { refresh_token: this.session.refresh_token }
    });

    if (resp.status !== 200 || !resp.data?.access_token) {
      throw new Error(this._extractAuthError(resp, 'Failed to refresh session'));
    }

    return await this._applyAuthenticatedSession(resp.data);
  }

  async signInWithEmail(email, password) {
    const cfg = this._getConfig();
    if (!cfg.configured) {
      throw new Error('Supabase configuration is missing');
    }
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanEmail || !password) {
      throw new Error('Please enter both email and password');
    }

    const resp = await this._httpRequest(`${cfg.url}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: this._authHeaders(),
      body: { email: cleanEmail, password: String(password) }
    });

    if (resp.status !== 200 || !resp.data?.access_token) {
      throw new Error(this._extractAuthError(resp, 'Invalid email or password'));
    }

    const status = await this._applyAuthenticatedSession(resp.data);
    return { success: true, ...status };
  }

  async signUpWithEmail({ fullName, email, password }) {
    const cfg = this._getConfig();
    if (!cfg.configured) {
      throw new Error('Supabase configuration is missing');
    }
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanName = String(fullName || '').trim() || cleanEmail.split('@')[0];
    if (!cleanEmail || !password) {
      throw new Error('Please enter name, email, and password');
    }
    if (String(password).length < 6) {
      throw new Error('Password must be at least 6 characters');
    }

    const resp = await this._httpRequest(`${cfg.url}/auth/v1/signup`, {
      method: 'POST',
      headers: this._authHeaders(),
      body: {
        email: cleanEmail,
        password: String(password),
        data: { full_name: cleanName }
      }
    });

    if (resp.status >= 400) {
      throw new Error(this._extractAuthError(resp, 'Could not create account'));
    }

    const data = resp.data || {};
    const returnedUser = data.user || (data.id ? data : null);
    if (
      !data.access_token &&
      returnedUser &&
      Array.isArray(returnedUser.identities) &&
      returnedUser.identities.length === 0
    ) {
      throw new Error('An account with this email already exists. Please switch to Log In.');
    }

    if (data.access_token) {
      const status = await this._applyAuthenticatedSession(data);
      return { success: true, needsEmailVerification: false, ...status };
    }

    // Ensure a pre-provisioned public.users record exists if secret key is configured
    if (returnedUser && returnedUser.id) {
      await this._syncUserAndProfile({
        ...returnedUser,
        email: cleanEmail,
        user_metadata: { ...(returnedUser.user_metadata || {}), full_name: cleanName }
      }).catch(() => {});
    }

    // Supabase has mailer_autoconfirm=false: prompt user to confirm email/code
    return {
      success: true,
      authenticated: false,
      needsEmailVerification: true,
      email: cleanEmail,
      message: `Account created! Check ${cleanEmail} for the verification link or 6-digit code.`
    };
  }

  async verifyEmailOtp(email, token) {
    const cfg = this._getConfig();
    if (!cfg.configured) throw new Error('Supabase configuration is missing');
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanToken = String(token || '').trim();
    if (!cleanEmail || !cleanToken) {
      throw new Error('Enter the verification code from your email');
    }

    const resp = await this._httpRequest(`${cfg.url}/auth/v1/verify`, {
      method: 'POST',
      headers: this._authHeaders(),
      body: { email: cleanEmail, token: cleanToken, type: 'signup' }
    });

    if (resp.status !== 200 || !resp.data?.access_token) {
      throw new Error(this._extractAuthError(resp, 'Invalid or expired verification code'));
    }

    const status = await this._applyAuthenticatedSession(resp.data);
    return { success: true, ...status };
  }

  async resendVerification(email) {
    const cfg = this._getConfig();
    if (!cfg.configured) throw new Error('Supabase configuration is missing');
    const cleanEmail = String(email || '').trim().toLowerCase();
    const resp = await this._httpRequest(`${cfg.url}/auth/v1/resend`, {
      method: 'POST',
      headers: this._authHeaders(),
      body: { email: cleanEmail, type: 'signup' }
    });
    if (resp.status >= 400) {
      throw new Error(this._extractAuthError(resp, 'Failed to resend verification email'));
    }
    return { success: true, message: `Verification email resent to ${cleanEmail}` };
  }

  cancelGoogleAuth() {
    if (this._activeOAuthServer) {
      try { this._activeOAuthServer.close(); } catch (_) {}
      this._activeOAuthServer = null;
    }
    if (this._activeOAuthReject) {
      try { this._activeOAuthReject(new Error('Google sign-in canceled')); } catch (_) {}
      this._activeOAuthReject = null;
    }
  }

  async signInWithGoogle() {
    const cfg = this._getConfig();
    if (!cfg.configured) {
      throw new Error('Supabase configuration is missing');
    }

    this.cancelGoogleAuth();

    const codeVerifier = base64UrlEncode(crypto.randomBytes(32));
    const codeChallenge = base64UrlEncode(
      crypto.createHash('sha256').update(codeVerifier).digest()
    );

    const callbackPage = (title, detail, isError = false) => `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>${title}</title>
<style>
  body{margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#0a0b0e;color:#f3f4f6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;}
  .card{max-width:420px;padding:30px;border-radius:14px;background:rgba(24,28,36,0.9);border:1px solid rgba(255,255,255,0.14);text-align:center;}
  h2{margin:0 0 10px;font-size:20px;color:${isError ? '#f87171' : '#4ade80'};}
  p{margin:0;color:#9ca3af;font-size:14px;line-height:1.5;}
</style></head>
<body><div class="card"><h2>${title}</h2><p>${detail}</p></div></body></html>`;

    return new Promise((resolve, reject) => {
      let settled = false;
      let timeoutId = null;

      const cleanup = () => {
        if (timeoutId) clearTimeout(timeoutId);
        if (this._activeOAuthServer === server) this._activeOAuthServer = null;
        if (this._activeOAuthReject === fail) this._activeOAuthReject = null;
        try { server.close(); } catch (_) {}
      };

      const fail = (err) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err instanceof Error ? err : new Error(String(err)));
      };

      const succeed = async (tokenPayload) => {
        try {
          const status = await this._applyAuthenticatedSession(tokenPayload);
          if (settled) return;
          settled = true;
          cleanup();
          resolve({ success: true, ...status });
        } catch (err) {
          fail(err);
        }
      };

      this._activeOAuthReject = fail;

      const server = http.createServer(async (req, res) => {
        try {
          const reqUrl = new URL(req.url, 'http://127.0.0.1');

          if (reqUrl.pathname === '/auth/callback' && req.method === 'GET') {
            const errParam = reqUrl.searchParams.get('error_description') || reqUrl.searchParams.get('error');
            const authCode = reqUrl.searchParams.get('code');

            if (errParam) {
              res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
              res.end(callbackPage('Google Sign-In Failed', errParam, true));
              fail(new Error(errParam));
              return;
            }

            if (authCode) {
              const tokenResp = await this._httpRequest(`${cfg.url}/auth/v1/token?grant_type=pkce`, {
                method: 'POST',
                headers: this._authHeaders(),
                body: { auth_code: authCode, code_verifier: codeVerifier }
              });

              if (tokenResp.status !== 200 || !tokenResp.data?.access_token) {
                const msg = this._extractAuthError(tokenResp, 'Failed to exchange Google OAuth code');
                res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
                res.end(callbackPage('Google Sign-In Failed', msg, true));
                fail(new Error(msg));
                return;
              }

              res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
              res.end(callbackPage('Signed in to Medha-one', 'Authentication complete. You can close this browser tab and return to Medha-one.'));
              await succeed(tokenResp.data);
              return;
            }

            // Fallback when implicit hash fragment (#access_token=...) is returned
            res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Completing Sign-In</title></head>
<body style="background:#0a0b0e;color:#f3f4f6;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;">
<p id="msg">Completing Google Sign-In...</p>
<script>
(function(){
  var hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  var access_token = hash.get('access_token');
  var refresh_token = hash.get('refresh_token') || '';
  var expires_in = Number(hash.get('expires_in') || 3600);
  if (access_token) {
    fetch('/auth/callback/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ access_token: access_token, refresh_token: refresh_token, expires_in: expires_in })
    }).then(function(){
      document.getElementById('msg').textContent = 'Signed in to Medha-one! You can close this tab.';
    });
  } else {
    document.getElementById('msg').textContent = 'No session token received. Please return to Medha-one and try again.';
  }
})();
</script></body></html>`);
            return;
          }

          if (reqUrl.pathname === '/auth/callback/token' && req.method === 'POST') {
            let body = '';
            req.on('data', (c) => { body += c; });
            req.on('end', async () => {
              try {
                const payload = JSON.parse(body || '{}');
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ ok: true }));
                await succeed(payload);
              } catch (e) {
                res.writeHead(400);
                res.end(JSON.stringify({ ok: false }));
                fail(e);
              }
            });
            return;
          }

          res.writeHead(404);
          res.end('Not found');
        } catch (err) {
          fail(err);
        }
      });

      this._activeOAuthServer = server;

      server.listen(0, '127.0.0.1', async () => {
        try {
          const { port } = server.address();
          const redirectTo = `http://127.0.0.1:${port}/auth/callback`;
          const authorizeUrl = `${cfg.url}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(redirectTo)}&code_challenge=${encodeURIComponent(codeChallenge)}&code_challenge_method=s256`;

          timeoutId = setTimeout(() => {
            fail(new Error('Google sign-in timed out after 3 minutes. Please try again.'));
          }, 180000);

          const { shell } = require('electron');
          await shell.openExternal(authorizeUrl);
          logger.info('Opened browser for Supabase Google OAuth PKCE flow', { port });
        } catch (err) {
          fail(err);
        }
      });

      server.on('error', (err) => fail(err));
    });
  }

  async signOut() {
    const cfg = this._getConfig();
    const token = this.session?.access_token;
    if (cfg.configured && token) {
      try {
        await this._httpRequest(`${cfg.url}/auth/v1/logout`, {
          method: 'POST',
          headers: this._authHeaders(token)
        });
      } catch (_) { /* ignore remote logout failures */ }
    }
    this._clearLocalSession();
    const status = this.getAuthStatus();
    this.emit('auth-changed', status);
    logger.info('User signed out');
    return { success: true, ...status };
  }

  async _syncUserAndProfile(authUser) {
    const cfg = this._getConfig();
    if (!cfg.configured || !cfg.secretKey || !authUser?.email) return null;

    const cleanEmail = String(authUser.email).trim().toLowerCase();
    const meta = authUser.user_metadata || {};
    const fullName = meta.full_name || meta.name || cleanEmail.split('@')[0];
    const isVerified = Boolean(authUser.email_confirmed_at || authUser.confirmed_at);

    // Look up by email first so desktop & web share the exact same public.users row
    const existingResp = await this._httpRequest(
      `${cfg.url}/rest/v1/users?email=eq.${encodeURIComponent(cleanEmail)}&select=*&limit=1`,
      { method: 'GET', headers: this._authHeaders(null, true) }
    );

    let publicUser = Array.isArray(existingResp.data) ? existingResp.data[0] : null;
    if (!publicUser) {
      const insertResp = await this._httpRequest(`${cfg.url}/rest/v1/users`, {
        method: 'POST',
        headers: {
          ...this._authHeaders(null, true),
          Prefer: 'return=representation'
        },
        body: {
          id: authUser.id,
          email: cleanEmail,
          full_name: fullName,
          plan_type: 'starter',
          is_active: true,
          is_verified: isVerified
        }
      });
      if (insertResp.status >= 400) {
        logger.warn('Failed to insert public.users row', { status: insertResp.status, data: insertResp.data });
      }
      publicUser = Array.isArray(insertResp.data) ? insertResp.data[0] : insertResp.data;
    } else {
      const userPatch = {
        is_active: true,
        updated_at: new Date().toISOString()
      };
      if (!publicUser.full_name && fullName) userPatch.full_name = fullName;
      if (isVerified && !publicUser.is_verified) userPatch.is_verified = true;
      await this._httpRequest(
        `${cfg.url}/rest/v1/users?id=eq.${encodeURIComponent(publicUser.id)}`,
        {
          method: 'PATCH',
          headers: this._authHeaders(null, true),
          body: userPatch
        }
      ).catch(() => {});
    }

    this.publicUser = publicUser || null;
    this.publicUserId = publicUser?.id || authUser.id;

    // Fetch or create matching profile
    const profResp = await this._httpRequest(
      `${cfg.url}/rest/v1/profiles?user_id=eq.${encodeURIComponent(this.publicUserId)}&select=*&limit=1`,
      { method: 'GET', headers: this._authHeaders(null, true) }
    );

    let profile = Array.isArray(profResp.data) ? profResp.data[0] : null;
    if (!profile) {
      const syncToken = crypto.randomBytes(18).toString('hex');
      const createProf = await this._httpRequest(`${cfg.url}/rest/v1/profiles`, {
        method: 'POST',
        headers: {
          ...this._authHeaders(null, true),
          Prefer: 'return=representation'
        },
        body: {
          user_id: this.publicUserId,
          target_role: 'Software Engineer',
          experience_level: 'Mid-Level',
          preferred_languages: ['cpp', 'python', 'javascript'],
          sync_token: syncToken
        }
      });
      if (createProf.status >= 400) {
        logger.warn('Failed to create public.profiles row', { status: createProf.status, data: createProf.data });
      }
      profile = Array.isArray(createProf.data) ? createProf.data[0] : createProf.data;
    } else if (!profile.sync_token) {
      const syncToken = crypto.randomBytes(18).toString('hex');
      const patchProf = await this._httpRequest(
        `${cfg.url}/rest/v1/profiles?id=eq.${encodeURIComponent(profile.id)}`,
        {
          method: 'PATCH',
          headers: {
            ...this._authHeaders(null, true),
            Prefer: 'return=representation'
          },
          body: { sync_token: syncToken, updated_at: new Date().toISOString() }
        }
      );
      if (Array.isArray(patchProf.data) && patchProf.data[0]) {
        profile = patchProf.data[0];
      } else {
        profile.sync_token = syncToken;
      }
    }

    this.profile = profile || null;
    return { publicUser, profile: this.profile };
  }

  async fetchAccountDetails({ skipEmit = false } = {}) {
    const cfg = this._getConfig();
    if (!cfg.configured || !this.isAuthenticated()) {
      return this.getAuthStatus();
    }
    const uid = this.publicUserId || this.user.id;
    const headers = this._authHeaders(this.session?.access_token, Boolean(cfg.secretKey));

    try {
      const [userResp, profResp, resumeResp, qResp, sessResp] = await Promise.all([
        this._httpRequest(
          `${cfg.url}/rest/v1/users?id=eq.${encodeURIComponent(uid)}&select=id,email,full_name,plan_type,is_active,is_verified,role,created_at,updated_at&limit=1`,
          { method: 'GET', headers }
        ),
        this._httpRequest(
          `${cfg.url}/rest/v1/profiles?user_id=eq.${encodeURIComponent(uid)}&select=*&limit=1`,
          { method: 'GET', headers }
        ),
        this._httpRequest(
          `${cfg.url}/rest/v1/resumes?user_id=eq.${encodeURIComponent(uid)}&select=id,name,file_type,file_size,target_role,status,updated_at&order=updated_at.desc&limit=1`,
          { method: 'GET', headers }
        ),
        this._httpRequest(
          `${cfg.url}/rest/v1/question_analyses?user_id=eq.${encodeURIComponent(uid)}&select=id,topic,language,created_at&order=created_at.desc&limit=50`,
          { method: 'GET', headers }
        ),
        this._httpRequest(
          `${cfg.url}/rest/v1/interview_sessions?user_id=eq.${encodeURIComponent(uid)}&select=id,title,track,status,created_at&order=created_at.desc&limit=50`,
          { method: 'GET', headers }
        )
      ]);

      if (Array.isArray(userResp.data) && userResp.data[0]) {
        this.publicUser = userResp.data[0];
        if (this.publicUser.full_name && this.user) {
          this.user.user_metadata = {
            ...(this.user.user_metadata || {}),
            full_name: this.publicUser.full_name
          };
        }
      }
      if (Array.isArray(profResp.data) && profResp.data[0]) {
        this.profile = profResp.data[0];
      }
      const resumeRow = Array.isArray(resumeResp.data) ? resumeResp.data[0] : null;
      const questions = Array.isArray(qResp.data) ? qResp.data : [];
      const sessions = Array.isArray(sessResp.data) ? sessResp.data : [];

      this.cloudSummary = {
        resume: resumeRow || null,
        questionCount: questions.length,
        sessionCount: sessions.length,
        lastSyncedAt: new Date().toISOString()
      };
      this._persistSession();
    } catch (error) {
      logger.debug('fetchAccountDetails failed', { error: error.message });
    }

    const status = this.getAuthStatus();
    if (!skipEmit) {
      this.emit('auth-changed', status);
      this.emit('account-updated', status);
    }
    return status;
  }

  async updateAccountDetails(updates = {}) {
    const cfg = this._getConfig();
    if (!cfg.configured || !this.isAuthenticated()) {
      throw new Error('Sign in to update account details');
    }

    const uid = this.publicUserId || this.user.id;
    const nowIso = new Date().toISOString();
    const fullName = updates.fullName !== undefined ? String(updates.fullName).trim() : undefined;
    const targetRole = updates.targetRole !== undefined ? String(updates.targetRole).trim() : undefined;
    const experienceLevel = updates.experienceLevel !== undefined ? String(updates.experienceLevel).trim() : undefined;
    const targetCompanies = updates.targetCompanies !== undefined ? String(updates.targetCompanies).trim() : undefined;
    const preferredModel = updates.preferredModel !== undefined ? String(updates.preferredModel).trim() : undefined;
    const preferredLanguages = Array.isArray(updates.preferredLanguages) ? updates.preferredLanguages : undefined;

    if (fullName && this.session?.access_token) {
      const authUpd = await this._httpRequest(`${cfg.url}/auth/v1/user`, {
        method: 'PUT',
        headers: this._authHeaders(this.session.access_token),
        body: { data: { full_name: fullName } }
      });
      if (authUpd.status === 200 && authUpd.data) {
        this.user = authUpd.data;
      } else {
        this.user.user_metadata = { ...(this.user.user_metadata || {}), full_name: fullName };
      }
    }

    if (fullName) {
      const uResp = await this._httpRequest(
        `${cfg.url}/rest/v1/users?id=eq.${encodeURIComponent(uid)}`,
        {
          method: 'PATCH',
          headers: {
            ...this._authHeaders(this.session?.access_token, Boolean(cfg.secretKey)),
            Prefer: 'return=representation'
          },
          body: { full_name: fullName, updated_at: nowIso }
        }
      );
      if (Array.isArray(uResp.data) && uResp.data[0]) {
        this.publicUser = uResp.data[0];
      }
    }

    const profilePatch = { updated_at: nowIso };
    if (targetRole !== undefined && targetRole) profilePatch.target_role = targetRole;
    if (experienceLevel !== undefined && experienceLevel) profilePatch.experience_level = experienceLevel;
    if (targetCompanies !== undefined) profilePatch.target_companies = targetCompanies;
    if (preferredModel !== undefined && preferredModel) profilePatch.preferred_model = preferredModel;
    if (preferredLanguages !== undefined && preferredLanguages.length > 0) {
      profilePatch.preferred_languages = preferredLanguages;
    }

    const pResp = await this._httpRequest(
      `${cfg.url}/rest/v1/profiles?user_id=eq.${encodeURIComponent(uid)}`,
      {
        method: 'PATCH',
        headers: {
          ...this._authHeaders(this.session?.access_token, Boolean(cfg.secretKey)),
          Prefer: 'return=representation'
        },
        body: profilePatch
      }
    );
    if (Array.isArray(pResp.data) && pResp.data[0]) {
      this.profile = pResp.data[0];
    }

    const status = await this.fetchAccountDetails({ skipEmit: true });
    this.emit('auth-changed', status);
    this.emit('account-updated', status);
    this.broadcastRealtimeSync('account-updated');
    logger.info('Account details updated & synced to Supabase', { uid, fullName, targetRole });
    return status;
  }

  connectRealtime() {
    const cfg = this._getConfig();
    if (!cfg.configured || !this.isAuthenticated()) return;
    const uid = this.publicUserId || this.user?.id;
    if (!uid) return;

    const topic = `realtime:medha-user:${uid}`;
    if (this._realtimeSocket && this._realtimeTopic === topic && this._realtimeSocket.readyState <= 1) {
      return;
    }

    this.disconnectRealtime();
    this._realtimeTopic = topic;

    try {
      const wsBase = cfg.url.replace(/^http/i, 'ws');
      const wsUrl = `${wsBase}/realtime/v1/websocket?apikey=${encodeURIComponent(cfg.publishableKey)}&vsn=1.0.0`;
      const socket = new MinimalRealtimeSocket(wsUrl);
      this._realtimeSocket = socket;

      socket.on('open', () => {
        this._realtimeConnected = true;
        this._realtimeBackoffMs = 2000;
        const ref = String(++this._realtimeRef);
        socket.send(JSON.stringify({
          topic,
          event: 'phx_join',
          payload: {
            config: {
              broadcast: { self: false, ack: false },
              presence: { key: 'desktop' }
            },
            access_token: this.session?.access_token || undefined
          },
          ref
        }));

        if (this._realtimeHeartbeat) clearInterval(this._realtimeHeartbeat);
        this._realtimeHeartbeat = setInterval(() => {
          if (socket.readyState === 1) {
            socket.send(JSON.stringify({
              topic: 'phoenix',
              event: 'heartbeat',
              payload: {},
              ref: String(++this._realtimeRef)
            }));
          }
        }, 25000);

        const status = this.getAuthStatus();
        this.emit('auth-changed', status);
        this.emit('account-updated', status);
        logger.info('Connected to Supabase Realtime sync channel', { topic });
      });

      socket.on('message', (raw) => {
        try {
          const msg = JSON.parse(raw);
          if (msg.event === 'broadcast' && msg.payload?.event === 'account-sync') {
            logger.debug('Received Realtime account-sync from web/remote client', msg.payload?.payload || {});
            this.fetchAccountDetails().catch(() => {});
          }
        } catch (_) {}
      });

      socket.on('error', (err) => {
        logger.debug('Supabase Realtime socket error', { error: err.message });
      });

      socket.on('close', () => {
        const wasConnected = this._realtimeConnected;
        this._realtimeConnected = false;
        if (this._realtimeHeartbeat) {
          clearInterval(this._realtimeHeartbeat);
          this._realtimeHeartbeat = null;
        }
        if (this._realtimeSocket === socket) {
          this._realtimeSocket = null;
        }
        if (wasConnected) {
          const disconnectedStatus = this.getAuthStatus();
          this.emit('auth-changed', disconnectedStatus);
          this.emit('account-updated', disconnectedStatus);
        }
        if (this.isAuthenticated()) {
          if (this._realtimeReconnectTimer) clearTimeout(this._realtimeReconnectTimer);
          const delay = Math.min(30000, this._realtimeBackoffMs || 2000);
          this._realtimeBackoffMs = Math.min(30000, Math.round(delay * 1.8));
          this._realtimeReconnectTimer = setTimeout(() => {
            this.connectRealtime();
          }, delay);
        }
      });

      if (this._syncPollTimer) clearInterval(this._syncPollTimer);
      this._syncPollTimer = setInterval(async () => {
        if (!this.isAuthenticated()) return;
        const expiresAt = Number(this.session?.expires_at || 0);
        const now = Math.floor(Date.now() / 1000);
        if (expiresAt && now >= expiresAt - 120 && this.session?.refresh_token) {
          await this.refreshSession().catch(() => {});
        } else {
          await this.fetchAccountDetails().catch(() => {});
        }
      }, 30000);
    } catch (error) {
      logger.warn('Could not open Supabase Realtime connection', { error: error.message });
    }
  }

  disconnectRealtime() {
    this._realtimeConnected = false;
    if (this._realtimeHeartbeat) {
      clearInterval(this._realtimeHeartbeat);
      this._realtimeHeartbeat = null;
    }
    if (this._realtimeReconnectTimer) {
      clearTimeout(this._realtimeReconnectTimer);
      this._realtimeReconnectTimer = null;
    }
    if (this._syncPollTimer) {
      clearInterval(this._syncPollTimer);
      this._syncPollTimer = null;
    }
    if (this._realtimeSocket) {
      const sock = this._realtimeSocket;
      this._realtimeSocket = null;
      this._realtimeTopic = null;
      try { sock.close(); } catch (_) {}
    }
  }

  broadcastRealtimeSync(reason = 'sync') {
    if (!this._realtimeSocket || this._realtimeSocket.readyState !== 1 || !this._realtimeTopic) {
      return false;
    }
    try {
      this._realtimeSocket.send(JSON.stringify({
        topic: this._realtimeTopic,
        event: 'broadcast',
        payload: {
          type: 'broadcast',
          event: 'account-sync',
          payload: {
            source: 'desktop',
            reason,
            userId: this.publicUserId || this.user?.id || null,
            timestamp: new Date().toISOString()
          }
        },
        ref: String(++this._realtimeRef)
      }));
      return true;
    } catch (_) {
      return false;
    }
  }

  async ensureLocalWebAppServer() {
    if (this._localWebServer && this._localWebPort) {
      return `http://127.0.0.1:${this._localWebPort}`;
    }

    const webappDir = path.resolve(__dirname, '..', '..', 'webapp');
    if (!fs.existsSync(path.join(webappDir, 'index.html'))) {
      return 'https://medha-one.techycsr.dev';
    }

    const mimeTypes = {
      '.html': 'text/html; charset=utf-8',
      '.js': 'application/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.svg': 'image/svg+xml',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.webp': 'image/webp',
      '.json': 'application/json; charset=utf-8',
      '.webmanifest': 'application/manifest+json; charset=utf-8',
      '.txt': 'text/plain; charset=utf-8',
      '.xml': 'application/xml; charset=utf-8'
    };

    const startOnPort = (port) => new Promise((resolve, reject) => {
      const server = http.createServer((req, res) => {
        try {
          const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
          let relPath = decodeURIComponent(reqUrl.pathname || '/');
          if (relPath === '/') relPath = '/index.html';
          const normalized = path.normalize(relPath).replace(/^(\.\.[/\\])+/, '');
          let filePath = path.join(webappDir, normalized);
          if (!filePath.startsWith(webappDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
            filePath = path.join(webappDir, 'index.html');
          }
          const ext = path.extname(filePath).toLowerCase();
          res.writeHead(200, {
            'Content-Type': mimeTypes[ext] || 'application/octet-stream',
            'Cache-Control': 'no-cache'
          });
          fs.createReadStream(filePath).pipe(res);
        } catch (err) {
          res.writeHead(500);
          res.end('Internal error');
        }
      });

      server.once('error', (err) => reject(err));
      server.listen(port, '127.0.0.1', () => {
        const addr = server.address();
        this._localWebServer = server;
        this._localWebPort = addr.port;
        logger.info('Local webapp server started for desktop-to-web sync', { port: addr.port });
        resolve(`http://127.0.0.1:${addr.port}`);
      });
    });

    try {
      return await startOnPort(4173);
    } catch (_) {
      return await startOnPort(0);
    }
  }

  stopLocalWebAppServer() {
    if (this._localWebServer) {
      try { this._localWebServer.close(); } catch (_) {}
      this._localWebServer = null;
      this._localWebPort = null;
    }
  }

  async getWebAppConnectUrl({ section = '' } = {}) {
    const cfg = this._getConfig();
    const rawWebUrl = String(cfg.webappUrl || '').trim();
    let baseUrl;
    if (!rawWebUrl || rawWebUrl.toLowerCase() === 'local') {
      baseUrl = await this.ensureLocalWebAppServer();
    } else if (/^https?:\/\//i.test(rawWebUrl)) {
      baseUrl = rawWebUrl.replace(/\/+$/, '');
    } else {
      baseUrl = 'https://medha-one.techycsr.dev';
    }

    const cleanSection = section ? `#${String(section).replace(/^#/, '')}` : '';
    if (!this.isAuthenticated() || !this.session?.access_token) {
      return `${baseUrl}/${cleanSection}`;
    }

    const hashParams = new URLSearchParams();
    hashParams.set('desktop_auth', '1');
    hashParams.set('access_token', this.session.access_token);
    if (this.session.refresh_token) {
      hashParams.set('refresh_token', this.session.refresh_token);
    }
    if (this.session.expires_in) {
      hashParams.set('expires_in', String(this.session.expires_in));
    }
    if (this.profile?.sync_token) {
      hashParams.set('sync_token', this.profile.sync_token);
    }
    if (section) {
      hashParams.set('section', String(section).replace(/^#/, ''));
    }
    return `${baseUrl}/#${hashParams.toString()}`;
  }

  async syncPreferences({ codingLanguage, preferredModel } = {}) {
    const cfg = this._getConfig();
    if (!cfg.configured || !cfg.secretKey || !this.isAuthenticated()) return false;
    const uid = this.publicUserId || this.user.id;
    try {
      const existing = Array.isArray(this.profile?.preferred_languages)
        ? this.profile.preferred_languages
        : ['cpp', 'python', 'javascript'];
      const langs = codingLanguage
        ? [codingLanguage, ...existing.filter((l) => l !== codingLanguage)].slice(0, 5)
        : existing;

      const body = {
        preferred_languages: langs,
        updated_at: new Date().toISOString()
      };
      if (preferredModel) {
        body.preferred_model = String(preferredModel);
      }
      const resp = await this._httpRequest(
        `${cfg.url}/rest/v1/profiles?user_id=eq.${encodeURIComponent(uid)}`,
        {
          method: 'PATCH',
          headers: {
            ...this._authHeaders(null, true),
            Prefer: 'return=representation'
          },
          body
        }
      );
      if (Array.isArray(resp.data) && resp.data[0]) {
        this.profile = resp.data[0];
      }
      this.broadcastRealtimeSync('preferences-updated');
      return resp.status < 400;
    } catch (error) {
      logger.debug('Profile preference sync skipped', { error: error.message });
      return false;
    }
  }

  async syncInterviewSession({ title = 'Desktop Live Session', track = 'DSA', questionText = '', responseText = '' } = {}) {
    const cfg = this._getConfig();
    if (!cfg.configured || !cfg.secretKey || !this.isAuthenticated()) return false;
    const uid = this.publicUserId || this.user.id;
    try {
      const entry = {
        timestamp: new Date().toISOString(),
        track,
        question: String(questionText || '').slice(0, 1500),
        answer: String(responseText || '').slice(0, 3000)
      };

      if (!this._activeSessionId) {
        const resp = await this._httpRequest(`${cfg.url}/rest/v1/interview_sessions`, {
          method: 'POST',
          headers: {
            ...this._authHeaders(null, true),
            Prefer: 'return=representation'
          },
          body: {
            user_id: uid,
            title,
            track: String(track || 'DSA').toUpperCase(),
            status: 'Active',
            duration_minutes: 1,
            transcript: [entry]
          }
        });
        const row = Array.isArray(resp.data) ? resp.data[0] : resp.data;
        if (row && row.id) {
          this._activeSessionId = row.id;
        }
      } else {
        const curResp = await this._httpRequest(
          `${cfg.url}/rest/v1/interview_sessions?id=eq.${encodeURIComponent(this._activeSessionId)}&select=transcript,created_at&limit=1`,
          { method: 'GET', headers: this._authHeaders(null, true) }
        );
        const curRow = Array.isArray(curResp.data) ? curResp.data[0] : null;
        const prevTranscript = Array.isArray(curRow?.transcript) ? curRow.transcript : [];
        const createdMs = curRow?.created_at ? new Date(curRow.created_at).getTime() : Date.now();
        const durationMinutes = Math.max(1, Math.round((Date.now() - createdMs) / 60000));
        await this._httpRequest(
          `${cfg.url}/rest/v1/interview_sessions?id=eq.${encodeURIComponent(this._activeSessionId)}`,
          {
            method: 'PATCH',
            headers: this._authHeaders(null, true),
            body: {
              track: String(track || 'DSA').toUpperCase(),
              duration_minutes: durationMinutes,
              transcript: [...prevTranscript.slice(-49), entry]
            }
          }
        );
      }
      return true;
    } catch (error) {
      logger.debug('Background interview_sessions sync skipped', { error: error.message });
      return false;
    }
  }

  async fetchCloudResume() {
    const cfg = this._getConfig();
    if (!cfg.configured || !cfg.secretKey || !this.isAuthenticated()) return null;
    const uid = this.publicUserId || this.user.id;

    try {
      const resp = await this._httpRequest(
        `${cfg.url}/rest/v1/resumes?user_id=eq.${encodeURIComponent(uid)}&order=updated_at.desc&limit=1`,
        { method: 'GET', headers: this._authHeaders(null, true) }
      );
      const row = Array.isArray(resp.data) ? resp.data[0] : null;
      if (row && row.resume_text && row.resume_text.trim()) {
        return {
          fileName: row.name || 'resume.pdf',
          fileType: String(row.file_type || 'pdf').toLowerCase(),
          text: row.resume_text.trim(),
          targetRole: row.target_role || ''
        };
      }
      if (this.profile?.resume_text && this.profile.resume_text.trim()) {
        return {
          fileName: 'cloud-profile-resume.txt',
          fileType: 'txt',
          text: this.profile.resume_text.trim(),
          targetRole: this.profile.target_role || ''
        };
      }
    } catch (error) {
      logger.warn('Failed to fetch cloud resume from Supabase', { error: error.message });
    }
    return null;
  }

  async syncResumeToCloud({ fileName, fileType, charCount, text, analysis }) {
    const cfg = this._getConfig();
    if (!cfg.configured || !cfg.secretKey || !this.isAuthenticated() || !text) return false;
    const uid = this.publicUserId || this.user.id;

    try {
      const sizeKb = `${Math.max(1, Math.round(Buffer.byteLength(text, 'utf8') / 1024))} KB`;
      await this._httpRequest(`${cfg.url}/rest/v1/resumes`, {
        method: 'POST',
        headers: this._authHeaders(null, true),
        body: {
          user_id: uid,
          name: fileName || 'resume.txt',
          file_type: String(fileType || 'txt').toUpperCase(),
          file_size: sizeKb,
          target_role: analysis?.headline?.slice(0, 80) || this.profile?.target_role || 'Software Engineer',
          resume_text: text.slice(0, 20000),
          status: analysis?.aiSummary ? 'Analyzed' : 'Uploaded'
        }
      });

      const skills = Array.isArray(analysis?.skills) ? analysis.skills : [];
      await this._httpRequest(
        `${cfg.url}/rest/v1/profiles?user_id=eq.${encodeURIComponent(uid)}`,
        {
          method: 'PATCH',
          headers: this._authHeaders(null, true),
          body: {
            resume_text: text.slice(0, 20000),
            ...(skills.length > 0 && { skills_extracted: skills }),
            updated_at: new Date().toISOString()
          }
        }
      );

      logger.info('Synced uploaded resume to Supabase', { fileName, charCount, uid });
      await this.fetchAccountDetails().catch(() => {});
      this.broadcastRealtimeSync('resume-updated');
      return true;
    } catch (error) {
      logger.warn('Failed to sync resume to Supabase', { error: error.message });
      return false;
    }
  }

  async clearResumeInCloud() {
    const cfg = this._getConfig();
    if (!cfg.configured || !cfg.secretKey || !this.isAuthenticated()) return false;
    const uid = this.publicUserId || this.user.id;
    try {
      await this._httpRequest(
        `${cfg.url}/rest/v1/profiles?user_id=eq.${encodeURIComponent(uid)}`,
        {
          method: 'PATCH',
          headers: this._authHeaders(null, true),
          body: {
            resume_text: '',
            skills_extracted: [],
            updated_at: new Date().toISOString()
          }
        }
      );
      await this.fetchAccountDetails().catch(() => {});
      this.broadcastRealtimeSync('resume-cleared');
      return true;
    } catch (error) {
      logger.debug('Cloud resume clear skipped', { error: error.message });
      return false;
    }
  }

  async logQuestionAnalysis({ questionText, activeSkill, language, responseText }) {
    const cfg = this._getConfig();
    if (!cfg.configured || !cfg.secretKey || !this.isAuthenticated()) return false;
    if (!questionText || !responseText) return false;

    const uid = this.publicUserId || this.user.id;
    try {
      const codeMatch = String(responseText).match(/```[^\r\n]*\r?\n([\s\S]*?)```/);
      const solutionCode = codeMatch ? codeMatch[1].trim() : '';
      const timeMatch = String(responseText).match(/Time:\s*([^\n|]+)/i);
      const spaceMatch = String(responseText).match(/Space:\s*([^\n|]+)/i);
      const summary = String(responseText)
        .replace(/```[\s\S]*?```/g, '')
        .trim()
        .slice(0, 1200);

      await this._httpRequest(`${cfg.url}/rest/v1/question_analyses`, {
        method: 'POST',
        headers: this._authHeaders(null, true),
        body: {
          user_id: uid,
          question_text: String(questionText).slice(0, 4000),
          topic: String(activeSkill || 'dsa').toUpperCase(),
          language: language || 'Python',
          concept_summary: summary,
          solution_code: solutionCode.slice(0, 8000),
          time_complexity: timeMatch ? timeMatch[1].trim().slice(0, 120) : '',
          space_complexity: spaceMatch ? spaceMatch[1].trim().slice(0, 120) : ''
        }
      });
      this.fetchAccountDetails().catch(() => {});
      this.broadcastRealtimeSync('question-analyzed');
      return true;
    } catch (error) {
      logger.debug('Background question_analyses sync skipped', { error: error.message });
      return false;
    }
  }
}

module.exports = new SupabaseService();
