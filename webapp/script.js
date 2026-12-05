/* Medha-one webapp interactions */
(function () {
  'use strict';

  var REPO = 'TechyCSR/Medha-one';
  var el = function (id) { return document.getElementById(id); };
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- Nav: scroll state + mobile menu ---------- */
  var nav = el('nav');
  var onScroll = function () {
    if (window.scrollY > 12) { nav.classList.add('scrolled'); }
    else { nav.classList.remove('scrolled'); }
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  var menuBtn = el('menu-btn');
  var mobileMenu = el('mobile-menu');
  if (menuBtn) {
    menuBtn.addEventListener('click', function () {
      var open = nav.classList.toggle('open');
      menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      menuBtn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
      if (mobileMenu) { mobileMenu.hidden = !open; }
    });
    mobileMenu.querySelectorAll('a').forEach(function (a) {
      a.addEventListener('click', function () {
        nav.classList.remove('open');
        menuBtn.setAttribute('aria-expanded', 'false');
        menuBtn.setAttribute('aria-label', 'Open menu');
        mobileMenu.hidden = true;
      });
    });
  }

  /* ---------- Reveal on scroll ---------- */
  var revealTargets = document.querySelectorAll('.card, .step, .faq details, .platform, .install-list li, .section-title, .section-sub');
  if ('IntersectionObserver' in window && !reduceMotion) {
    revealTargets.forEach(function (t) { t.classList.add('reveal'); });
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    revealTargets.forEach(function (t) { io.observe(t); });
  }

  /* ---------- Hero tilt ---------- */
  var tilt = el('tilt');
  var stage = tilt ? tilt.parentElement : null;
  if (tilt && stage && !reduceMotion && window.matchMedia('(hover: hover)').matches) {
    stage.addEventListener('mousemove', function (ev) {
      var r = stage.getBoundingClientRect();
      var px = (ev.clientX - r.left) / r.width;
      var py = (ev.clientY - r.top) / r.height;
      var rx = (py - 0.5) * -10;
      var ry = (px - 0.5) * 12;
      tilt.style.transform = 'rotateX(' + rx + 'deg) rotateY(' + ry + 'deg)';
    });
    stage.addEventListener('mouseleave', function () {
      tilt.style.transition = 'transform .5s ease-out';
      tilt.style.transform = 'rotateX(0) rotateY(0)';
      setTimeout(function () { tilt.style.transition = 'transform .15s ease-out'; }, 500);
    });
  }

  /* ---------- Streaming code typing animation ---------- */
  var codeEl = el('type-code');
  if (codeEl && !reduceMotion) {
    var snippet =
      'int findDuplicate(vector<int>& nums) {\n' +
      '    int slow = nums[0], fast = nums[0];\n' +
      '    do {\n' +
      '        slow = nums[slow];\n' +
      '        fast = nums[nums[fast]];\n' +
      '    } while (slow != fast);\n' +
      '    return slow;\n' +
      '}';
    var i = 0;
    var typeNext = function () {
      codeEl.textContent = snippet.slice(0, i);
      i++;
      if (i <= snippet.length) {
        setTimeout(typeNext, 22 + Math.round(Math.sin(i) * 8) + 8);
      } else {
        setTimeout(function () { i = 0; typeNext(); }, 4200);
      }
    };
    typeNext();
  } else if (codeEl) {
    codeEl.textContent = 'int findDuplicate(vector<int>& nums) { ... }';
  }

  /* ---------- GitHub stars ---------- */
  var starEl = el('star-count');
  fetch('https://api.github.com/repos/' + REPO, { headers: { Accept: 'application/vnd.github+json' } })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (d) {
      if (d && typeof d.stargazers_count === 'number') {
        var label = d.stargazers_count >= 1000
          ? (d.stargazers_count / 1000).toFixed(1) + 'k'
          : String(d.stargazers_count);
        if (starEl) { starEl.textContent = label; }
      }
    })
    .catch(function () { });

  /* ---------- GitHub total downloads (live, mirrors README badge) ---------- */
  var dlEl = el('dl-count-nav');
  var dlElMobile = el('dl-count-mobile');
  fetch('https://img.shields.io/github/downloads/TechyCSR/Medha-one/total.json')
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (d) {
      if (d && typeof d.value === 'string' && d.value.length) {
        if (dlEl) { dlEl.textContent = d.value + ' downloads'; }
        if (dlElMobile) { dlElMobile.textContent = d.value; }
      }
    })
    .catch(function () { });

  /* ---------- OS detection ---------- */
  function detectOS() {
    var ua = (navigator.userAgent || '').toLowerCase();
    var plat = (navigator.platform || '').toLowerCase();
    if (ua.indexOf('windows') !== -1 || plat.indexOf('win') !== -1) return 'windows';
    if (ua.indexOf('mac') !== -1 || plat.indexOf('mac') !== -1) return 'macos';
    if (ua.indexOf('linux') !== -1 || ua.indexOf('x11') !== -1) return 'linux-deb';
    return null;
  }

  /* ---------- Platforms (pre-built: Windows + Linux only) ---------- */
  var PLATFORMS = [
    {
      id: 'windows', label: 'Windows', icon: 'i-windows', note: 'NSIS installer. Adds a Start Menu shortcut.',
      match: function (n) { return n.endsWith('.exe') && n.indexOf('blockmap') === -1; }
    },
    {
      id: 'linux-deb', label: 'Linux, Debian or Ubuntu', icon: 'i-linux', note: 'Pulls system deps automatically.',
      match: function (n) { return n.endsWith('.deb'); }
    },
    {
      id: 'linux-appimage', label: 'Linux, universal', icon: 'i-linux', note: 'No install. Mark executable and run.',
      match: function (n) { return n.endsWith('.appimage'); }
    }
  ];

  function fmtBytes(b) {
    if (!b) return '';
    if (b < 1048576) return Math.round(b / 1024) + ' KB';
    return (b / 1048576).toFixed(1) + ' MB';
  }
  function fmtDate(iso) {
    try { return new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }); }
    catch (e) { return ''; }
  }
  function icon(id) { return '<svg class="ic"><use href="#' + id + '"/></svg>'; }

  function assetRow(a) {
    return '<a class="asset" href="' + a.browser_download_url + '" target="_blank" rel="noopener" download>' +
      icon('i-download') +
      '<span class="meta"><span class="fname">' + a.name + '</span>' +
      '<span class="fsize">' + fmtBytes(a.size) + '</span></span>' +
      '<span class="go">' + '<svg class="ic"><use href="#i-arrow"/></svg>' + '</span>' +
      '</a>';
  }

  function renderRelease(rel) {
    var assets = (rel.assets || []).filter(function (a) {
      var n = a.name.toLowerCase();
      return !n.endsWith('.blockmap') && !n.endsWith('.yml') && n !== 'sha256sums.txt';
    });

    // Version banner
    el('dl-version').innerHTML =
      '<span class="tag"><span class="dot"></span>' + rel.tag_name +
      '<span class="when">released ' + fmtDate(rel.published_at) + '</span></span>';

    // Per-platform matched assets
    var byPlatform = PLATFORMS.map(function (p) {
      var matched = assets.filter(function (a) { return p.match(a.name.toLowerCase()); });
      return { p: p, assets: matched };
    });

    // Grid
    var macCard =
      '<div class="platform">' +
      '<div class="platform-head">' + icon('i-apple') + '<h4>macOS</h4></div>' +
      '<p class="pnote">No pre-built download &mdash; the unsigned app is blocked by Gatekeeper. Build from source instead.</p>' +
      '<div class="dl-links">' +
      '<a class="asset" href="https://github.com/' + REPO + '#quick-start" target="_blank" rel="noopener">' +
      icon('i-download') +
      '<span class="meta"><span class="fname">git clone &amp; ./setup.sh</span>' +
      '<span class="fsize">Runs from source</span></span>' +
      '<span class="go"><svg class="ic"><use href="#i-arrow"/></svg></span>' +
      '</a>' +
      '</div>' +
      '</div>';
    el('dl-grid').innerHTML = byPlatform.map(function (g) {
      var links = g.assets.length
        ? g.assets.map(assetRow).join('')
        : '<span class="asset empty">Not in this release</span>';
      return '<div class="platform">' +
        '<div class="platform-head">' + icon(g.p.icon) + '<h4>' + g.p.label + '</h4></div>' +
        '<p class="pnote">' + g.p.note + '</p>' +
        '<div class="dl-links">' + links + '</div>' +
        '</div>';
    }).join('') + macCard;

    // Recommended card for the visitor's OS
    var os = detectOS();
    if (os === 'macos') {
      el('dl-recommend').innerHTML =
        '<div class="rec-left">' +
        '<span class="rec-ic">' + icon('i-apple') + '</span>' +
        '<span class="rec-text">' +
        '<span class="rec-label">You are on macOS</span>' +
        '<span class="rec-title">Build from source</span>' +
        '<span class="rec-file">No signed build yet &middot; one-line ./setup.sh</span>' +
        '</span>' +
        '</div>' +
        '<a class="btn btn-solid" href="https://github.com/' + REPO + '#quick-start" target="_blank" rel="noopener">' +
        icon('i-download') + 'How to run</a>';
      el('dl-recommend').classList.remove('hidden');
      var heroLblMac = el('hero-dl-label');
      if (heroLblMac) { heroLblMac.textContent = 'Build from source for macOS'; }
    } else {
      var rec = null;
      for (var k = 0; k < byPlatform.length; k++) {
        if (byPlatform[k].p.id === os && byPlatform[k].assets.length) { rec = byPlatform[k]; break; }
      }
      if (rec) {
        var a = rec.assets[0];
        el('dl-recommend').innerHTML =
          '<div class="rec-left">' +
          '<span class="rec-ic">' + icon(rec.p.icon) + '</span>' +
          '<span class="rec-text">' +
          '<span class="rec-label">Recommended for you</span>' +
          '<span class="rec-title">' + rec.p.label + '</span>' +
          '<span class="rec-file">' + a.name + ' &middot; ' + fmtBytes(a.size) + '</span>' +
          '</span>' +
          '</div>' +
          '<a class="btn btn-solid" href="' + a.browser_download_url + '" target="_blank" rel="noopener" download>' +
          icon('i-download') + 'Download</a>';
        el('dl-recommend').classList.remove('hidden');
        var heroLbl = el('hero-dl-label');
        if (heroLbl) { heroLbl.textContent = 'Download for ' + (os.indexOf('win') === 0 ? 'Windows' : 'Linux'); }
      }
    }

    el('dl-loading').classList.add('hidden');
    el('dl-version').classList.remove('hidden');
    el('dl-grid').classList.remove('hidden');
    el('dl-foot').classList.remove('hidden');

    // Animate freshly added cards
    if ('IntersectionObserver' in window && !reduceMotion) {
      el('dl-grid').querySelectorAll('.platform').forEach(function (p) {
        p.classList.add('reveal');
        var o = new IntersectionObserver(function (en) {
          en.forEach(function (x) { if (x.isIntersecting) { x.target.classList.add('in'); o.unobserve(x.target); } });
        }, { threshold: 0.1 });
        o.observe(p);
      });
    }
  }

  function showDownloadError() {
    el('dl-loading').classList.add('hidden');
    el('dl-error').classList.remove('hidden');
  }

  fetch('https://api.github.com/repos/' + REPO + '/releases/latest', { headers: { Accept: 'application/vnd.github+json' } })
    .then(function (r) { return r.ok ? r.json() : Promise.reject(r.status); })
    .then(renderRelease)
    .catch(showDownloadError);

  /* ── Supabase Auth (Web App: public publishable key only) ── */
  var SUPABASE_URL = 'https://orjajmwdyzmqatphowxg.supabase.co';
  var SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_QAzFabemdRHCW2NM6Xgc7Q_HxBi5aNZ';
  var AUTH_STORAGE_KEY = 'medha_one_supabase_session';
  var PKCE_STORAGE_KEY = 'medha_one_pkce_verifier';

  var navAuthBtn = el('nav-auth-btn');
  var navAuthLabel = el('nav-auth-label');
  var mobileAuthLink = el('mobile-auth-link');
  var authBackdrop = el('auth-backdrop');
  var authCloseBtn = el('auth-close-btn');
  var webAuthSigned = el('web-auth-signed');
  var webAuthForm = el('web-auth-form');
  var webAuthAvatar = el('web-auth-avatar');
  var webAuthName = el('web-auth-name');
  var webAuthEmail = el('web-auth-email');
  var webAuthBadge = el('web-auth-badge');
  var webSyncSummary = el('web-sync-summary');
  var webAccFullname = el('web-acc-fullname');
  var webAccRole = el('web-acc-role');
  var webAccLevel = el('web-acc-level');
  var webAccCompanies = el('web-acc-companies');
  var webAccSave = el('web-acc-save');
  var webAuthSignout = el('web-auth-signout');
  var realtimeWs = null;
  var realtimeHb = null;
  var realtimeTopic = null;
  var realtimeRef = 0;
  var activePublicUserId = null;
  var webAuthGoogle = el('web-auth-google');
  var webTabLogin = el('web-tab-login');
  var webTabSignup = el('web-tab-signup');
  var webNameWrap = el('web-name-wrap');
  var webAuthFullname = el('web-auth-fullname');
  var webAuthEmailIn = el('web-auth-email-in');
  var webAuthPassword = el('web-auth-password');
  var webOtpWrap = el('web-otp-wrap');
  var webAuthOtp = el('web-auth-otp');
  var webAuthVerify = el('web-auth-verify');
  var webAuthResend = el('web-auth-resend');
  var webAuthSubmit = el('web-auth-submit');
  var webAuthMsg = el('web-auth-msg');

  var webAuthMode = 'login';
  var pendingEmail = '';

  function showWebAuthMsg(text, kind) {
    if (!webAuthMsg) return;
    if (!text) {
      webAuthMsg.className = 'web-auth-msg hidden';
      webAuthMsg.textContent = '';
      return;
    }
    webAuthMsg.className = 'web-auth-msg' + (kind ? ' ' + kind : '');
    webAuthMsg.textContent = text;
  }

  function setWebAuthMode(mode) {
    webAuthMode = mode;
    if (webTabLogin) webTabLogin.classList.toggle('active', mode === 'login');
    if (webTabSignup) webTabSignup.classList.toggle('active', mode === 'signup');
    if (webNameWrap) webNameWrap.classList.toggle('hidden', mode !== 'signup');
    if (webOtpWrap) webOtpWrap.classList.toggle('hidden', mode !== 'otp');
    if (webAuthSubmit) {
      webAuthSubmit.classList.toggle('hidden', mode === 'otp');
      webAuthSubmit.textContent = mode === 'signup' ? 'Create Account' : 'Log In';
    }
    if (webAuthPassword) {
      webAuthPassword.autocomplete = mode === 'signup' ? 'new-password' : 'current-password';
    }
  }

  function getStoredSession() {
    try {
      return JSON.parse(localStorage.getItem(AUTH_STORAGE_KEY) || 'null');
    } catch (_) {
      return null;
    }
  }

  function saveStoredSession(session) {
    try {
      if (session && session.access_token) {
        localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
      } else {
        localStorage.removeItem(AUTH_STORAGE_KEY);
      }
    } catch (_) {}
  }

  function sbHeaders(accessToken) {
    return {
      apikey: SUPABASE_PUBLISHABLE_KEY,
      Authorization: 'Bearer ' + (accessToken || SUPABASE_PUBLISHABLE_KEY),
      'Content-Type': 'application/json',
    };
  }

  async function sbFetch(path, opts) {
    var o = opts || {};
    var res = await fetch(SUPABASE_URL + path, {
      method: o.method || 'GET',
      headers: sbHeaders(o.accessToken),
      body: o.body ? JSON.stringify(o.body) : undefined,
    });
    var text = await res.text();
    var json = null;
    try { json = text ? JSON.parse(text) : null; } catch (_) {}
    if (!res.ok) {
      var msg = (json && (json.error_description || json.msg || json.message || json.error)) || ('HTTP ' + res.status);
      throw new Error(msg);
    }
    return json;
  }

  async function syncPublicUserWeb(session) {
    if (!session || !session.access_token || !session.user) return;
    var u = session.user;
    var meta = u.user_metadata || {};
    var payload = {
      id: u.id,
      email: u.email,
      full_name: meta.full_name || meta.name || (u.email ? u.email.split('@')[0] : 'Medha User'),
      is_active: true,
      is_verified: Boolean(u.email_confirmed_at || u.confirmed_at)
    };
    try {
      await fetch(SUPABASE_URL + '/rest/v1/users?on_conflict=id', {
        method: 'POST',
        headers: {
          apikey: SUPABASE_PUBLISHABLE_KEY,
          Authorization: 'Bearer ' + session.access_token,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=minimal',
        },
        body: JSON.stringify(payload),
      });
    } catch (_) {}
  }

  async function loadWebSyncSummary(session) {
    if (!webSyncSummary) return;
    if (!session || !session.access_token || !session.user) {
      webSyncSummary.classList.add('hidden');
      webSyncSummary.innerHTML = '';
      return;
    }
    var email = session.user.email || '';
    var uid = session.user.id;
    try {
      var headers = {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: 'Bearer ' + session.access_token,
        Accept: 'application/json',
      };
      // Resolve shared public.users row by email first so desktop & web share one ID
      if (email) {
        var uRes = await fetch(SUPABASE_URL + '/rest/v1/users?email=eq.' + encodeURIComponent(email.toLowerCase()) + '&select=id,full_name,plan_type,is_verified&limit=1', { headers: headers }).then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; });
        if (Array.isArray(uRes) && uRes[0]) {
          uid = uRes[0].id;
          if (uRes[0].full_name && webAuthName) webAuthName.textContent = uRes[0].full_name;
          if (uRes[0].full_name && webAccFullname && document.activeElement !== webAccFullname) {
            webAccFullname.value = uRes[0].full_name;
          }
        }
      }
      activePublicUserId = uid;
      connectWebRealtime(session, uid);

      var results = await Promise.all([
        fetch(SUPABASE_URL + '/rest/v1/profiles?user_id=eq.' + encodeURIComponent(uid) + '&select=*&limit=1', { headers: headers }).then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; }),
        fetch(SUPABASE_URL + '/rest/v1/resumes?user_id=eq.' + encodeURIComponent(uid) + '&select=name,status,updated_at&order=updated_at.desc&limit=1', { headers: headers }).then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; }),
        fetch(SUPABASE_URL + '/rest/v1/question_analyses?user_id=eq.' + encodeURIComponent(uid) + '&select=id,topic,created_at&order=created_at.desc&limit=50', { headers: headers }).then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; }),
        fetch(SUPABASE_URL + '/rest/v1/interview_sessions?user_id=eq.' + encodeURIComponent(uid) + '&select=id,title,track&order=created_at.desc&limit=50', { headers: headers }).then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; })
      ]);
      var profile = Array.isArray(results[0]) ? results[0][0] : null;
      var resume = Array.isArray(results[1]) ? results[1][0] : null;
      var questions = Array.isArray(results[2]) ? results[2] : [];
      var sessions = Array.isArray(results[3]) ? results[3] : [];

      if (profile) {
        if (webAccRole && document.activeElement !== webAccRole) webAccRole.value = profile.target_role || 'Software Engineer';
        if (webAccLevel && document.activeElement !== webAccLevel && profile.experience_level) webAccLevel.value = profile.experience_level;
        if (webAccCompanies && document.activeElement !== webAccCompanies) webAccCompanies.value = profile.target_companies || '';
      }

      var rows = [];
      if (profile) {
        var langs = Array.isArray(profile.preferred_languages) ? profile.preferred_languages.join(', ') : '';
        if (langs) rows.push('<div class="web-sync-row"><span>Languages</span><strong>' + langs + '</strong></div>');
      }
      rows.push('<div class="web-sync-row"><span>Synced Resume</span><strong>' + (resume ? (resume.name + ' (' + (resume.status || 'Synced') + ')') : 'None uploaded') + '</strong></div>');
      rows.push('<div class="web-sync-row"><span>Synced Questions / Sessions</span><strong>' + questions.length + ' Qs · ' + sessions.length + ' Sessions</strong></div>');
      rows.push('<div class="web-sync-row"><span>Last Updated</span><strong>' + new Date().toLocaleTimeString() + '</strong></div>');

      webSyncSummary.innerHTML = rows.join('');
      webSyncSummary.classList.remove('hidden');
    } catch (_) {
      webSyncSummary.classList.add('hidden');
    }
  }

  function disconnectWebRealtime() {
    if (realtimeHb) { clearInterval(realtimeHb); realtimeHb = null; }
    if (realtimeWs) {
      try { realtimeWs.close(); } catch (_) {}
      realtimeWs = null;
    }
    realtimeTopic = null;
  }

  function broadcastWebRealtimeSync(reason) {
    if (!realtimeWs || realtimeWs.readyState !== 1 || !realtimeTopic) return;
    try {
      realtimeWs.send(JSON.stringify({
        topic: realtimeTopic,
        event: 'broadcast',
        payload: {
          type: 'broadcast',
          event: 'account-sync',
          payload: { source: 'web', reason: reason || 'sync', userId: activePublicUserId, timestamp: new Date().toISOString() }
        },
        ref: String(++realtimeRef)
      }));
    } catch (_) {}
  }

  function connectWebRealtime(session, uid) {
    if (!session || !session.access_token || !uid || typeof WebSocket === 'undefined') return;
    var topic = 'realtime:medha-user:' + uid;
    if (realtimeWs && realtimeTopic === topic && realtimeWs.readyState <= 1) return;
    disconnectWebRealtime();
    realtimeTopic = topic;

    try {
      var wsUrl = SUPABASE_URL.replace(/^http/i, 'ws') + '/realtime/v1/websocket?apikey=' + encodeURIComponent(SUPABASE_PUBLISHABLE_KEY) + '&vsn=1.0.0';
      var ws = new WebSocket(wsUrl);
      realtimeWs = ws;

      ws.addEventListener('open', function () {
        ws.send(JSON.stringify({
          topic: topic,
          event: 'phx_join',
          payload: {
            config: { broadcast: { self: false, ack: false }, presence: { key: 'web' } },
            access_token: session.access_token
          },
          ref: String(++realtimeRef)
        }));
        if (webAuthBadge) webAuthBadge.textContent = '● Real-Time Sync Active';
        if (realtimeHb) clearInterval(realtimeHb);
        realtimeHb = setInterval(function () {
          if (ws.readyState === 1) {
            ws.send(JSON.stringify({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(++realtimeRef) }));
          }
        }, 25000);
      });

      ws.addEventListener('message', function (ev) {
        try {
          var msg = JSON.parse(ev.data);
          if (msg.event === 'broadcast' && msg.payload && msg.payload.event === 'account-sync') {
            var latest = getStoredSession();
            if (latest && latest.access_token) loadWebSyncSummary(latest);
          }
        } catch (_) {}
      });

      ws.addEventListener('close', function () {
        if (realtimeHb) { clearInterval(realtimeHb); realtimeHb = null; }
        if (realtimeWs === ws) realtimeWs = null;
      });
    } catch (_) {}
  }

  function renderWebSession(session) {
    var user = session && session.user;
    if (navAuthLabel) {
      if (user) {
        var name = (user.user_metadata && (user.user_metadata.full_name || user.user_metadata.name)) || user.email || 'Account';
        navAuthLabel.textContent = name.split(' ')[0];
      } else {
        navAuthLabel.textContent = 'Log In';
      }
    }
    if (mobileAuthLink) {
      mobileAuthLink.textContent = user ? ('Account (' + (user.email || 'Signed in') + ')') : 'Log In / Sign Up';
    }
    if (webAuthSigned) webAuthSigned.classList.toggle('hidden', !user);
    if (webAuthForm) webAuthForm.classList.toggle('hidden', !!user);
    if (user) {
      var fullName = (user.user_metadata && (user.user_metadata.full_name || user.user_metadata.name)) || (user.email ? user.email.split('@')[0] : 'Account');
      if (webAuthName) webAuthName.textContent = fullName;
      if (webAuthEmail) webAuthEmail.textContent = user.email || '';
      if (webAuthAvatar) webAuthAvatar.textContent = (fullName[0] || 'M').toUpperCase();
      if (webAccFullname && document.activeElement !== webAccFullname) webAccFullname.value = fullName;
      loadWebSyncSummary(session);
    } else {
      disconnectWebRealtime();
      if (webSyncSummary) {
        webSyncSummary.classList.add('hidden');
        webSyncSummary.innerHTML = '';
      }
    }
  }

  function openAuthModal() {
    if (!authBackdrop) return;
    showWebAuthMsg('', '');
    authBackdrop.hidden = false;
  }

  function closeAuthModal() {
    if (!authBackdrop) return;
    authBackdrop.hidden = true;
  }

  if (navAuthBtn) navAuthBtn.addEventListener('click', openAuthModal);
  if (mobileAuthLink) {
    mobileAuthLink.addEventListener('click', function (e) {
      e.preventDefault();
      if (mobileMenu && !mobileMenu.hidden && menuBtn) menuBtn.click();
      openAuthModal();
    });
  }
  if (authCloseBtn) authCloseBtn.addEventListener('click', closeAuthModal);
  if (authBackdrop) {
    authBackdrop.addEventListener('click', function (e) {
      if (e.target === authBackdrop) closeAuthModal();
    });
  }
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && authBackdrop && !authBackdrop.hidden) closeAuthModal();
  });

  if (webTabLogin) webTabLogin.addEventListener('click', function () { setWebAuthMode('login'); showWebAuthMsg('', ''); });
  if (webTabSignup) webTabSignup.addEventListener('click', function () { setWebAuthMode('signup'); showWebAuthMsg('', ''); });

  async function base64UrlSha256(verifier) {
    var data = new TextEncoder().encode(verifier);
    var digest = await crypto.subtle.digest('SHA-256', data);
    var bytes = new Uint8Array(digest);
    var str = '';
    for (var i = 0; i < bytes.length; i++) str += String.fromCharCode(bytes[i]);
    return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function randomVerifier() {
    var arr = new Uint8Array(32);
    crypto.getRandomValues(arr);
    var str = '';
    for (var i = 0; i < arr.length; i++) str += String.fromCharCode(arr[i]);
    return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  if (webAuthGoogle) {
    webAuthGoogle.addEventListener('click', async function () {
      try {
        var redirectTo = window.location.origin + window.location.pathname;
        var url = SUPABASE_URL + '/auth/v1/authorize?provider=google&redirect_to=' + encodeURIComponent(redirectTo);
        if (window.crypto && window.crypto.subtle) {
          var verifier = randomVerifier();
          sessionStorage.setItem(PKCE_STORAGE_KEY, verifier);
          var challenge = await base64UrlSha256(verifier);
          url += '&code_challenge=' + encodeURIComponent(challenge) + '&code_challenge_method=s256';
        }
        window.location.href = url;
      } catch (err) {
        showWebAuthMsg(err.message || 'Unable to start Google sign-in.', 'err');
      }
    });
  }

  if (webAuthSubmit) {
    webAuthSubmit.addEventListener('click', async function () {
      var email = (webAuthEmailIn && webAuthEmailIn.value || '').trim();
      var password = (webAuthPassword && webAuthPassword.value) || '';
      var fullName = (webAuthFullname && webAuthFullname.value || '').trim();
      if (!email || !password) {
        showWebAuthMsg('Please enter your email and password.', 'err');
        return;
      }
      webAuthSubmit.disabled = true;
      showWebAuthMsg(webAuthMode === 'signup' ? 'Creating account…' : 'Signing in…', '');
      try {
        var data;
        if (webAuthMode === 'signup') {
          data = await sbFetch('/auth/v1/signup', {
            method: 'POST',
            body: { email: email, password: password, data: { full_name: fullName || email.split('@')[0] } },
          });
          if (!data || !data.access_token) {
            pendingEmail = email;
            setWebAuthMode('otp');
            showWebAuthMsg('Check your email for the verification code.', 'ok');
            return;
          }
        } else {
          data = await sbFetch('/auth/v1/token?grant_type=password', {
            method: 'POST',
            body: { email: email, password: password },
          });
        }
        saveStoredSession(data);
        renderWebSession(data);
        syncPublicUserWeb(data);
        showWebAuthMsg('Signed in successfully!', 'ok');
        setTimeout(closeAuthModal, 600);
      } catch (err) {
        showWebAuthMsg(err.message || 'Authentication failed.', 'err');
      } finally {
        webAuthSubmit.disabled = false;
      }
    });
  }

  if (webAuthVerify) {
    webAuthVerify.addEventListener('click', async function () {
      var email = pendingEmail || (webAuthEmailIn && webAuthEmailIn.value || '').trim();
      var token = (webAuthOtp && webAuthOtp.value || '').trim();
      if (!email || !token) {
        showWebAuthMsg('Enter your verification code.', 'err');
        return;
      }
      webAuthVerify.disabled = true;
      try {
        var data = await sbFetch('/auth/v1/verify', {
          method: 'POST',
          body: { type: 'signup', email: email, token: token },
        });
        saveStoredSession(data);
        renderWebSession(data);
        syncPublicUserWeb(data);
        showWebAuthMsg('Email verified! Signed in.', 'ok');
        setTimeout(closeAuthModal, 600);
      } catch (err) {
        showWebAuthMsg(err.message || 'Verification failed.', 'err');
      } finally {
        webAuthVerify.disabled = false;
      }
    });
  }

  if (webAuthResend) {
    webAuthResend.addEventListener('click', async function () {
      var email = pendingEmail || (webAuthEmailIn && webAuthEmailIn.value || '').trim();
      if (!email) return;
      try {
        await sbFetch('/auth/v1/resend', { method: 'POST', body: { type: 'signup', email: email } });
        showWebAuthMsg('Verification email resent.', 'ok');
      } catch (err) {
        showWebAuthMsg(err.message || 'Failed to resend.', 'err');
      }
    });
  }

  if (webAccSave) {
    webAccSave.addEventListener('click', async function () {
      var s = getStoredSession();
      if (!s || !s.access_token || !s.user) return;
      var fullName = (webAccFullname && webAccFullname.value || '').trim();
      var targetRole = (webAccRole && webAccRole.value || '').trim() || 'Software Engineer';
      var expLevel = (webAccLevel && webAccLevel.value) || 'Mid-Level';
      var targetCompanies = (webAccCompanies && webAccCompanies.value || '').trim();
      var uid = activePublicUserId || s.user.id;
      var nowIso = new Date().toISOString();

      webAccSave.disabled = true;
      showWebAuthMsg('Saving & syncing account details…', '');
      try {
        if (fullName) {
          var updatedUser = await sbFetch('/auth/v1/user', {
            method: 'PUT',
            accessToken: s.access_token,
            body: { data: { full_name: fullName } }
          });
          if (updatedUser) {
            s.user = updatedUser;
            saveStoredSession(s);
          }
          await fetch(SUPABASE_URL + '/rest/v1/users?id=eq.' + encodeURIComponent(uid), {
            method: 'PATCH',
            headers: sbHeaders(s.access_token),
            body: JSON.stringify({ full_name: fullName, updated_at: nowIso })
          });
        }
        await fetch(SUPABASE_URL + '/rest/v1/profiles?user_id=eq.' + encodeURIComponent(uid), {
          method: 'PATCH',
          headers: sbHeaders(s.access_token),
          body: JSON.stringify({
            target_role: targetRole,
            experience_level: expLevel,
            target_companies: targetCompanies,
            updated_at: nowIso
          })
        });
        renderWebSession(s);
        broadcastWebRealtimeSync('web-account-updated');
        showWebAuthMsg('Saved & synced to Desktop in real time!', 'ok');
      } catch (err) {
        showWebAuthMsg(err.message || 'Could not update account details.', 'err');
      } finally {
        webAccSave.disabled = false;
      }
    });
  }

  if (webAuthSignout) {
    webAuthSignout.addEventListener('click', async function () {
      var s = getStoredSession();
      if (s && s.access_token) {
        try { await sbFetch('/auth/v1/logout', { method: 'POST', accessToken: s.access_token }); } catch (_) {}
      }
      saveStoredSession(null);
      setWebAuthMode('login');
      renderWebSession(null);
      showWebAuthMsg('Signed out.', 'ok');
    });
  }

  // Handle OAuth redirect callback (?code=... or #access_token=...) and desktop handoff (#desktop_auth=1&access_token=...)
  (async function initWebAuth() {
    var openedFromDesktop = false;
    try {
      var urlParams = new URLSearchParams(window.location.search);
      var hashParams = new URLSearchParams((window.location.hash || '').replace(/^#/, ''));
      var code = urlParams.get('code');
      var verifier = sessionStorage.getItem(PKCE_STORAGE_KEY);
      if (code && verifier) {
        sessionStorage.removeItem(PKCE_STORAGE_KEY);
        var session = await sbFetch('/auth/v1/token?grant_type=pkce', {
          method: 'POST',
          body: { auth_code: code, code_verifier: verifier },
        });
        saveStoredSession(session);
        window.history.replaceState({}, document.title, window.location.pathname);
      } else if (hashParams.get('access_token')) {
        openedFromDesktop = hashParams.get('desktop_auth') === '1';
        var accessToken = hashParams.get('access_token');
        var refreshToken = hashParams.get('refresh_token') || '';
        var user = await sbFetch('/auth/v1/user', { accessToken: accessToken });
        saveStoredSession({ access_token: accessToken, refresh_token: refreshToken, user: user });
        window.history.replaceState({}, document.title, window.location.pathname);
      }
    } catch (_) {}

    var stored = getStoredSession();
    if (stored && stored.access_token) {
      try {
        var user = await sbFetch('/auth/v1/user', { accessToken: stored.access_token });
        stored.user = user;
        saveStoredSession(stored);
        syncPublicUserWeb(stored);
      } catch (_) {
        if (stored.refresh_token) {
          try {
            stored = await sbFetch('/auth/v1/token?grant_type=refresh_token', {
              method: 'POST',
              body: { refresh_token: stored.refresh_token },
            });
            saveStoredSession(stored);
          } catch (__) {
            stored = null;
            saveStoredSession(null);
          }
        } else {
          stored = null;
          saveStoredSession(null);
        }
      }
    }
    renderWebSession(stored);
    if (openedFromDesktop && stored && stored.user) {
      openAuthModal();
      showWebAuthMsg('Connected from Medha-one Desktop!', 'ok');
    }
  })();
})();
