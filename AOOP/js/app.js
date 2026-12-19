function readLegacy(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) || fallback;
  } catch {
    return fallback;
  }
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

const chatWelcomeMessage = 'Hi there 🌿 I am MindCare’s automated support companion. You can chat in English or Tagalog. Maaari kang magbahagi ng nasa isip mo o sumubok ng grounding exercise. Please avoid sharing identifying information.';

function createChatConversation(messages) {
  const now = new Date().toISOString();
  return {
    id: `chat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    title: 'New conversation',
    messages: messages || [{ sender: 'ai', text: chatWelcomeMessage }],
    createdAt: now,
    updatedAt: now
  };
}

function defaultSelfCareActivities() {
  return [
    { id: 1, title: 'Drink a full glass of water', done: false },
    { id: 2, title: '5-minute deep breathing break', done: false },
    { id: 3, title: 'Step outside for fresh air', done: false },
    { id: 4, title: 'Write down 3 things you appreciate', done: false },
    { id: 5, title: 'Stretch shoulders and neck for 2 minutes', done: false }
  ];
}

// Shared Application State
const MindCareState = {
  moods: [],
  journals: [],
  selfCare: defaultSelfCareActivities(),
  chatHistory: [
    { sender: 'ai', text: chatWelcomeMessage }
  ],
  chatConversations: [],
  activeChatId: '',
  ready: false,

  storageKey() {
    if (!MindCareAuth.currentUser) throw new Error('Sign in before accessing wellness data.');
    return `mindcare-state:${MindCareAuth.currentUser.id}`;
  },

  storagePrefix() {
    if (!MindCareAuth.currentUser) throw new Error('Sign in before accessing wellness data.');
    return `mc_${MindCareAuth.currentUser.id}_`;
  },

  save() {
    const storageKey = this.storageKey();
    const prefix = this.storagePrefix();
    this.syncActiveConversation();
    localStorage.setItem(`${prefix}moods`, JSON.stringify(this.moods));
    localStorage.setItem(`${prefix}journals`, JSON.stringify(this.journals));
    localStorage.setItem(`${prefix}selfcare`, JSON.stringify(this.selfCare));
    localStorage.setItem(`${prefix}chat`, JSON.stringify(this.chatHistory));
    localStorage.setItem(`${prefix}chat_conversations`, JSON.stringify(this.chatConversations));
    MindCareDB.set(storageKey, this.snapshot()).catch(() => {});
  },

  syncActiveConversation() {
    const active = this.chatConversations.find(conversation => conversation.id === this.activeChatId);
    if (!active) return;
    active.messages = this.chatHistory;
    active.updatedAt = new Date().toISOString();
    const firstUserMessage = this.chatHistory.find(message => message.sender === 'user');
    if (firstUserMessage) {
      active.title = firstUserMessage.text.length > 42
        ? `${firstUserMessage.text.slice(0, 39)}...`
        : firstUserMessage.text;
    } else {
      active.title = 'New conversation';
    }
  },

  snapshot() {
    return {
      moods: this.moods,
      journals: this.journals,
      selfCare: this.selfCare,
      chatHistory: this.chatHistory,
      chatConversations: this.chatConversations,
      activeChatId: this.activeChatId,
      updatedAt: new Date().toISOString()
    };
  },

  async load() {
    let data = null;
    const storageKey = this.storageKey();
    const prefix = this.storagePrefix();
    this.moods = [];
    this.journals = [];
    this.selfCare = defaultSelfCareActivities();
    this.chatHistory = [{ sender: 'ai', text: chatWelcomeMessage }];
    this.chatConversations = [];
    this.activeChatId = '';
    try {
      data = await MindCareDB.get(storageKey);
    } catch {
      data = null;
    }

    if (data) {
      this.moods = Array.isArray(data.moods) ? data.moods : [];
      this.journals = Array.isArray(data.journals) ? data.journals : [];
      this.selfCare = Array.isArray(data.selfCare) ? data.selfCare : this.selfCare;
      this.chatHistory = Array.isArray(data.chatHistory) && data.chatHistory.length
        ? data.chatHistory
        : this.chatHistory;
      this.chatConversations = Array.isArray(data.chatConversations)
        ? data.chatConversations.filter(conversation =>
          conversation && typeof conversation.id === 'string' && Array.isArray(conversation.messages))
        : [];
      this.activeChatId = typeof data.activeChatId === 'string' ? data.activeChatId : '';
    } else {
      this.moods = readLegacy(`${prefix}moods`, []);
      this.journals = readLegacy(`${prefix}journals`, []);
      this.selfCare = readLegacy(`${prefix}selfcare`, this.selfCare);
      this.chatHistory = readLegacy(`${prefix}chat`, this.chatHistory);
      this.chatConversations = readLegacy(`${prefix}chat_conversations`, []);
      this.activeChatId = '';
    }
    if (!this.chatConversations.length) {
      const conversation = createChatConversation(this.chatHistory);
      this.chatConversations = [conversation];
      this.activeChatId = conversation.id;
    }
    if (!this.chatConversations.some(conversation => conversation.id === this.activeChatId)) {
      this.activeChatId = this.chatConversations[0].id;
    }
    this.chatConversations = this.chatConversations.filter(conversation =>
      conversation.id === this.activeChatId ||
      conversation.messages.some(message => message.sender === 'user'));

    const oldWelcome = 'Hi there 🌿 I am MindCare AI. How are you feeling today? Everything you share here is private.';
    this.chatConversations.forEach(conversation => {
      conversation.messages = conversation.messages.map(message =>
        message.text === oldWelcome ? { ...message, text: chatWelcomeMessage } : message);
    });
    const activeConversation = this.chatConversations.find(conversation => conversation.id === this.activeChatId);
    this.chatHistory = activeConversation.messages;
    this.save();
    this.ready = true;
  },

  async reset() {
    if (!confirm('Clear all moods, journal entries, activities, and chat history?')) return;
    this.moods = [];
    this.journals = [];
    this.selfCare = defaultSelfCareActivities();
    const conversation = createChatConversation();
    this.chatConversations = [conversation];
    this.activeChatId = conversation.id;
    this.chatHistory = conversation.messages;
    this.save();
    navigateTo('dashboard');
  },

  exportData() {
    const blob = new Blob([JSON.stringify(this.snapshot(), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `mindcare-backup-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }
};

const pageHeaders = {
  dashboard: ['Dashboard', 'Welcome to your mental wellness space.'],
  chat: ['AI Support Chat', 'A safe, supportive space to talk through what is on your mind.'],
  mood: ['Mood Tracker', 'Check in with your emotions and track your patterns.'],
  awareness: ['Mental Health Awareness', 'Helpful guides, grounding techniques, and support resources.'],
  selfcare: ['Self-Care Activities', 'Small daily habits to nurture your mind and body.'],
  journal: ['My Journal', 'Write freely and reflect on your thoughts.'],
  admin: ['Admin Platform', 'Recent system activity logs.']
};

let requestedView = 'dashboard';
let adminHistoryPeriod = 'day';

function restartPageAnimation(element) {
  element.classList.remove('page-enter');
  void element.offsetWidth;
  element.classList.add('page-enter');
}

function navigateTo(view) {
  if (!pageHeaders[view]) return;
  if (view === 'admin' && (!MindCareAuth.currentUser || MindCareAuth.currentUser.role !== 'admin')) {
    view = 'dashboard';
  }
  if (MindCareAuth.currentUser && view !== 'admin') {
    MindCareAuth.recordAuditEvent(MindCareAuth.currentUser, 'view_opened', { view });
  }
  requestedView = view;
  if (!MindCareState.ready) return;

  document.getElementById('app-container').classList.toggle('admin-mode', view === 'admin');
  document.querySelectorAll('.nav-item').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.view === view);
  });
  document.getElementById('admin-button').textContent = view === 'admin' ? 'Back to app' : 'Admin panel';

  const [title, subtitle] = pageHeaders[view];
  document.getElementById('page-title').textContent = title;
  document.getElementById('page-subtitle').textContent = subtitle;

  const container = document.getElementById('view-container');
  if (view === 'dashboard') renderDashboard(container);
  if (view === 'chat') renderChatView(container);
  if (view === 'mood') renderMoodView(container);
  if (view === 'awareness') renderAwarenessView(container);
  if (view === 'selfcare') renderSelfCareView(container);
  if (view === 'journal') renderJournalView(container);
  if (view === 'admin') renderAdminView(container);
  restartPageAnimation(document.querySelector('.top-header'));
  restartPageAnimation(container);
}

function formatAdminDate(value) {
  if (!value) return 'Not recorded';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Unknown' : date.toLocaleString();
}

function getAdminPeriodStart(period, now = new Date()) {
  const periodDays = { day: 1, week: 7, month: 30, year: 365 };
  return new Date(now.getTime() - periodDays[period] * 24 * 60 * 60 * 1000);
}

function renderAdminView(container) {
  if (!MindCareAuth.currentUser || MindCareAuth.currentUser.role !== 'admin') {
    container.innerHTML = '<div class="card">Admin access is not available for this account.</div>';
    return;
  }

  const now = new Date();
  const periodStart = getAdminPeriodStart(adminHistoryPeriod, now);
  const events = MindCareAuth.getAuditEvents()
    .filter(event => {
      const timestamp = new Date(event.timestamp);
      return !Number.isNaN(timestamp.getTime()) && timestamp >= periodStart && timestamp <= now;
    })
    .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
  const eventLabels = {
    account_created: 'Account created',
    sign_in: 'Signed in',
    sign_out: 'Signed out',
    admin_access: 'Opened admin platform'
  };
  const viewLabels = {
    dashboard: 'Dashboard',
    chat: 'AI Support Chat',
    mood: 'Mood Tracker',
    awareness: 'Awareness',
    selfcare: 'Self-Care',
    journal: 'Journal'
  };

  container.innerHTML = `
    <div class="card admin-table-card">
      <div class="admin-history-heading">
        <h2>System activity log <span class="admin-subheading">(${events.length})</span></h2>
        <label for="admin-history-period">Show
          <select id="admin-history-period" class="admin-period-select">
            <option value="day" ${adminHistoryPeriod === 'day' ? 'selected' : ''}>Past 24 hours</option>
            <option value="week" ${adminHistoryPeriod === 'week' ? 'selected' : ''}>Past 7 days</option>
            <option value="month" ${adminHistoryPeriod === 'month' ? 'selected' : ''}>Past 30 days</option>
            <option value="year" ${adminHistoryPeriod === 'year' ? 'selected' : ''}>Past 12 months</option>
          </select>
        </label>
      </div>
      <div class="admin-table-wrap">
        <table class="admin-table">
          <thead><tr><th>Account email</th><th>Activity</th><th>Time</th></tr></thead>
          <tbody>
            ${events.length ? events.map(event => `
              <tr>
                <td>${escapeHtml(event.email || 'Unknown account')}</td>
                <td>${escapeHtml(event.type === 'view_opened'
                  ? `Opened ${viewLabels[event.view] || 'a page'}`
                  : eventLabels[event.type] || event.type || 'Unknown event')}</td>
                <td>${formatAdminDate(event.timestamp)}</td>
              </tr>
            `).join('') : '<tr><td colspan="3">No activity recorded in this period.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>
  `;

  container.querySelector('#admin-history-period').addEventListener('change', event => {
    adminHistoryPeriod = event.target.value;
    renderAdminView(container);
  });
}

async function openAuthenticatedApp() {
  MindCareState.ready = false;
  try {
    await MindCareState.load();
  } catch (error) {
    MindCareAuth.render(`Unable to load your data: ${error.message}`);
    return;
  }
  document.getElementById('account-label').textContent = MindCareAuth.currentUser.email;
  document.getElementById('admin-button').hidden = MindCareAuth.currentUser.role !== 'admin';
  document.getElementById('auth-screen').hidden = true;
  document.getElementById('app-container').hidden = false;
  navigateTo(requestedView);
}

function renderDashboard(container) {
  const completedSelfCareCount = MindCareState.selfCare.filter(item => item.done).length;
  container.innerHTML = `
    <div class="hero-banner">
      <h2>Your mental health matters. 💚</h2>
      <p>Take a moment for yourself. Your feelings are valid.</p>
      <button class="btn-primary" onclick="navigateTo('mood')">Check Your Mood</button>
    </div>

    <h3 class="section-heading">Your Wellness Overview</h3>
    <div class="stats-grid">
      <div class="card stat-card">
        <div class="stat-icon">😊</div>
        <div class="stat-number">${MindCareState.moods.length}</div>
        <div class="stat-label">Mood Entries</div>
      </div>
      <div class="card stat-card">
        <div class="stat-icon">📝</div>
        <div class="stat-number">${MindCareState.journals.length}</div>
        <div class="stat-label">Journal Entries</div>
      </div>
      <div class="card stat-card">
        <div class="stat-icon">🌿</div>
        <div class="stat-number">${completedSelfCareCount}/${MindCareState.selfCare.length}</div>
        <div class="stat-label">Self-Care Complete</div>
      </div>
    </div>

    <div class="card">
      <h3 style="color: var(--primary-dark); margin-bottom: 8px;">💚 Daily Reminder</h3>
      <p style="color: var(--text-muted);">You don't have to be perfect. Small steps toward taking care of yourself are already progress.</p>
      <div class="dashboard-actions">
        <button class="btn-secondary" onclick="MindCareState.exportData()">Export Data</button>
        <button class="btn-danger" onclick="MindCareState.reset()">Clear App Data</button>
      </div>
    </div>
  `;
}

document.addEventListener('DOMContentLoaded', async () => {
  document.querySelectorAll('.nav-item').forEach(btn => {
    btn.addEventListener('click', () => navigateTo(btn.dataset.view));
  });
  document.getElementById('logout-button').addEventListener('click', () => {
    MindCareState.ready = false;
    requestedView = 'dashboard';
    MindCareAuth.logout();
  });
  document.getElementById('admin-button').addEventListener('click', () => {
    if (!MindCareAuth.currentUser || MindCareAuth.currentUser.role !== 'admin') return;
    if (requestedView === 'admin') {
      navigateTo('dashboard');
    } else {
      MindCareAuth.recordAuditEvent(MindCareAuth.currentUser, 'admin_access');
      navigateTo('admin');
    }
  });
  await MindCareAuth.initialize();
});