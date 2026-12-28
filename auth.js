/* Google sign-in and backend calls, shared by index.html and admin.html. */
(function() {
  // Public identifier, not a secret. Must match GOOGLE_CLIENT_ID in Auth.js.
  var CLIENT_ID = '37834463082-o10f12566kkfj6h2tdqgo78fasq3vnb6.apps.googleusercontent.com';
  var API_URL = 'https://script.google.com/macros/s/AKfycbzjpZpVpf3TGzuXRT-U4cwaba7avlkZcRaVXN-LaOeqP5iFZT8d3WrCD9MsYW5wk2UfSg/exec';
  var STORE = 'zenSession';
  var session = null, onReady = null, started = false, overlay = null, gsiReady = false;
  var waiting = []; // requests paused until the user signs in again

  try { session = JSON.parse(localStorage.getItem(STORE)); } catch (e) {}

  function save(value) {
    session = value;
    try {
      if (value) localStorage.setItem(STORE, JSON.stringify(value));
      else localStorage.removeItem(STORE);
    } catch (e) {} // private browsing: stay signed in for this page only
  }

  // The backend occasionally answers with a non-JSON page; a quick retry
  // almost always works. Writes are de-duplicated on the server.
  function post(body, attemptsLeft) {
    return fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body)
    }).then(function(r) { return r.json(); }).catch(function(err) {
      if (attemptsLeft <= 1) throw err;
      return new Promise(function(resolve) { setTimeout(resolve, 700); })
        .then(function() { return post(body, attemptsLeft - 1); });
    });
  }

  function call(body) {
    var sent = session && session.session;
    return post(Object.assign({}, body, { session: sent }), 3).then(function(data) {
      if (data && data.code === 'AUTH') {
        // Another request already led to a new sign-in: just send again.
        if (session && session.session !== sent) return call(body);
        save(null);
        showLogin('Your session has ended. Please sign in again to continue.');
        return new Promise(function(resolve) { waiting.push(resolve); })
          .then(function() { return call(body); });
      }
      return data;
    });
  }

  function message(text) { overlay.querySelector('#zenLoginMsg').textContent = text || ''; }

  function showLogin(text) {
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');
      overlay.setAttribute('aria-label', 'Sign in');
      overlay.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#f8fafc;display:flex;align-items:center;justify-content:center;padding:20px;font-family:Inter,Arial,sans-serif';
      overlay.innerHTML = '<div style="background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:32px 24px;width:100%;max-width:380px;text-align:center">' +
        '<h1 style="font-size:22px;font-weight:700;margin:0 0 8px;color:#0f172a">ZEN Sales Tracker</h1>' +
        '<p style="font-size:14px;color:#475569;margin:0 0 20px">Sign in with your Karibu World or Kisima Water Google account.</p>' +
        '<div id="zenLoginBtn" style="display:flex;justify-content:center;min-height:44px"></div>' +
        '<p id="zenLoginMsg" role="alert" style="font-size:14px;color:#b91c1c;margin:16px 0 0"></p></div>';
      document.body.appendChild(overlay);
    }
    overlay.style.display = 'flex';
    message(text);
    renderButton();
  }

  function renderButton() {
    if (!gsiReady || !overlay) return;
    var el = overlay.querySelector('#zenLoginBtn');
    el.innerHTML = '';
    google.accounts.id.renderButton(el, { theme: 'filled_blue', size: 'large', text: 'signin_with', width: 280 });
  }

  function onCredential(response) {
    message('Signing in...');
    post({ action: 'login', credential: response.credential }, 3).then(function(data) {
      if (!data || !data.session) { message((data && data.error) || 'Sign-in failed. Please try again.'); return; }
      save(data);
      overlay.style.display = 'none';
      begin();
      waiting.splice(0).forEach(function(resume) { resume(); });
    }).catch(function() { message('Could not reach the server. Please try again.'); });
  }

  function begin() {
    var who = document.getElementById('userEmail');
    if (who) who.textContent = session.email;
    var admin = document.getElementById('adminLink');
    if (admin) admin.style.display = session.isAdmin ? '' : 'none';
    var bar = document.getElementById('userBar');
    if (bar) bar.style.display = '';
    if (!started) { started = true; onReady(); }
  }

  function start(callback) {
    onReady = callback;
    var out = document.getElementById('signOutBtn');
    if (out) out.addEventListener('click', function() {
      save(null);
      if (gsiReady) google.accounts.id.disableAutoSelect();
      location.reload();
    });
    var s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.onload = function() {
      google.accounts.id.initialize({ client_id: CLIENT_ID, callback: onCredential });
      gsiReady = true;
      renderButton();
    };
    s.onerror = function() { if (overlay) message('Could not load Google sign-in. Check your connection and reload.'); };
    document.head.appendChild(s);
    if (session && session.session && session.exp > Date.now()) begin();
    else { save(null); showLogin(''); }
  }

  window.ZenAuth = { start: start, call: call };
})();
