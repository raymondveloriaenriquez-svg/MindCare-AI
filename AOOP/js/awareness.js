function renderAwarenessView(container) {
  const topics = [
    {
      title: '🌬️ The 5-4-3-2-1 Grounding Technique',
      desc: 'Ease anxiety by naming 5 things you see, 4 you can touch, 3 you hear, 2 you smell, and 1 you taste.'
    },
    {
      title: '🧠 Understanding Burnout vs. Stress',
      desc: 'Stress feels like having too much on your plate; burnout feels like running completely empty. Rest is productive.'
    },
    {
      title: '📞 Immediate Support & Crisis Helplines',
      desc: 'If you are in distress, reach out to a trusted friend, healthcare professional, or local mental health hotline (e.g., 988 in the US/Canada or NCMH 1553 in the Philippines).'
    }
  ];

  container.innerHTML = `
    <div style="display: grid; gap: 16px;">
      ${topics.map(t => `
        <div class="card">
          <h3 style="color: var(--primary-dark); margin-bottom: 8px;">${t.title}</h3>
          <p style="color: var(--text-muted); line-height: 1.5;">${t.desc}</p>
        </div>
      `).join('')}
    </div>
  `;
}