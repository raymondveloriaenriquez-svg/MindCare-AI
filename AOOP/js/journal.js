function renderJournalView(container) {
  const today = new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric'
  });
  container.innerHTML = `
    <div class="journal-page">
      <section class="journal-compose" aria-labelledby="journal-compose-heading">
        <div class="journal-book">
          <div class="journal-book-pages">
            <div class="journal-left-page">
              <span class="journal-eyebrow">YOUR PRIVATE NOTEBOOK</span>
              <h2 id="journal-compose-heading">A little space for you</h2>
              <p>No perfect words needed. Start wherever you are.</p>
              <div class="journal-page-date">${escapeHtml(today)}</div>
              <div class="journal-book-note">Take your time.<br />This page is yours.</div>
              <span class="journal-page-number" aria-hidden="true">01</span>
            </div>
            <div class="journal-right-page">
              <div class="journal-fields">
                <label for="journal-title">Give this page a title</label>
                <input type="text" id="journal-title" placeholder="A thought to hold onto..." />
                <label for="journal-body">Today's reflection</label>
                <textarea id="journal-body" rows="7" placeholder="Write freely. This space is yours."></textarea>
              </div>
              <button class="btn-primary journal-save" onclick="saveJournal()">Save this page</button>
              <span class="journal-page-number" aria-hidden="true">02</span>
            </div>
          </div>
        </div>
      </section>

      <section class="journal-entries" aria-labelledby="journal-entries-heading">
        <div class="journal-entries-heading">
          <div>
            <span class="journal-eyebrow">LOOKING BACK</span>
            <h2 id="journal-entries-heading">Pages from your journal</h2>
          </div>
          <span class="journal-entry-count">${MindCareState.journals.length} ${MindCareState.journals.length === 1 ? 'entry' : 'entries'}</span>
        </div>
        ${MindCareState.journals.length
          ? `<div class="journal-entry-list">
              ${MindCareState.journals.map((j, idx) => `
                <article class="journal-entry">
                  <div class="journal-entry-meta">
                    <time class="journal-date">${escapeHtml(j.date)}</time>
                    <button type="button" class="journal-delete" onclick="deleteJournal(${idx})" aria-label="Delete ${escapeHtml(j.title)}">Delete</button>
                  </div>
                  <h3>${escapeHtml(j.title)}</h3>
                  <p>${escapeHtml(j.body)}</p>
                </article>
              `).join('')}
            </div>`
          : `<div class="journal-empty">
              <span aria-hidden="true">📖</span>
              <h3>Your first page is waiting</h3>
              <p>When you're ready, leave a little note for yourself here.</p>
            </div>`}
      </section>
    </div>
  `;
}

function saveJournal() {
  const title = document.getElementById('journal-title').value.trim() || 'Untitled Reflection';
  const body = document.getElementById('journal-body').value.trim();
  if (!body) return alert('Please write something before saving.');

  MindCareState.journals.unshift({ title, body, date: new Date().toLocaleDateString() });
  MindCareState.save();
  renderJournalView(document.getElementById('view-container'));
}

function deleteJournal(index) {
  MindCareState.journals.splice(index, 1);
  MindCareState.save();
  renderJournalView(document.getElementById('view-container'));
}