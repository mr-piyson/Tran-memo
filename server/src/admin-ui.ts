import { Elysia } from 'elysia';

/**
 * Self-contained browser console for the server API. No build step, no CDN:
 * it is served from the same origin as the auth/admin endpoints it calls.
 */
export const ADMIN_UI_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>Tran Memo sync admin</title>
<style>
  :root { color-scheme: light dark; font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 24px 16px 48px; background: #f5f6f8; color: #17202a; }
  @media (prefers-color-scheme: dark) { body { background: #11151c; color: #e7ecf3; } }
  .shell { width: min(760px, 100%); margin: 0 auto; display: grid; gap: 16px; }
  h1 { font-size: 1.35rem; margin: 0; }
  h2 { font-size: 1.05rem; margin: 0 0 8px; }
  h3 { font-size: .9rem; margin: 0 0 8px; }
  p { margin: 0; line-height: 1.45; }
  .muted { color: #687386; font-size: .875rem; }
  .card { background: #fff; border: 1px solid #dde2e9; border-radius: 12px; padding: 16px; box-shadow: 0 1px 2px rgba(0,0,0,.04); }
  @media (prefers-color-scheme: dark) { .card { background: #1a212b; border-color: #2c3542; } }
  label { display: grid; gap: 4px; font-size: .8rem; font-weight: 600; }
  input, select { width: 100%; min-height: 40px; padding: 8px 10px; border: 1px solid #c9d1db; border-radius: 8px; background: #fff; color: inherit; font: inherit; }
  @media (prefers-color-scheme: dark) { input, select { background: #11151c; border-color: #3a4656; } }
  button { min-height: 38px; padding: 8px 14px; border: 1px solid #2f6fed; border-radius: 8px; background: #2f6fed; color: #fff; font: inherit; font-weight: 600; cursor: pointer; }
  button.secondary { background: transparent; color: inherit; border-color: #9aa6b6; }
  button.danger { background: transparent; color: #c02c38; border-color: #e0a7ac; }
  button:disabled { opacity: .5; cursor: not-allowed; }
  form { display: grid; gap: 12px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; align-items: end; }
  .row { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; padding: 12px 0; border-bottom: 1px solid #e3e7ed; }
  @media (prefers-color-scheme: dark) { .row { border-color: #2c3542; } }
  .who { flex: 1 1 220px; min-width: 0; }
  .email { overflow-wrap: anywhere; font-weight: 600; }
  .badges { display: flex; gap: 6px; margin-top: 4px; }
  .badge { font-size: .7rem; padding: 2px 7px; border-radius: 999px; background: #e8edf5; }
  @media (prefers-color-scheme: dark) { .badge { background: #2b3543; } }
  .actions { display: flex; gap: 8px; flex-wrap: wrap; }
  .edit { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px; width: 100%; margin-top: 10px; }
  .check { display: flex; align-items: center; gap: 8px; }
  .check input { width: 18px; min-height: 18px; }
  .toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
  .toolbar .actions { gap: 8px; }
  .message { padding: 10px 12px; border-radius: 8px; background: #e8f0fe; color: #174ea6; font-size: .875rem; }
  .message.error { background: #fdecec; color: #a50e0e; }
  [hidden] { display: none !important; }
</style>
</head>
<body>
<main class="shell">
  <header>
    <h1>Tran Memo sync admin</h1>
    <p class="muted" id="subtitle">Create the first admin, then manage who can sync.</p>
  </header>

  <section class="card" id="bootstrap" hidden>
    <h2>Create first admin</h2>
    <p class="muted">This only works while the server has no admin. The first account becomes an admin and can create every later account.</p>
    <form id="bootstrap-form">
      <label>Email<input id="bootstrap-email" type="email" autocomplete="username" required></label>
      <label>Password<input id="bootstrap-password" type="password" autocomplete="new-password" minlength="8" required></label>
      <button type="submit">Create admin</button>
    </form>
  </section>

  <section class="card" id="signin" hidden>
    <h2>Admin sign in</h2>
    <form id="signin-form">
      <label>Email<input id="signin-email" type="email" autocomplete="username" required></label>
      <label>Password<input id="signin-password" type="password" autocomplete="current-password" required></label>
      <button type="submit">Sign in</button>
    </form>
  </section>

  <section id="accounts" hidden>
    <div class="toolbar">
      <div><h2>Accounts</h2><p class="muted" id="account-count"></p></div>
      <div class="actions"><button class="secondary" id="refresh">Refresh</button><button class="secondary" id="signout">Sign out</button></div>
    </div>

    <form class="card" id="create-form">
      <h3>New account</h3>
      <div class="grid">
        <label>Email<input id="new-email" type="email" required></label>
        <label>Password<input id="new-password" type="password" autocomplete="new-password" minlength="8" required></label>
        <label>Role<select id="new-role"><option value="user">User</option><option value="admin">Admin</option></select></label>
        <button type="submit">Create</button>
      </div>
    </form>

    <div class="card" id="account-list"></div>
  </section>

  <p class="message" id="message" role="status" hidden></p>
</main>

<script>
(function () {
  'use strict';
  var TOKEN_KEY = 'tran-memo-admin-token';
  var token = localStorage.getItem(TOKEN_KEY);
  var me = null;
  var byId = function (id) { return document.getElementById(id); };

  function message(text, isError) {
    var el = byId('message');
    el.textContent = text || '';
    el.className = isError ? 'message error' : 'message';
    el.hidden = !text;
  }

  function show(name) {
    ['bootstrap', 'signin', 'accounts'].forEach(function (id) {
      byId(id).hidden = id !== name;
    });
  }

  async function api(path, options) {
    options = options || {};
    var headers = { 'Content-Type': 'application/json' };
    if (token && options.auth !== false) headers.Authorization = 'Bearer ' + token;
    var response = await fetch(path, {
      method: options.method || 'GET',
      headers: headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body)
    });
    var data = await response.json().catch(function () { return {}; });
    if (!response.ok) {
      if (response.status === 401 && options.auth !== false) {
        token = null;
        localStorage.removeItem(TOKEN_KEY);
      }
      var friendly = {
        ADMIN_EXISTS: 'An admin already exists. Sign in instead.',
        EMAIL_TAKEN: 'That email is already in use.',
        INVALID_CREDENTIALS: 'Invalid email or password.',
        UNAUTHORIZED: 'Sign in again.',
        FORBIDDEN: 'Admin access required.',
        LAST_ADMIN_OR_SELF: 'You cannot disable or demote yourself or the last admin.'
      };
      var error = new Error(friendly[data.code] || data.message || data.error || ('Request failed (' + response.status + ')'));
      error.code = data.code;
      error.status = response.status;
      throw error;
    }
    return data;
  }

  function badge(text) {
    var span = document.createElement('span');
    span.className = 'badge';
    span.textContent = text;
    return span;
  }

  function button(label, className, onClick, disabled) {
    var el = document.createElement('button');
    el.type = 'button';
    el.className = className;
    el.textContent = label;
    el.disabled = !!disabled;
    el.addEventListener('click', onClick);
    return el;
  }

  function field(labelText, input) {
    var label = document.createElement('label');
    label.textContent = labelText;
    label.appendChild(input);
    return label;
  }

  function textInput(value, type, placeholder) {
    var input = document.createElement('input');
    input.type = type || 'text';
    input.value = value || '';
    if (placeholder) input.placeholder = placeholder;
    return input;
  }

  function roleSelect(value, disabled) {
    var select = document.createElement('select');
    ['user', 'admin'].forEach(function (role) {
      var option = document.createElement('option');
      option.value = role;
      option.textContent = role;
      select.appendChild(option);
    });
    select.value = value;
    select.disabled = !!disabled;
    return select;
  }

  function openEditor(row, account) {
    var editor = document.createElement('form');
    editor.className = 'edit';

    var email = textInput(account.email, 'email');
    var password = textInput('', 'password', 'New password (optional)');
    password.autocomplete = 'new-password';
    var role = roleSelect(account.role, account.id === me.id);
    var activeLabel = document.createElement('label');
    activeLabel.className = 'check';
    var active = document.createElement('input');
    active.type = 'checkbox';
    active.checked = account.active;
    active.disabled = account.id === me.id;
    activeLabel.appendChild(active);
    activeLabel.appendChild(document.createTextNode('Active'));

    var save = document.createElement('button');
    save.type = 'submit';
    save.textContent = 'Save';
    var original = Array.from(row.childNodes);
    var cancel = button('Cancel', 'secondary', function () { row.replaceChildren.apply(row, original); });

    editor.append(field('Email', email), field('Password', password), field('Role', role), activeLabel, save, cancel);

    editor.addEventListener('submit', async function (event) {
      event.preventDefault();
      save.disabled = true;
      try {
        await api('/admin/accounts/' + encodeURIComponent(account.id), {
          method: 'PATCH',
          body: {
            email: email.value.trim(),
            role: role.value,
            active: active.checked
          }
        });
        message('Saved ' + email.value.trim() + '.');
        await refreshAccounts();
      } catch (error) {
        message(error.message, true);
        save.disabled = false;
      }
    });

    row.replaceChildren(editor);
  }

  function renderAccount(account) {
    var row = document.createElement('div');
    row.className = 'row';
    var who = document.createElement('div');
    who.className = 'who';
    var email = document.createElement('div');
    email.className = 'email';
    email.textContent = account.email;
    var badges = document.createElement('div');
    badges.className = 'badges';
    badges.appendChild(badge(account.role));
    badges.appendChild(badge(account.active ? 'active' : 'disabled'));
    who.append(email, badges);

    var actions = document.createElement('div');
    actions.className = 'actions';
    actions.appendChild(button('Edit', 'secondary', function () { openEditor(row, account); }));
    actions.appendChild(button('Disable', 'danger', async function () {
      if (!window.confirm('Disable ' + account.email + '? Synced data is kept.')) return;
      try {
        await api('/admin/accounts/' + encodeURIComponent(account.id), { method: 'DELETE' });
        message('Disabled ' + account.email + '.');
        await refreshAccounts();
      } catch (error) { message(error.message, true); }
    }, !account.active || account.id === me.id));

    row.append(who, actions);
    return row;
  }

  async function refreshAccounts() {
    var result = await api('/admin/accounts?limit=200');
    byId('account-count').textContent = result.total + (result.total === 1 ? ' account' : ' accounts');
    var list = byId('account-list');
    list.replaceChildren();
    result.accounts.forEach(function (account) { list.appendChild(renderAccount(account)); });
    if (result.accounts.length === 0) list.textContent = 'No accounts found.';
  }

  async function enterConsole() {
    try {
      me = await api('/auth/me');
      if (me.role !== 'admin' || !me.active) {
        token = null;
        localStorage.removeItem(TOKEN_KEY);
        me = null;
        show('signin');
        message('That account is not an active admin.', true);
        return;
      }
      show('accounts');
      await refreshAccounts();
    } catch (error) {
      show('signin');
      message(error.message, true);
    }
  }

  async function start() {
    try {
      var status = await api('/auth/status', { auth: false });
      if (status.needsBootstrap) { show('bootstrap'); return; }
      if (!token) { show('signin'); return; }
      await enterConsole();
    } catch (error) { message(error.message, true); }
  }

  async function handle(form, work) {
    var submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    try { await work(); } catch (error) { message(error.message, true); }
    finally { submit.disabled = false; }
  }

  byId('bootstrap-form').addEventListener('submit', function (event) {
    event.preventDefault();
    handle(event.currentTarget, async function () {
      var result = await api('/auth/bootstrap', {
        auth: false,
        method: 'POST',
        body: {
          email: byId('bootstrap-email').value.trim(),
          password: byId('bootstrap-password').value
        }
      });
      token = result.token;
      localStorage.setItem(TOKEN_KEY, token);
      message('Admin created. You are signed in.');
      await start();
    });
  });

  byId('signin-form').addEventListener('submit', function (event) {
    event.preventDefault();
    handle(event.currentTarget, async function () {
      var result = await api('/auth/login', {
        auth: false,
        method: 'POST',
        body: {
          email: byId('signin-email').value.trim(),
          password: byId('signin-password').value
        }
      });
      token = result.token;
      localStorage.setItem(TOKEN_KEY, token);
      byId('signin-password').value = '';
      await enterConsole();
    });
  });

  byId('create-form').addEventListener('submit', function (event) {
    event.preventDefault();
    handle(event.currentTarget, async function () {
      await api('/admin/accounts', {
        method: 'POST',
        body: {
          email: byId('new-email').value.trim(),
          password: byId('new-password').value,
          role: byId('new-role').value
        }
      });
      byId('new-email').value = '';
      byId('new-password').value = '';
      message('Account created.');
      await refreshAccounts();
    });
  });

  byId('refresh').addEventListener('click', function () {
    refreshAccounts().catch(function (error) { message(error.message, true); });
  });

  byId('signout').addEventListener('click', function () {
    api('/auth/logout', { method: 'POST' }).catch(function () {});
    token = null;
    localStorage.removeItem(TOKEN_KEY);
    me = null;
    show('signin');
    message('Signed out.');
  });

  void start();
})();
</script>
</body>
</html>
`;

export const adminUiRoutes = new Elysia()
  .get('/', () =>
    new Response(null, {
      status: 302,
      headers: { location: '/admin' },
    }),
  )
  .get(
    '/admin',
    () =>
      new Response(ADMIN_UI_HTML, {
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'no-store',
        },
      }),
  );
