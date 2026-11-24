/* Atlanty - pantalla de inicio de sesión.
   Ubicación: atlanty_review/public/assets/js/auth.js
   Debe cargarse ANTES de los demás scripts en index.html. */
(function () {
  'use strict';

  var session = null;
  var readyCallbacks = [];

  // API pública para el resto de la app
  window.AtlantyAuth = {
    get user() { return session && session.user; },
    get role() { return session && session.role; },
    get permissions() { return (session && session.permissions) || {}; },
    can: function (module, level) {
      var p = (session && session.permissions || {})[module];
      return level === 'rw' ? p === 'rw' : !!p;
    },
    onReady: function (fn) { session ? fn(session) : readyCallbacks.push(fn); },
    logout: function () {
      return fetch('/api/logout', { method: 'POST', credentials: 'same-origin' })
        .finally(function () { location.reload(); });
    }
  };

  function el(tag, attrs, text) {
    var node = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { node.setAttribute(k, attrs[k]); });
    if (text) node.textContent = text;
    return node;
  }

  function start(data) {
    session = data;
    document.documentElement.setAttribute('data-role', data.role);
    var overlay = document.getElementById('atlanty-login');
    if (overlay) overlay.remove();
    addSessionBadge(data);
    readyCallbacks.splice(0).forEach(function (fn) { fn(data); });
    document.dispatchEvent(new CustomEvent('atlanty:auth', { detail: data }));
  }

  function addSessionBadge(data) {
    if (document.getElementById('atlanty-session-badge')) return;
    var box = el('div', { id: 'atlanty-session-badge' });
    box.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:9998;display:flex;gap:8px;align-items:center;' +
      'padding:6px 10px;border-radius:8px;font:13px system-ui,sans-serif;background:rgba(20,24,33,.92);color:#fff;';
    box.appendChild(el('span', {}, data.user + ' · ' + data.role));
    var btn = el('button', { type: 'button' }, 'Salir');
    btn.style.cssText = 'cursor:pointer;border:0;border-radius:6px;padding:4px 8px;background:#e5e7eb;color:#111;font:inherit;';
    btn.addEventListener('click', function () { window.AtlantyAuth.logout(); });
    box.appendChild(btn);
    document.body.appendChild(box);
  }

  function showLogin() {
    var overlay = el('div', { id: 'atlanty-login' });
    overlay.style.cssText = 'position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;' +
      'background:#0f172a;font-family:system-ui,sans-serif;';

    var card = el('div');
    card.style.cssText = 'width:min(360px,92vw);padding:28px;border-radius:14px;background:#fff;color:#111827;' +
      'box-shadow:0 20px 50px rgba(0,0,0,.4);';
    card.appendChild(el('h1', { style: 'margin:0 0 4px;font-size:22px;' }, 'Atlanty'));
    card.appendChild(el('p', { style: 'margin:0 0 18px;color:#6b7280;font-size:14px;' }, 'Inicia sesión para continuar'));

    var form = el('div');
    var inputCss = 'width:100%;box-sizing:border-box;margin:0 0 12px;padding:10px 12px;border:1px solid #d1d5db;' +
      'border-radius:8px;font-size:15px;';
    var user = el('input', { type: 'text', placeholder: 'Usuario o correo', autocomplete: 'username', style: inputCss });
    var pass = el('input', { type: 'password', placeholder: 'Contraseña', autocomplete: 'current-password', style: inputCss });
    var msg = el('p', { style: 'min-height:18px;margin:0 0 10px;color:#b91c1c;font-size:13px;' });
    var btn = el('button', { type: 'button', style: 'width:100%;padding:11px;border:0;border-radius:8px;cursor:pointer;' +
      'background:#2563eb;color:#fff;font-size:15px;font-weight:600;' }, 'Entrar');

    function submit() {
      msg.textContent = '';
      if (!user.value.trim() || !pass.value) { msg.textContent = 'Escribe tu usuario y contraseña.'; return; }
      btn.disabled = true; btn.textContent = 'Entrando...';
      fetch('/api/login', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: user.value, password: pass.value })
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (data) { return { ok: r.ok, data: data }; });
      }).then(function (res) {
        if (!res.ok) throw new Error(res.data.error || 'No se pudo iniciar sesión.');
        // Recarga para que toda la app arranque ya con la sesión activa.
        location.reload();
      }).catch(function (err) {
        msg.textContent = err.message;
        btn.disabled = false; btn.textContent = 'Entrar';
      });
    }

    btn.addEventListener('click', submit);
    [user, pass].forEach(function (i) {
      i.addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); });
    });

    form.appendChild(user); form.appendChild(pass); form.appendChild(msg); form.appendChild(btn);
    card.appendChild(form);
    overlay.appendChild(card);
    document.body.appendChild(overlay);
    user.focus();
  }

  function init() {
    fetch('/api/me', { credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) { data ? start(data) : showLogin(); })
      .catch(showLogin);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();