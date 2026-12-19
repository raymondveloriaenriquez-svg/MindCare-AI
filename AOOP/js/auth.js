const MindCareAuth = {
  usersKey: 'mindcare_local_users',
  sessionKey: 'mindcare_local_session',
  auditKey: 'mindcare_admin_audit',
  currentUser: null,
  mode: 'login',
  selectedRole: 'user',

  getUsers() {
    try {
      const users = JSON.parse(localStorage.getItem(this.usersKey) || '[]');
      return Array.isArray(users) ? users : [];
    } catch {
      throw new Error('Saved account information could not be read.');
    }
  },

  getAuditEvents() {
    try {
      const events = JSON.parse(localStorage.getItem(this.auditKey) || '[]');
      return Array.isArray(events) ? events : [];
    } catch {
      throw new Error('Admin audit history could not be read.');
    }
  },

  recordAuditEvent(user, type, details = {}) {
    const events = this.getAuditEvents();
    events.unshift({
      id: this.createId(),
      userId: user.id,
      email: user.email,
      type,
      ...details,
      timestamp: new Date().toISOString()
    });
    localStorage.setItem(this.auditKey, JSON.stringify(events));
  },

  normalizeUsers(users) {
    let changed = false;
    users.forEach(user => {
      if (user.role !== 'admin' && user.role !== 'user') {
        user.role = 'user';
        changed = true;
      }
    });
    if (changed) localStorage.setItem(this.usersKey, JSON.stringify(users));
    return users;
  },

  async hashPassword(password, salt) {
    if (!window.crypto || !window.crypto.subtle) {
      throw new Error('Secure password hashing is unavailable in this browser. Open the site in a modern browser over localhost.');
    }
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(password),
      'PBKDF2',
      false,
      ['deriveBits']
    );
    const bits = await crypto.subtle.deriveBits({
      name: 'PBKDF2',
      salt,
      iterations: 210000,
      hash: 'SHA-256'
    }, key, 256);
    return Array.from(new Uint8Array(bits), byte => byte.toString(16).padStart(2, '0')).join('');
  },

  createSalt() {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  },

  saltBytes(salt) {
    return new Uint8Array(salt.match(/.{2}/g).map(value => parseInt(value, 16)));
  },

  createId() {
    return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
  },

  async register(email, password) {
    const users = this.getUsers();
    if (users.some(user => user.email === email)) {
      throw new Error('An account with this email already exists. Sign in instead.');
    }

    const role = this.mode === 'admin-register' ? 'admin' : 'user';
    if (role === 'admin' && users.some(existingUser => existingUser.role === 'admin')) {
      throw new Error('An admin account already exists. Sign in with its email.');
    }

    const salt = this.createSalt();
    const now = new Date().toISOString();
    const user = {
      id: this.createId(),
      email,
      salt,
      passwordHash: await this.hashPassword(password, this.saltBytes(salt)),
      role,
      createdAt: now,
      lastLoginAt: now
    };

    if (window.indexedDB) await MindCareDB.delete('mindcare-state');
    users.push(user);
    localStorage.setItem(this.usersKey, JSON.stringify(users));
    localStorage.setItem(this.sessionKey, user.id);
    this.currentUser = user;
    this.recordAuditEvent(user, 'account_created');
    this.clearLegacyBrowserData();
    await openAuthenticatedApp();
  },

  clearLegacyBrowserData() {
    ['mc_moods', 'mc_journals', 'mc_selfcare', 'mc_chat', 'mc_chat_conversations', 'mindcare_legacy_owner', 'mindcare_legacy_claimed']
      .forEach(key => localStorage.removeItem(key));
  },

  async login(email, password) {
    const users = this.normalizeUsers(this.getUsers());
    const user = users.find(item => item.email === email);
    if (!user) throw new Error('Email or password is incorrect.');

    const enteredHash = await this.hashPassword(password, this.saltBytes(user.salt));
    if (enteredHash !== user.passwordHash) {
      throw new Error('Email or password is incorrect.');
    }
    if (user.role !== this.selectedRole) {
      throw new Error('Email or password is incorrect for the selected account type.');
    }

    user.lastLoginAt = new Date().toISOString();
    localStorage.setItem(this.usersKey, JSON.stringify(users));
    this.currentUser = user;
    this.recordAuditEvent(user, 'sign_in');
    localStorage.setItem(this.sessionKey, user.id);
    await openAuthenticatedApp();
  },

  async initialize() {
    const users = this.normalizeUsers(this.getUsers());
    const sessionId = localStorage.getItem(this.sessionKey);
    const user = sessionId ? users.find(item => item.id === sessionId) : null;
    if (!user) {
      this.render();
      return;
    }

    this.currentUser = user;
    await openAuthenticatedApp();
  },

  logout() {
    if (this.currentUser) this.recordAuditEvent(this.currentUser, 'sign_out');
    localStorage.removeItem(this.sessionKey);
    this.currentUser = null;
    this.mode = 'login';
    this.selectedRole = 'user';
    document.getElementById('app-container').hidden = true;
    this.render();
  },

  render(message) {
    const screen = document.getElementById('auth-screen');
    const adminExists = this.getUsers().some(user => user.role === 'admin');
    if (this.mode === 'admin-register' && adminExists) this.mode = 'login';
    const adminSetup = this.mode === 'admin-register';
    const registering = this.mode === 'register' || adminSetup;
    const showRoleSelector = this.mode === 'login';
    screen.hidden = false;
    screen.innerHTML = `
      <div class="auth-card">
        <div class="auth-brand"><span>🌿</span><span>MindCare</span></div>
        <h1>${adminSetup ? 'Set up the admin account' : registering ? 'Create your account' : 'Welcome back'}</h1>
        <p class="auth-intro">${adminSetup ? 'Create the administrator account for this MindCare installation.' : registering ? 'Create a regular user account with a fresh, empty wellness history.' : 'Sign in with your email and password. Your account determines which features are available.'}</p>
        <p class="auth-notice">This local demo is not secure server authentication. Admins can view system activity logs, but not mood, journal, or chat contents in the admin panel.</p>
        ${showRoleSelector ? `
          <p class="auth-role-label">Sign in as</p>
          <div class="auth-account-tabs" role="group" aria-label="Choose account type">
            <button type="button" class="auth-account-tab ${this.selectedRole === 'user' ? 'selected' : ''}" data-role="user" aria-pressed="${this.selectedRole === 'user'}">User</button>
            <button type="button" class="auth-account-tab ${this.selectedRole === 'admin' ? 'selected' : ''}" data-role="admin" aria-pressed="${this.selectedRole === 'admin'}">Admin</button>
          </div>
        ` : ''}
        <div id="auth-message" class="auth-message" role="alert" ${message ? '' : 'hidden'}>${message ? escapeHtml(message) : ''}</div>
        <form id="auth-form">
          <label for="auth-email">Email</label>
          <input id="auth-email" type="email" autocomplete="email" required maxlength="254" />
          <label for="auth-password">Password</label>
          <input id="auth-password" type="password" autocomplete="${registering ? 'new-password' : 'current-password'}" required minlength="8" />
          <div id="confirm-password-field" ${registering ? '' : 'hidden'}>
            <label for="auth-confirm-password">Confirm password</label>
            <input id="auth-confirm-password" type="password" autocomplete="new-password" ${registering ? 'required' : ''} />
          </div>
          <button type="submit" class="btn-primary auth-submit" id="auth-submit">${registering ? 'Create account' : 'Sign in'}</button>
        </form>
        <p class="auth-switch-prompt">${registering ? adminSetup ? 'Already set up?' : 'Already have an account?' : this.selectedRole === 'admin' ? 'Administrator access is limited.' : 'New to MindCare?'}</p>
        ${registering || this.selectedRole === 'user' ? `<button type="button" class="auth-switch" id="auth-switch">${registering ? 'Sign in' : 'Create an account'}</button>` : ''}
        ${!adminExists && !registering && this.selectedRole === 'admin' ? '<button type="button" class="auth-switch" id="admin-setup">Set up admin account</button>' : ''}
      </div>
    `;

    const switchButton = screen.querySelector('#auth-switch');
    if (switchButton) {
      switchButton.addEventListener('click', () => {
        this.mode = registering ? 'login' : 'register';
        this.selectedRole = 'user';
        this.render();
      });
    }
    const adminSetupButton = screen.querySelector('#admin-setup');
    if (adminSetupButton) {
      adminSetupButton.addEventListener('click', () => {
        this.mode = 'admin-register';
        this.selectedRole = 'admin';
        this.render();
      });
    }
    screen.querySelectorAll('.auth-account-tab').forEach(button => {
      button.addEventListener('click', () => {
        this.selectedRole = button.dataset.role;
        this.render();
      });
    });
    screen.querySelector('#auth-form').addEventListener('submit', event => this.handleSubmit(event));
  },

  async handleSubmit(event) {
    event.preventDefault();
    const email = document.getElementById('auth-email').value.trim().toLowerCase();
    const password = document.getElementById('auth-password').value;
    const confirmPassword = document.getElementById('auth-confirm-password').value;
    const submit = document.getElementById('auth-submit');
    const message = document.getElementById('auth-message');
    const registering = this.mode === 'register' || this.mode === 'admin-register';

    if (registering && password.length < 8) {
      message.textContent = 'Use a password with at least 8 characters.';
      message.hidden = false;
      return;
    }
    if (registering && password !== confirmPassword) {
      message.textContent = 'The passwords do not match.';
      message.hidden = false;
      return;
    }

    submit.disabled = true;
    submit.textContent = registering ? 'Creating account…' : 'Signing in…';
    message.hidden = true;
    try {
      if (registering) await this.register(email, password);
      else await this.login(email, password);
    } catch (error) {
      message.textContent = error.message || 'Unable to continue. Please try again.';
      message.hidden = false;
      submit.disabled = false;
      submit.textContent = registering ? 'Create account' : 'Sign in';
    }
  }
};
