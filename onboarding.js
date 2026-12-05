/* eslint-disable no-undef */
/**
 * Onboarding wizard controller.
 *
 * Drives the streamlined first-run & account flow rendered in onboarding.html
 * and persists settings via the electronAPI bridge exposed by preload.js:
 *
 *   1. Welcome
 *   2. Supabase Account Sign In / Sign Up / Continue with Google
 *   3. Optional API key entry (skipped automatically when backend AI is configured)
 *   4. Ready summary (with built-in faster-whisper small.en speech recognition)
 */

(function () {
  'use strict';

  if (window.MedhaStealthUI) {
    window.MedhaStealthUI.installStealthCursor();
    window.MedhaStealthUI.enableStealthDrag(['.header']);
    window.MedhaStealthUI.enhanceStealthSelects(document);
    window.MedhaStealthUI.enhanceStealthDatalists(document);
  }

  // ── DOM refs ──────────────────────────────────────────────────────
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => document.querySelectorAll(sel);

  // Quote the executable portion of a command string if it contains spaces.
  // This keeps Windows user profile paths (e.g. C:\Users\CANDAN SINGH\...) intact.
  function quoteCommandIfNeeded(cmd) {
    if (!cmd) return cmd;
    const firstSpace = cmd.indexOf(' ');
    if (firstSpace === -1) return cmd;
    const exe = cmd.slice(0, firstSpace);
    const rest = cmd.slice(firstSpace + 1);
    if (exe.startsWith('"') || rest.startsWith('"')) return cmd;
    return `"${exe}" ${rest}`;
  }

  const screens = $$('.screen');
  const stepperDots = $$('.step-dot');
  const stepBadge = $('#stepBadge');
  const backBtn = $('#backBtn');
  const nextBtn = $('#nextBtn');
  const skipBtn = $('#skipBtn');
  const nav = $('#wizard .nav'); // the centered nav container
  const minimizeOnboardingBtn = $('#minimizeOnboardingBtn');
  const closeOnboardingBtn = $('#closeOnboardingBtn');

  if (minimizeOnboardingBtn) {
    minimizeOnboardingBtn.addEventListener('click', () => {
      if (window.electronAPI && window.electronAPI.minimizeWindow) {
        window.electronAPI.minimizeWindow();
      }
    });
  }
  if (closeOnboardingBtn) {
    closeOnboardingBtn.addEventListener('click', () => {
      if (window.electronAPI && window.electronAPI.closeWindow) {
        window.electronAPI.closeWindow();
      } else {
        window.close();
      }
    });
  }

  // ── State ─────────────────────────────────────────────────────────
  const state = {
    step: 0,
    authConfigured: false,
    authAuthenticated: false,
    authUser: null,
    authProfile: null,
    realtimeConnected: false,
    authMode: 'login', // 'login' | 'signup' | 'otp'
    authPendingEmail: '',
    speechConfigured: false,
    llmProvider: 'openrouter', // 'openrouter' | 'gemini'
    openrouterKey: '',
    openrouterModel: 'auto',
    openrouterConfigured: false,
    geminiKey: '',
    geminiConfigured: false, // a key already exists in .env from a prior run
    managedAiReady: false,
    llmConfigured: false,
    whisperModel: 'small.en',
    finished: false,
  };

  // ── Step rendering ────────────────────────────────────────────────
  function totalSteps() {
    return computeScreenOrder().length;
  }

  function refreshStepper() {
    const total = totalSteps();
    const current = state.step + 1;
    stepBadge.textContent = `Step ${current} of ${total}`;
    stepperDots.forEach((dot, i) => {
      dot.style.display = i < total ? '' : 'none';
      dot.classList.remove('active', 'done');
      if (i < state.step) dot.classList.add('done');
      else if (i === state.step) dot.classList.add('active');
    });
  }

  function showScreen(name) {
    screens.forEach((s) => {
      s.classList.toggle('active', s.dataset.screen === name);
    });
    // Welcome screen uses an inline hero CTA — hide the regular nav row.
    const wizardEl = document.getElementById('wizard');
    if (wizardEl) {
      wizardEl.classList.toggle('welcome-active', name === 'welcome');
    }
    refreshStepper();
    backBtn.style.visibility = state.step === 0 ? 'hidden' : 'visible';
    nextBtn.disabled = name === 'auth' && state.authConfigured && !state.authAuthenticated;
    nextBtn.classList.remove('success');
    nextBtn.classList.add('primary');
    // The primary action label changes by step
    if (name === 'welcome') nextBtn.innerHTML = 'Get started <i class="fas fa-arrow-right"></i>';
    else if (name === 'finish') nextBtn.innerHTML = 'Finish <i class="fas fa-check"></i>';
    else nextBtn.innerHTML = 'Continue <i class="fas fa-arrow-right"></i>';
  }

  function navigate(direction) {
    const order = computeScreenOrder();
    const idx = order.indexOf(currentScreenName());
    const next = direction === 'next' ? idx + 1 : idx - 1;
    if (next < 0 || next >= order.length) return;
    state.step = orderScreenToStep(order[next]);
    showScreen(order[next]);
  }

  function currentScreenName() {
    const active = Array.from(screens).find((s) => s.classList.contains('active'));
    return active ? active.dataset.screen : 'welcome';
  }

  // Inbuilt speech recognition runs locally out of the box; only include 'apikey' if backend AI isn't configured.
  function computeScreenOrder() {
    const out = ['welcome'];
    if (state.authConfigured) {
      out.push('auth');
    }
    if (!state.managedAiReady && !state.llmConfigured && !state.openrouterConfigured && !state.geminiConfigured) {
      out.push('apikey');
    }
    out.push('finish');
    return out;
  }

  // Map a screen name to its position in the stepper (0..n).
  function orderScreenToStep(name) {
    return computeScreenOrder().indexOf(name);
  }

  // ── Validation gates before "Continue" ───────────────────────────
  function canAdvance() {
    const name = currentScreenName();
    switch (name) {
      case 'welcome':
        return true;
      case 'auth':
        return !state.authConfigured || state.authAuthenticated;
      case 'apikey':
        if (state.llmProvider === 'openrouter') {
          return !!state.openrouterKey.trim() || state.openrouterConfigured;
        }
        return !!state.geminiKey.trim() || state.geminiConfigured;
      case 'finish':
        return true;
      default:
        return true;
    }
  }

  // ── Wire up: AI provider & API key ────────────────────────────────
  const openrouterInput = $('#openrouterKey');
  const openrouterModelInput = $('#openrouterModel');
  const toggleOpenRouterVis = $('#toggleOpenRouterVis');
  const geminiInput = $('#geminiKey');
  const toggleVis = $('#toggleVis');
  const testKeyBtn = $('#testKeyBtn');
  const keyStatus = $('#keyStatus');
  const openrouterPanel = $('#openrouterPanel');
  const geminiPanel = $('#geminiPanel');

  function setKeyStatus(state_, text) {
    keyStatus.className = `status-pill ${state_}`;
    keyStatus.style.display = 'inline-flex';
    const icon = keyStatus.querySelector('i');
    const txt = keyStatus.querySelector('.text');
    if (state_ === 'testing') {
      icon.className = 'fas fa-circle-notch fa-spin';
    } else if (state_ === 'success') {
      icon.className = 'fas fa-check-circle';
    } else if (state_ === 'error') {
      icon.className = 'fas fa-circle-xmark';
    } else {
      icon.className = 'fas fa-circle-info';
    }
    txt.textContent = text;
  }

  function selectLlmProvider(provider) {
    state.llmProvider = provider === 'gemini' ? 'gemini' : 'openrouter';
    $$('#llmChoices .choice-card').forEach((c) => {
      c.classList.toggle('selected', c.dataset.value === state.llmProvider);
    });
    if (openrouterPanel) openrouterPanel.style.display = state.llmProvider === 'openrouter' ? 'block' : 'none';
    if (geminiPanel) geminiPanel.style.display = state.llmProvider === 'gemini' ? 'block' : 'none';
    if (state.llmProvider === 'openrouter' && state.openrouterConfigured && !state.openrouterKey) {
      setKeyStatus('success', 'OpenRouter key already configured — click Continue');
    } else if (state.llmProvider === 'gemini' && state.geminiConfigured && !state.geminiKey) {
      setKeyStatus('success', 'Gemini key already configured — click Continue');
    } else {
      keyStatus.style.display = 'none';
    }
  }

  $$('#llmChoices .choice-card').forEach((card) => {
    card.addEventListener('click', () => selectLlmProvider(card.dataset.value));
  });

  if (openrouterInput) {
    openrouterInput.addEventListener('input', () => {
      state.openrouterKey = openrouterInput.value.trim();
      if (!state.openrouterKey) {
        keyStatus.style.display = 'none';
      } else {
        setKeyStatus('idle', 'OpenRouter key entered');
      }
    });
  }

  if (openrouterModelInput) {
    openrouterModelInput.addEventListener('input', () => {
      state.openrouterModel = openrouterModelInput.value.trim() || 'openrouter/free';
    });
  }

  if (toggleOpenRouterVis && openrouterInput) {
    toggleOpenRouterVis.addEventListener('click', () => {
      const showing = openrouterInput.type === 'text';
      openrouterInput.type = showing ? 'password' : 'text';
      toggleOpenRouterVis.innerHTML = showing
        ? '<i class="fas fa-eye"></i>'
        : '<i class="fas fa-eye-slash"></i>';
    });
  }

  geminiInput.addEventListener('input', () => {
    state.geminiKey = geminiInput.value.trim();
    if (!state.geminiKey) {
      keyStatus.style.display = 'none';
    } else if (keyStatus.classList.contains('success')) {
      // Keep success state — they had a valid key, may be editing
    } else {
      setKeyStatus('idle', 'Key entered');
    }
  });

  toggleVis.addEventListener('click', () => {
    const showing = geminiInput.type === 'text';
    geminiInput.type = showing ? 'password' : 'text';
    toggleVis.innerHTML = showing
      ? '<i class="fas fa-eye"></i>'
      : '<i class="fas fa-eye-slash"></i>';
  });

  if (testKeyBtn) {
    testKeyBtn.addEventListener('click', async () => {
      if (!window.electronAPI) return;
      const isOR = state.llmProvider === 'openrouter';
      const key = isOR ? state.openrouterKey.trim() : state.geminiKey.trim();
      const configured = isOR ? state.openrouterConfigured : state.geminiConfigured;
      if (!key && !configured) {
        setKeyStatus('error', `Enter your ${isOR ? 'OpenRouter' : 'Gemini'} API key first`);
        return;
      }

      testKeyBtn.disabled = true;
      setKeyStatus('testing', `Testing ${isOR ? 'OpenRouter' : 'Gemini'}…`);
      try {
        const savePayload = { llmProvider: state.llmProvider };
        if (isOR) {
          if (key) savePayload.openrouterKey = key;
          savePayload.openrouterModel = state.openrouterModel || 'openrouter/free';
        } else if (key) {
          savePayload.geminiKey = key;
        }
        await window.electronAPI.saveSettings(savePayload);

        const testPayload = { provider: state.llmProvider };
        if (isOR) {
          if (key) testPayload.apiKey = key;
          testPayload.model = state.openrouterModel || 'openrouter/free';
        } else if (key) {
          testPayload.apiKey = key;
        }
        const res = window.electronAPI.testLLMConnection
          ? await window.electronAPI.testLLMConnection(testPayload)
          : await window.electronAPI.testGeminiConnection(testPayload);

        if (res && res.success) {
          setKeyStatus('success', `Connected (${res.model || state.llmProvider}, ${res.latency || 0}ms)`);
        } else {
          setKeyStatus('error', (res && res.error) || 'Connection failed');
        }
      } catch (e) {
        setKeyStatus('error', e.message || 'Connection test failed');
      } finally {
        testKeyBtn.disabled = false;
      }
    });
  }

  // ── Wire up: Finish screen ────────────────────────────────────────
  function populateSummary() {
    const rows = [];
    if (state.authConfigured) {
      rows.push({
        label: '<i class="fas fa-user-check"></i> Account',
        value: state.authAuthenticated
          ? `${state.authUser?.fullName || state.authUser?.email || 'Signed in'}`
          : 'Not signed in',
        cls: state.authAuthenticated ? 'ok' : 'skip',
      });
      if (state.authAuthenticated && state.authProfile?.target_role) {
        rows.push({
          label: '<i class="fas fa-briefcase"></i> Target Role',
          value: `${state.authProfile.target_role} (${state.authProfile.experience_level || 'Mid-Level'})`,
          cls: 'ok',
        });
      }
      rows.push({
        label: '<i class="fas fa-globe"></i> Web App &amp; Supabase',
        value: state.authAuthenticated
          ? (state.realtimeConnected ? 'Real-Time Sync Active' : 'Connected & Synced')
          : 'Not connected',
        cls: state.authAuthenticated ? 'ok' : 'skip',
      });
    }
    if (state.managedAiReady) {
      rows.push({
        label: '<i class="fas fa-shield-halved"></i> AI Engine',
        value: 'Built-in Backend AI (Ready)',
        cls: 'ok',
      });
    } else if (state.llmProvider === 'openrouter') {
      const ok = !!(state.openrouterKey || state.openrouterConfigured);
      rows.push({
        label: '<i class="fas fa-bolt"></i> OpenRouter AI',
        value: ok ? `Configured (${state.openrouterModel || 'auto'})` : 'Missing key',
        cls: ok ? 'ok' : 'skip',
      });
    } else {
      const ok = !!(state.geminiKey || state.geminiConfigured);
      rows.push({
        label: '<i class="fas fa-key"></i> Gemini API',
        value: ok ? 'Configured' : 'Missing',
        cls: ok ? 'ok' : 'skip',
      });
    }
    rows.push({
      label: '<i class="fas fa-microphone"></i> Speech Engine',
      value: 'Built-in faster-whisper (small.en) + SoundDevice (Ready)',
      cls: 'ok',
    });
    rows.push({
      label: '<i class="fas fa-file-lines"></i> Config saved to',
      value: '.env',
      cls: 'ok',
    });
    $('#summaryList').innerHTML = rows
      .map((r) => `
        <div class="summary-row">
          <div class="label">${r.label}</div>
          <div class="value ${r.cls}">${r.value}</div>
        </div>
      `)
      .join('');
  }

  $('#starBtn').addEventListener('click', () => {
    if (window.electronAPI && window.electronAPI.openExternal) {
      window.electronAPI.openExternal('https://github.com/TechyCSR/OpenCluely');
    } else {
      window.open('https://github.com/TechyCSR/OpenCluely', '_blank');
    }
  });
  $('#skipStarBtn').addEventListener('click', () => {
    // No-op — just visual closure
  });

  // ── Wire up: Hero CTA (welcome screen) ────────────────────────────
  // The big inline "Get Started" button on the welcome screen reuses
  // the existing nav-button handler so all validation, persistence,
  // and navigation logic stays in one place.
  const heroCtaBtn = $('#heroCtaBtn');
  if (heroCtaBtn) {
    heroCtaBtn.addEventListener('click', () => nextBtn.click());
  }

  // ── Wire up: nav buttons ──────────────────────────────────────────
  nextBtn.addEventListener('click', async () => {
    const name = currentScreenName();
    if (!canAdvance()) {
      // Lightly nudge the user
      if (name === 'auth') setAuthStatus('error', 'Please log in, sign up, or continue with Google');
      if (name === 'apikey') setKeyStatus('error', 'Enter a Gemini API key');
      return;
    }

    if (name === 'apikey' && window.electronAPI) {
      if (state.llmProvider === 'openrouter' && !state.openrouterKey && !state.openrouterConfigured) {
        setKeyStatus('error', 'Enter an OpenRouter API key');
        return;
      }
      if (state.llmProvider === 'gemini' && !state.geminiKey && !state.geminiConfigured) {
        setKeyStatus('error', 'Enter a Gemini API key');
        return;
      }
      try {
        const payload = { llmProvider: state.llmProvider };
        if (state.llmProvider === 'openrouter') {
          if (state.openrouterKey) payload.openrouterKey = state.openrouterKey;
          payload.openrouterModel = state.openrouterModel || 'openrouter/free';
        } else if (state.geminiKey) {
          payload.geminiKey = state.geminiKey;
        }
        await window.electronAPI.saveSettings(payload);
      } catch (_) { /* surfaced elsewhere */ }
    }

    // Finish: close onboarding and launch overlay
    if (name === 'finish') {
      try {
        await window.electronAPI.completeFirstRun();
      } catch (_) { /* ignore */ }
      try {
        await window.electronAPI.closeOnboarding();
      } catch (_) { /* ignore */ }
      state.finished = true;
      return;
    }

    const order = computeScreenOrder();
    const idx = order.indexOf(name);
    const nextName = order[idx + 1];
    if (!nextName) return;

    state.step = orderScreenToStep(nextName);
    showScreen(nextName);
    if (nextName === 'finish') populateSummary();

    refreshStepper();
  });

  backBtn.addEventListener('click', () => {
    const name = currentScreenName();
    const order = computeScreenOrder();
    const idx = order.indexOf(name);
    const prevName = order[idx - 1];
    if (!prevName) return;
    state.step = orderScreenToStep(prevName);
    showScreen(prevName);
  });

  if (skipBtn) {
    skipBtn.style.display = 'none';
  }

  // ── Wire up: Auth screen (Supabase Email + Google OAuth) ───────────
  const authGoogleBtn = $('#authGoogleBtn');
  const authTabLogin = $('#authTabLogin');
  const authTabSignup = $('#authTabSignup');
  const authNameField = $('#authNameField');
  const authFullName = $('#authFullName');
  const authEmail = $('#authEmail');
  const authPassword = $('#authPassword');
  const toggleAuthPwVis = $('#toggleAuthPwVis');
  const authOtpWrap = $('#authOtpWrap');
  const authOtpInput = $('#authOtpInput');
  const authVerifyOtpBtn = $('#authVerifyOtpBtn');
  const authResendOtpBtn = $('#authResendOtpBtn');
  const authBackToLoginBtn = $('#authBackToLoginBtn');
  const authSubmitBtn = $('#authSubmitBtn');
  const authSubmitLabel = $('#authSubmitLabel');
  const authStatus = $('#authStatus');
  const authSignedInCard = $('#authSignedInCard');
  const authFormWrap = $('#authFormWrap');
  const authAvatar = $('#authAvatar');
  const authUserName = $('#authUserName');
  const authUserEmail = $('#authUserEmail');
  const authOpenWebBtn = $('#authOpenWebBtn');
  const authSignOutBtn = $('#authSignOutBtn');
  const finishOpenWebBtn = $('#finishOpenWebBtn');

  function setAuthStatus(type, text) {
    if (!authStatus) return;
    if (!text) {
      authStatus.style.display = 'none';
      return;
    }
    authStatus.className = `status-pill ${type || 'idle'}`;
    authStatus.style.display = 'inline-flex';
    const icon = authStatus.querySelector('i');
    const txt = authStatus.querySelector('.text');
    if (icon) {
      if (type === 'testing') icon.className = 'fas fa-circle-notch fa-spin';
      else if (type === 'success') icon.className = 'fas fa-check-circle';
      else if (type === 'error') icon.className = 'fas fa-circle-xmark';
      else icon.className = 'fas fa-circle-info';
    }
    if (txt) txt.textContent = text;
  }

  function setAuthMode(mode) {
    state.authMode = mode;
    if (authTabLogin) authTabLogin.classList.toggle('active', mode === 'login');
    if (authTabSignup) authTabSignup.classList.toggle('active', mode === 'signup');
    if (authNameField) authNameField.style.display = mode === 'signup' ? '' : 'none';
    if (authOtpWrap) authOtpWrap.style.display = mode === 'otp' ? '' : 'none';
    if (authSubmitBtn) authSubmitBtn.style.display = mode === 'otp' ? 'none' : 'inline-flex';
    if (authSubmitLabel) authSubmitLabel.textContent = mode === 'signup' ? 'Create Account' : 'Log In';
    if (authPassword) {
      authPassword.autocomplete = mode === 'signup' ? 'new-password' : 'current-password';
    }
  }

  function applyAuthStatus(auth) {
    const isAuth = !!(auth && auth.authenticated && auth.user);
    state.authConfigured = auth && typeof auth.configured === 'boolean' ? auth.configured : state.authConfigured;
    state.authAuthenticated = isAuth;
    state.authUser = isAuth ? auth.user : null;
    state.authProfile = isAuth ? (auth.profile || null) : null;
    state.realtimeConnected = !!(isAuth && auth.realtimeConnected);

    if (authSignedInCard) authSignedInCard.style.display = isAuth ? 'flex' : 'none';
    if (authFormWrap) authFormWrap.style.display = isAuth ? 'none' : 'block';

    if (isAuth && auth.user) {
      const displayName = auth.user.fullName || auth.user.email || 'Signed In';
      if (authUserName) authUserName.textContent = displayName;
      if (authUserEmail) {
        const rolePart = auth.profile?.target_role ? ` · ${auth.profile.target_role}` : '';
        authUserEmail.textContent = `${auth.user.email || ''}${rolePart}`;
      }
      if (authAvatar) {
        if (auth.user.avatarUrl) {
          authAvatar.innerHTML = `<img src="${auth.user.avatarUrl}" alt="Avatar">`;
        } else {
          authAvatar.textContent = (displayName[0] || 'M').toUpperCase();
        }
      }
      setAuthStatus('success', `Signed in as ${displayName} — real-time Web App & Supabase sync active`);
      if (currentScreenName() === 'finish') {
        populateSummary();
      }
    } else if (state.authMode !== 'otp') {
      setAuthStatus('', '');
    }

    if (currentScreenName() === 'auth') {
      nextBtn.disabled = state.authConfigured && !state.authAuthenticated;
    }
    refreshStepper();
  }

  async function completeAuthAdvance() {
    if (!state.authAuthenticated) return;
    if (state.sentinelExists && window.electronAPI && window.electronAPI.completeFirstRun) {
      try {
        await window.electronAPI.completeFirstRun();
        await window.electronAPI.closeOnboarding();
        state.finished = true;
        return;
      } catch (_) { /* fall through to next step */ }
    }
    if (currentScreenName() === 'auth') {
      setTimeout(() => {
        if (currentScreenName() === 'auth' && state.authAuthenticated) {
          nextBtn.click();
        }
      }, 450);
    }
  }

  if (authTabLogin) authTabLogin.addEventListener('click', () => { setAuthMode('login'); setAuthStatus('', ''); });
  if (authTabSignup) authTabSignup.addEventListener('click', () => { setAuthMode('signup'); setAuthStatus('', ''); });

  if (toggleAuthPwVis && authPassword) {
    toggleAuthPwVis.addEventListener('click', () => {
      const showing = authPassword.type === 'text';
      authPassword.type = showing ? 'password' : 'text';
      toggleAuthPwVis.innerHTML = showing ? '<i class="fas fa-eye"></i>' : '<i class="fas fa-eye-slash"></i>';
    });
  }

  async function handleEmailAuthSubmit() {
    if (!window.electronAPI) return;
    const email = (authEmail?.value || '').trim();
    const password = authPassword?.value || '';
    const fullName = (authFullName?.value || '').trim();

    if (!email || !password) {
      setAuthStatus('error', 'Enter your email address and password.');
      return;
    }

    authSubmitBtn.disabled = true;
    setAuthStatus('testing', state.authMode === 'signup' ? 'Creating your account…' : 'Signing in…');

    try {
      const res = state.authMode === 'signup'
        ? await window.electronAPI.authSignUp({ fullName, email, password })
        : await window.electronAPI.authSignIn({ email, password });

      if (res && res.ok) {
        if (res.needsEmailVerification) {
          state.authPendingEmail = email;
          setAuthMode('otp');
          setAuthStatus('idle', res.message || `Enter the verification code sent to ${email}`);
        } else if (res.authenticated) {
          applyAuthStatus(res);
          await completeAuthAdvance();
        }
      } else {
        setAuthStatus('error', (res && res.error) || 'Authentication failed.');
      }
    } catch (e) {
      setAuthStatus('error', e.message || 'Authentication failed.');
    } finally {
      authSubmitBtn.disabled = false;
    }
  }

  if (authSubmitBtn) {
    authSubmitBtn.addEventListener('click', handleEmailAuthSubmit);
  }
  [authFullName, authEmail, authPassword].forEach((inputEl) => {
    if (inputEl) {
      inputEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          handleEmailAuthSubmit();
        }
      });
    }
  });

  if (authVerifyOtpBtn) {
    authVerifyOtpBtn.addEventListener('click', async () => {
      const token = (authOtpInput?.value || '').trim();
      const email = state.authPendingEmail || (authEmail?.value || '').trim();
      if (!email || !token) {
        setAuthStatus('error', 'Enter the verification code from your email.');
        return;
      }
      authVerifyOtpBtn.disabled = true;
      setAuthStatus('testing', 'Verifying code…');
      try {
        const res = await window.electronAPI.authVerifyOtp({ email, token });
        if (res && res.ok && res.authenticated) {
          applyAuthStatus(res);
          await completeAuthAdvance();
        } else {
          setAuthStatus('error', (res && res.error) || 'Invalid verification code.');
        }
      } catch (e) {
        setAuthStatus('error', e.message || 'Verification failed.');
      } finally {
        authVerifyOtpBtn.disabled = false;
      }
    });
  }

  if (authBackToLoginBtn) {
    authBackToLoginBtn.addEventListener('click', () => {
      setAuthMode('login');
      setAuthStatus('idle', 'Sign in with your verified email and password.');
    });
  }

  if (authOpenWebBtn) {
    authOpenWebBtn.addEventListener('click', async () => {
      if (!window.electronAPI || !window.electronAPI.openWebApp) return;
      authOpenWebBtn.disabled = true;
      try {
        await window.electronAPI.openWebApp();
      } finally {
        authOpenWebBtn.disabled = false;
      }
    });
  }

  if (finishOpenWebBtn) {
    finishOpenWebBtn.addEventListener('click', async () => {
      if (!window.electronAPI || !window.electronAPI.openWebApp) return;
      finishOpenWebBtn.disabled = true;
      try {
        await window.electronAPI.openWebApp();
      } finally {
        finishOpenWebBtn.disabled = false;
      }
    });
  }

  if (authResendOtpBtn) {
    authResendOtpBtn.addEventListener('click', async () => {
      const email = state.authPendingEmail || (authEmail?.value || '').trim();
      if (!email) return;
      authResendOtpBtn.disabled = true;
      setAuthStatus('testing', 'Resending confirmation email…');
      try {
        const res = await window.electronAPI.authResendOtp(email);
        if (res && res.ok) {
          setAuthStatus('success', res.message || 'Confirmation email sent.');
        } else {
          setAuthStatus('error', (res && res.error) || 'Failed to resend code.');
        }
      } finally {
        authResendOtpBtn.disabled = false;
      }
    });
  }

  if (authGoogleBtn) {
    authGoogleBtn.addEventListener('click', async () => {
      if (!window.electronAPI || !window.electronAPI.authWithGoogle) return;
      authGoogleBtn.disabled = true;
      setAuthStatus('testing', 'Complete Google sign-in in your browser…');
      try {
        const res = await window.electronAPI.authWithGoogle();
        if (res && res.ok && res.authenticated) {
          applyAuthStatus(res);
          await completeAuthAdvance();
        } else {
          setAuthStatus('error', (res && res.error) || 'Google sign-in failed or was cancelled.');
        }
      } catch (e) {
        setAuthStatus('error', e.message || 'Google sign-in failed.');
      } finally {
        authGoogleBtn.disabled = false;
      }
    });
  }

  if (authSignOutBtn) {
    authSignOutBtn.addEventListener('click', async () => {
      if (!window.electronAPI || !window.electronAPI.authSignOut) return;
      await window.electronAPI.authSignOut();
      setAuthMode('login');
      applyAuthStatus({ configured: state.authConfigured, authenticated: false, user: null });
    });
  }

  // ── Boot ──────────────────────────────────────────────────────────
  showScreen('welcome');

  function applyFirstRunStatus(s) {
    if (!s) return;
    state.sentinelExists = !!s.sentinelExists;
    state.managedAiReady = !!s.managedAiReady;
    state.llmConfigured = !!s.llmConfigured;
    if (s.openrouterModel && openrouterModelInput) {
      state.openrouterModel = s.openrouterModel;
      openrouterModelInput.value = s.openrouterModel;
    }
    if (s.openrouterConfigured) {
      state.openrouterConfigured = true;
      if (openrouterInput) openrouterInput.placeholder = '•••••••••••••••• (managed in backend)';
    }
    if (s.geminiConfigured) {
      state.geminiConfigured = true;
      if (geminiInput) geminiInput.placeholder = '•••••••••••••••• (managed in backend)';
    }
    if (s.auth) {
      applyAuthStatus(s.auth);
    }
    selectLlmProvider(s.llmProvider || (s.geminiConfigured && !s.openrouterConfigured ? 'gemini' : 'openrouter'));
    if ((s.openAuthScreen || (s.needsAuth && s.sentinelExists)) && state.authConfigured && !state.authAuthenticated) {
      state.step = orderScreenToStep('auth');
      showScreen('auth');
    }
    refreshStepper();
  }

  if (window.electronAPI && window.electronAPI.onFirstRun) {
    window.electronAPI.onFirstRun((s) => applyFirstRunStatus(s));
  }
  if (window.electronAPI && window.electronAPI.onAuthStateChanged) {
    window.electronAPI.onAuthStateChanged((auth) => applyAuthStatus(auth));
  }
  if (window.electronAPI && window.electronAPI.onAccountDetailsUpdated) {
    window.electronAPI.onAccountDetailsUpdated((details) => applyAuthStatus(details));
  }

  // Pre-populate backend AI & Supabase Auth status on boot.
  if (window.electronAPI && window.electronAPI.getFirstRunStatus) {
    window.electronAPI.getFirstRunStatus().then(applyFirstRunStatus).catch(() => { });
  }
})();
