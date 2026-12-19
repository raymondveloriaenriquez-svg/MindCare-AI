function renderSelfCareView(container) {
  container.innerHTML = `
    <div class="card" style="margin-bottom: 20px;">
      <h3 style="margin-bottom: 12px;">Daily Self-Care Checklist</h3>
      ${MindCareState.selfCare.map(item => `
        <div class="list-item">
          <label style="display: flex; align-items: center; gap: 10px; cursor: pointer;">
            <input type="checkbox" ${item.done ? 'checked' : ''} onchange="toggleSelfCare(${item.id})" />
            <span style="${item.done ? 'text-decoration: line-through; color: var(--text-muted);' : ''}">${escapeHtml(item.title)}</span>
          </label>
          ${item.id > 5 ? `<button class="text-action delete-action" onclick="deleteSelfCare(${item.id})">Delete</button>` : ''}
        </div>
      `).join('')}
      <div class="input-row" style="margin-top: 16px;">
        <input type="text" id="new-activity" placeholder="Add a custom self-care activity..." />
        <button class="btn-primary" onclick="addSelfCare()">Add</button>
      </div>
    </div>
  `;
}

function toggleSelfCare(id) {
  const item = MindCareState.selfCare.find(i => i.id === id);
  if (item) item.done = !item.done;
  MindCareState.save();
  renderSelfCareView(document.getElementById('view-container'));
}

function addSelfCare() {
  const input = document.getElementById('new-activity');
  if (!input.value.trim()) return;
  MindCareState.selfCare.push({ id: Date.now(), title: input.value.trim(), done: false });
  MindCareState.save();
  renderSelfCareView(document.getElementById('view-container'));
}

function deleteSelfCare(id) {
  MindCareState.selfCare = MindCareState.selfCare.filter(item => item.id !== id);
  MindCareState.save();
  renderSelfCareView(document.getElementById('view-container'));
}