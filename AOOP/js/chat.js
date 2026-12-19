const conversationRequestVersions = new Map();
const isLocalDevelopmentOrigin = ['localhost', '127.0.0.1'].includes(window.location.hostname);
const localAiApi = isLocalDevelopmentOrigin && window.location.port !== '3000'
  ? 'http://127.0.0.1:3000/api'
  : '/api';

function getCrisisSupportReply(input) {
  const text = input.toLowerCase().replace(/[’']/g, '').replace(/[^\w\s-]/g, ' ').replace(/\s+/g, ' ').trim();
  const isTagalog = /\b(ako|ko|ikaw|ka|po|opo|hindi|huwag|wag|sige|oo|salamat|kumusta|kamusta|gusto|lungkot|pagod|takot|nahihirapan|mabuhay|sarili)\b/.test(text);
  if (!/\b(suicid\w*|self harm|self-harm|selfharm|kill myself|want to die|dont want to live|not want to live|end my life|hurt myself|cant go on|life isnt worth living|magpakamatay|pagpapakamatay|gusto ko mamatay|gusto ko nang mamatay|ayoko na mabuhay|ayoko nang mabuhay|sasaktan ko sarili ko|saktan ang sarili ko|tapusin ang buhay ko|pagod na akong mabuhay|hindi ko na kaya)\b/.test(text)) {
    return null;
  }
  return isTagalog
    ? 'Pasensya na at pinagdaraanan mo ito. Kung may posibilidad na saktan mo ang sarili mo o nasa agarang panganib ka, tumawag agad sa lokal na emergency number o pumunta sa pinakamalapit na emergency room. Tawagan ang taong pinagkakatiwalaan mo at hilinging samahan ka. Sa Pilipinas, maaari mong tawagan ang 1553 o 896-9191; sa US o Canada, tumawag o mag-text sa 988. Hindi ako serbisyong pang-emergency.'
    : 'I am really sorry you are going through this. If you might hurt yourself or are in immediate danger, call your local emergency number or go to the nearest emergency department now. Please contact someone you trust and ask them to stay with you. In the US or Canada, call or text 988. In the Philippines, call 1553 or 896-9191. I am not emergency care.';
}

async function requestChatReply(messages) {
  const response = await fetch(`${localAiApi}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messages: messages.slice(-20).map(message => ({
        role: message.sender === 'ai' ? 'assistant' : 'user',
        text: message.text
      }))
    })
  });
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new Error('MindCare API returned an unexpected response. Keep the local server running. / Hindi inaasahan ang sagot ng MindCare API. Panatilihing bukas ang local server.');
  }
  const result = await response.json();
  if (!response.ok) {
    const error = new Error(result.error || 'The AI service could not respond.');
    error.status = response.status;
    throw error;
  }
  if (typeof result.reply !== 'string' || !result.reply.trim()) {
    throw new Error('The AI service returned an empty reply.');
  }
  return result.reply.trim();
}

async function checkChatConfiguration() {
  const panel = document.getElementById('chat-setup');
  if (!panel) return;
  try {
    const response = await fetch(`${localAiApi}/status`);
    if (!response.ok) throw new Error(`Local AI status returned HTTP ${response.status}.`);
    const status = await response.json();
    panel.hidden = status.ready;
    const message = panel.querySelector('.chat-setup-message');
    if (message) message.textContent = status.message || 'Local AI is ready.';
  } catch (error) {
    panel.hidden = false;
    const message = panel.querySelector('.chat-setup-message');
    if (message) {
      message.textContent = error instanceof Error
        ? error.message
        : 'Could not check the local AI. / Hindi masuri ang lokal na AI.';
    }
  }
}

function renderChatView(container) {
  const savedConversations = MindCareState.chatConversations
    .filter(conversation => conversation.messages.some(message => message.sender === 'user'))
    .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));

  container.innerHTML = `
    <div class="chat-layout">
      <aside class="chat-history-panel" aria-label="Conversation history">
        <div class="history-heading">
          <h2>History</h2>
          <button type="button" class="btn-primary new-chat-button" id="new-chat">New chat</button>
        </div>
        <div class="conversation-list">
          ${savedConversations.length
            ? savedConversations.map(conversation => `
              <div class="conversation-item ${conversation.id === MindCareState.activeChatId ? 'active' : ''}">
                <button type="button" class="conversation-open" data-open-chat="${escapeHtml(conversation.id)}">
                  <span class="conversation-title">${escapeHtml(conversation.title || 'Conversation')}</span>
                  <small>${new Date(conversation.updatedAt).toLocaleDateString()}</small>
                </button>
                <button type="button" class="conversation-delete text-action delete-action" data-delete-chat="${escapeHtml(conversation.id)}" aria-label="Delete ${escapeHtml(conversation.title || 'conversation')}">×</button>
              </div>
            `).join('')
            : '<p class="history-empty">Your saved conversations will appear here.</p>'}
        </div>
      </aside>
      <div class="card chat-panel">
        <div class="chat-toolbar">
          <div>
            <span class="chat-status"><span class="status-dot"></span> Local AI companion</span>
            <p class="chat-disclaimer">AI support, not a therapist or emergency service.</p>
          </div>
          <div class="chat-toolbar-actions">
            <button type="button" class="text-action delete-action" id="clear-chat">Clear chat</button>
          </div>
        </div>
        <div class="chat-prompts">
          <button type="button" class="prompt-btn" onclick="sendChatPrompt('I feel stressed and overwhelmed')">I feel stressed</button>
          <button type="button" class="prompt-btn" onclick="sendChatPrompt('I feel sad and want to talk')">I feel low</button>
          <button type="button" class="prompt-btn" onclick="sendChatPrompt('Guide me through a grounding exercise')">Help me ground</button>
        </div>
        <div class="chat-setup" id="chat-setup" role="status" hidden>
          <strong>Local AI setup / Lokal na AI</strong>
          <p class="chat-setup-message"></p>
          <button type="button" class="text-action" id="check-local-ai">Check again / Subukan muli</button>
        </div>
        <div class="chat-box" id="chat-box" role="log" aria-live="polite" aria-label="Conversation">
          ${MindCareState.chatHistory.map(m => `<div class="msg ${m.sender}"><span class="sr-only">${m.sender === 'ai' ? 'MindCare: ' : 'You: '}</span>${escapeHtml(m.text)}</div>`).join('')}
        </div>
        <form class="input-row" id="chat-form">
          <label class="sr-only" for="chat-input">Your message</label>
          <input type="text" id="chat-input" placeholder="Type in English or Tagalog..." required maxlength="500" autocomplete="off" />
          <button type="submit" class="btn-primary" id="chat-send">Send</button>
        </form>
        <p class="chat-hint">Replies are generated on this computer. Avoid sharing identifying or highly sensitive information. / Dito sa computer na ito ginagawa ang mga sagot. Iwasang magbahagi ng impormasyong makakakilala sa iyo.</p>
      </div>
    </div>
  `;

  const chatBox = document.getElementById('chat-box');
  chatBox.scrollTop = chatBox.scrollHeight;
  checkChatConfiguration();
  document.getElementById('check-local-ai').addEventListener('click', checkChatConfiguration);

  document.getElementById('chat-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const input = document.getElementById('chat-input');
    submitChatMessage(input.value);
  });
  document.getElementById('new-chat').addEventListener('click', startNewChat);
  document.getElementById('clear-chat').addEventListener('click', clearChat);
  container.querySelectorAll('[data-open-chat]').forEach(button => {
    button.addEventListener('click', () => openChatConversation(button.dataset.openChat));
  });
  container.querySelectorAll('[data-delete-chat]').forEach(button => {
    button.addEventListener('click', () => deleteChatConversation(button.dataset.deleteChat));
  });
}

async function submitChatMessage(text) {
  const message = text.trim();
  if (!message) return;

  const conversationId = MindCareState.activeChatId;
  const userId = MindCareAuth.currentUser.id;
  const conversation = MindCareState.chatConversations.find(item => item.id === conversationId);
  if (!conversation) return;
  const requestVersion = conversationRequestVersions.get(conversationId) || 0;
  const container = document.getElementById('view-container');
  if (!container) return;

  const crisisReply = getCrisisSupportReply(message);
  MindCareState.chatHistory.push({ sender: 'user', text: message });
  MindCareState.save();
  renderChatView(container);
  const chatBox = document.getElementById('chat-box');
  const input = document.getElementById('chat-input');
  const sendButton = document.getElementById('chat-send');
  if (!chatBox || !input || !sendButton) return;
  input.disabled = true;
  sendButton.disabled = true;
  container.querySelectorAll('.prompt-btn').forEach(button => {
    button.disabled = true;
  });
  chatBox.insertAdjacentHTML('beforeend', '<div class="msg ai typing" id="chat-typing" role="status">Thinking…</div>');
  chatBox.scrollTop = chatBox.scrollHeight;

  try {
    if (!MindCareAuth.currentUser || MindCareAuth.currentUser.id !== userId) return;
    const conversationBeforeRequest = MindCareState.chatConversations.find(item => item.id === conversationId);
    if (!conversationBeforeRequest || (conversationRequestVersions.get(conversationId) || 0) !== requestVersion) return;
    const reply = crisisReply || await requestChatReply(conversationBeforeRequest.messages);
    if (!MindCareAuth.currentUser || MindCareAuth.currentUser.id !== userId ||
        (conversationRequestVersions.get(conversationId) || 0) !== requestVersion) return;
    const activeConversation = MindCareState.chatConversations.find(item => item.id === conversationId);
    if (!activeConversation) return;
    activeConversation.messages.push({ sender: 'ai', text: reply });
    activeConversation.updatedAt = new Date().toISOString();
    if (MindCareState.activeChatId === conversationId) {
      MindCareState.chatHistory = activeConversation.messages;
    }
    MindCareState.save();
    if (MindCareState.activeChatId !== conversationId) return;
    const typing = document.getElementById('chat-typing');
    if (typing) typing.remove();
    chatBox.insertAdjacentHTML('beforeend', `<div class="msg ai">${escapeHtml(reply)}</div>`);
    chatBox.scrollTop = chatBox.scrollHeight;
  } catch (error) {
    if (!MindCareAuth.currentUser || MindCareAuth.currentUser.id !== userId) return;
    if (MindCareState.activeChatId !== conversationId ||
        (conversationRequestVersions.get(conversationId) || 0) !== requestVersion) return;
    const typing = document.getElementById('chat-typing');
    if (typing) typing.remove();
    const errorMessage = error instanceof Error ? error.message : 'Unknown service error.';
    if (error && (error.status === 401 || error.status === 403 || /HTTP (401|403)/.test(errorMessage))) {
      const setup = document.getElementById('chat-setup');
      const setupError = document.getElementById('chat-setup-error');
      if (setup) setup.hidden = false;
      if (setupError) {
        setupError.textContent = errorMessage;
        setupError.hidden = false;
      }
    }
    chatBox.insertAdjacentHTML(
      'beforeend',
      `<div class="msg ai chat-error" role="alert">${escapeHtml(`AI reply unavailable. / Hindi makasagot ang AI. ${errorMessage}`)}</div>`
    );
    chatBox.scrollTop = chatBox.scrollHeight;
  } finally {
    if (MindCareState.activeChatId === conversationId) {
      const currentInput = document.getElementById('chat-input');
      const currentSendButton = document.getElementById('chat-send');
      if (currentInput && currentSendButton) {
        currentInput.disabled = false;
        currentSendButton.disabled = false;
        container.querySelectorAll('.prompt-btn').forEach(button => {
          button.disabled = false;
        });
        currentInput.focus();
      }
    }
  }
}

function sendChatPrompt(text) {
  submitChatMessage(text);
}

function startNewChat() {
  const active = MindCareState.chatConversations.find(item => item.id === MindCareState.activeChatId);
  if (active && !active.messages.some(message => message.sender === 'user')) {
    document.getElementById('chat-input').focus();
    return;
  }
  MindCareState.save();
  const conversation = createChatConversation();
  MindCareState.chatConversations.push(conversation);
  MindCareState.activeChatId = conversation.id;
  MindCareState.chatHistory = conversation.messages;
  MindCareState.save();
  renderChatView(document.getElementById('view-container'));
  document.getElementById('chat-input').focus();
}

function openChatConversation(id) {
  const conversation = MindCareState.chatConversations.find(item => item.id === id);
  if (!conversation || conversation.id === MindCareState.activeChatId) return;
  MindCareState.save();
  MindCareState.activeChatId = conversation.id;
  MindCareState.chatHistory = conversation.messages;
  MindCareState.save();
  renderChatView(document.getElementById('view-container'));
}

function deleteChatConversation(id) {
  const conversation = MindCareState.chatConversations.find(item => item.id === id);
  if (!conversation || !confirm(`Delete "${conversation.title || 'Conversation'}"? This cannot be undone.`)) return;

  MindCareState.chatConversations = MindCareState.chatConversations.filter(item => item.id !== id);
  if (MindCareState.activeChatId === id) {
    const remaining = MindCareState.chatConversations
      .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
    const next = remaining[0] || createChatConversation();
    if (!remaining.length) MindCareState.chatConversations.push(next);
    MindCareState.activeChatId = next.id;
    MindCareState.chatHistory = next.messages;
  }
  MindCareState.save();
  renderChatView(document.getElementById('view-container'));
}

function clearChat() {
  if (!confirm('Clear messages in this conversation?')) return;
  const conversationId = MindCareState.activeChatId;
  conversationRequestVersions.set(conversationId, (conversationRequestVersions.get(conversationId) || 0) + 1);
  MindCareState.chatHistory = [{ sender: 'ai', text: chatWelcomeMessage }];
  MindCareState.save();
  renderChatView(document.getElementById('view-container'));
}
