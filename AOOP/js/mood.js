let selectedMood = '';

function renderMoodView(container) {
  const moods = [
    { emoji: '😄', label: 'Happy' },
    { emoji: '😌', label: 'Calm' },
    { emoji: '😐', label: 'Neutral' },
    { emoji: '😔', label: 'Sad' },
    { emoji: '😰', label: 'Anxious' }
  ];

  container.innerHTML = `
    <div class="card" style="margin-bottom: 24px;">
      <h3>How are you feeling right now?</h3>
      <div class="mood-options">
        ${moods.map(m => `
          <button type="button" class="mood-btn ${selectedMood === m.label ? 'selected' : ''}" 
            onclick="selectMood('${m.emoji} ${m.label}')">
            <div style="font-size: 1.8rem;">${m.emoji}</div>
            <div>${m.label}</div>
          </button>
        `).join('')}
      </div>
      <div class="input-row">
        <input type="text" id="mood-note" placeholder="Optional: What triggered this mood?" />
        <button class="btn-primary" onclick="saveMoodEntry()">Log Mood</button>
      </div>
    </div>

    <div class="card">
      <h3 style="margin-bottom: 12px;">Recent Mood History (${MindCareState.moods.length})</h3>
      ${MindCareState.moods.length === 0 
        ? '<p style="color: var(--text-muted);">No mood entries yet. Check in above!</p>' 
        : MindCareState.moods.map(entry => `
          <div class="list-item">
            <div><strong>${escapeHtml(entry.mood)}</strong> — <span style="color: var(--text-muted);">${escapeHtml(entry.note || 'No note')}</span></div>
            <small style="color: var(--text-muted);">${entry.date} · <button class="text-action delete-action" onclick="deleteMoodEntry(${MindCareState.moods.indexOf(entry)})">Delete</button></small>
          </div>
        `).join('')}
    </div>
  `;
}

function selectMood(mood) {
  selectedMood = mood;
  document.querySelectorAll('.mood-btn').forEach(btn => {
    btn.classList.toggle('selected', btn.textContent.includes(mood.split(' ')[1]));
  });
}

function saveMoodEntry() {
  if (!selectedMood) return alert('Please select a mood first.');
  const note = document.getElementById('mood-note').value.trim();
  MindCareState.moods.unshift({
    mood: selectedMood,
    note,
    date: new Date().toLocaleDateString()
  });
  selectedMood = '';
  MindCareState.save();
  renderMoodView(document.getElementById('view-container'));
}

function deleteMoodEntry(index) {
  if (index < 0) return;
  MindCareState.moods.splice(index, 1);
  MindCareState.save();
  renderMoodView(document.getElementById('view-container'));
}