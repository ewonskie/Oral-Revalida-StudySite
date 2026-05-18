/* ═══════════════════════════════════════════════
   A Gift of Fire — Application Logic
   ═══════════════════════════════════════════════ */

// ── State ──────────────────────────────────────
const STATE = {
  currentView: 'home',
  currentChapter: null,
  currentTopic: null,
  theme: 'dark',
  progress: {},   // { "topicId": true/false }
  fcPool: [],
  fcIndex: 0,
  fcFlipped: false,
  quizPool: [],
  quizIndex: 0,
  quizCorrect: 0,
  quizWrong: 0,
  quizAnswered: false,
  ttsUtterance: null,
  timerInterval: null,
  timerSeconds: 120,
  timerRunning: false,
};

// ── DOM helpers ────────────────────────────────
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

// ── Init ───────────────────────────────────────
window.addEventListener('DOMContentLoaded', () => {
  loadProgress();
  loadTheme();
  buildSidebar();
  buildHomeView();
  buildFlashcardFilters();
  buildQuizFilters();
  bindGlobalEvents();
  updateTimerUI();
  setTimeout(() => {
    const ls = $('#loading-screen');
    ls.classList.add('fade-out');
    setTimeout(() => ls.remove(), 500);
  }, 800);
});

// ── Load / Save ─────────────────────────────────
function loadProgress() {
  try {
    const saved = localStorage.getItem('aof_progress');
    STATE.progress = saved ? JSON.parse(saved) : {};
  } catch { STATE.progress = {}; }
}
function saveProgress() {
  localStorage.setItem('aof_progress', JSON.stringify(STATE.progress));
}
function loadTheme() {
  const saved = localStorage.getItem('aof_theme') || 'dark';
  STATE.theme = saved;
  document.documentElement.setAttribute('data-theme', saved);
  $('#theme-toggle').textContent = saved === 'dark' ? '🌙' : '☀️';
}
function saveTheme() {
  localStorage.setItem('aof_theme', STATE.theme);
}

// ── Derived stats ───────────────────────────────
function getAllTopics() {
  return CHAPTERS.flatMap(ch => ch.topics.map(t => ({ ...t, chapterId: ch.id, chapterColor: ch.color, chapterTitle: ch.title })));
}
function getAllFlashcards() {
  return CHAPTERS.flatMap(ch =>
    ch.topics.flatMap(t =>
      (t.flashcards || []).map(fc => ({ ...fc, chapterId: ch.id, topicId: t.id, topicTitle: t.title }))
    )
  );
}
function getAllQuizQuestions() {
  return CHAPTERS.flatMap(ch =>
    ch.topics.flatMap(t =>
      (t.quiz || []).map(q => ({ ...q, chapterId: ch.id, topicId: t.id, topicTitle: t.title }))
    )
  );
}
function getStudiedCount() { return Object.values(STATE.progress).filter(Boolean).length; }
function getChapterProgress(ch) {
  const total = ch.topics.length;
  const done = ch.topics.filter(t => STATE.progress[t.id]).length;
  return { total, done, pct: total > 0 ? Math.round((done / total) * 100) : 0 };
}
function getOverallPct() {
  const allTopics = getAllTopics();
  const done = allTopics.filter(t => STATE.progress[t.id]).length;
  return allTopics.length > 0 ? Math.round((done / allTopics.length) * 100) : 0;
}

// ── Navigation ──────────────────────────────────
function showView(name) {
  $$('.view').forEach(v => v.classList.remove('active'));
  const target = $(`#view-${name}`);
  if (target) target.classList.add('active');
  STATE.currentView = name;

  $$('.nav-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.view === name);
  });
  updateHeaderProgress();
}

function bindGlobalEvents() {
  // Sidebar toggle
  $('#sidebar-toggle').addEventListener('click', () => {
    const sb = $('#sidebar');
    const mc = $('#main-content');
    if (window.innerWidth <= 768) {
      sb.classList.toggle('open');
    } else {
      sb.classList.toggle('collapsed');
      mc.classList.toggle('full-width');
    }
  });

  // Theme toggle
  $('#theme-toggle').addEventListener('click', () => {
    STATE.theme = STATE.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', STATE.theme);
    $('#theme-toggle').textContent = STATE.theme === 'dark' ? '🌙' : '☀️';
    saveTheme();
  });

  // Nav buttons
  $$('.nav-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      showView(btn.dataset.view);
      if (btn.dataset.view === 'progress') renderProgressView();
      if (btn.dataset.view === 'flashcards') resetFlashcards();
      if (window.innerWidth <= 768) $('#sidebar').classList.remove('open');
    });
  });

  // Back buttons
  $('#back-to-home').addEventListener('click', () => {
    showView('home');
    updateChapterCards();
    updateSidebarChapters();
  });
  $('#back-to-chapter').addEventListener('click', () => {
    if (STATE.currentChapter !== null) openChapter(STATE.currentChapter);
  });

  // Speech modal
  $('#modal-close').addEventListener('click', closeModal);
  $('#modal-overlay').addEventListener('click', closeModal);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeModal();
  });

  // TTS
  $('#tts-btn').addEventListener('click', startTTS);
  $('#tts-stop-btn').addEventListener('click', stopTTS);

  // Speech timer
  $('#open-timer-btn').addEventListener('click', openTimerPopup);
  $('#timer-popup-close').addEventListener('click', closeTimerPopup);
  $('#timer-start-btn').addEventListener('click', startSpeechTimer);
  $('#timer-stop-btn').addEventListener('click', pauseSpeechTimer);
  $('#timer-reset-btn').addEventListener('click', resetSpeechTimer);

  // Mark studied
  $('#mark-studied-btn').addEventListener('click', () => {
    if (STATE.currentTopic) {
      STATE.progress[STATE.currentTopic.id] = true;
      saveProgress();
      closeModal();
      showToast('✅ Topic marked as studied!', 'success');
      updateSidebarChapters();
      updateHeaderProgress();
      // Re-render current view
      if (STATE.currentView === 'chapter') openChapter(STATE.currentChapter);
      if (STATE.currentView === 'topic') openTopic(STATE.currentChapter, STATE.currentTopic.id);
    }
  });

  // Flashcard interactions
  const fc = $('#flashcard');
  fc.addEventListener('click', flipCard);
  fc.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') flipCard(); });
  $('#fc-prev').addEventListener('click', () => navFlashcard(-1));
  $('#fc-next').addEventListener('click', () => navFlashcard(1));
  $('#fc-shuffle').addEventListener('click', shuffleFlashcards);
  $('#fc-chapter-filter').addEventListener('change', () => { buildFlashcardPool(); renderFlashcard(); });

  // Quiz
  $('#start-quiz').addEventListener('click', startQuiz);
  $('#quiz-next-btn').addEventListener('click', quizNextQuestion);
  $('#quiz-retry').addEventListener('click', startQuiz);
  $('#quiz-chapter-filter').addEventListener('change', () => {});

  // Progress reset
  $('#reset-progress').addEventListener('click', () => {
    if (confirm('Reset all study progress? This cannot be undone.')) {
      STATE.progress = {};
      saveProgress();
      renderProgressView();
      updateHeaderProgress();
      updateSidebarChapters();
      updateChapterCards();
      showToast('Progress reset.', 'error');
    }
  });
}

// ── Build Sidebar ───────────────────────────────
function buildSidebar() {
  const nav = $('#chapter-nav-list');
  nav.innerHTML = '';
  CHAPTERS.forEach(ch => {
    const prog = getChapterProgress(ch);
    const btn = document.createElement('button');
    btn.className = 'chapter-nav-btn';
    btn.dataset.chapterId = ch.id;
    btn.innerHTML = `
      <span class="ch-dot" style="background:${ch.color}"></span>
      <span>${ch.title}</span>
      <span class="ch-progress-text">${prog.done}/${prog.total}</span>
    `;
    btn.addEventListener('click', () => {
      openChapter(ch.id);
      if (window.innerWidth <= 768) $('#sidebar').classList.remove('open');
    });
    nav.appendChild(btn);
  });
}
function updateSidebarChapters() {
  $$('.chapter-nav-btn').forEach(btn => {
    const ch = CHAPTERS.find(c => c.id === parseInt(btn.dataset.chapterId));
    if (!ch) return;
    const prog = getChapterProgress(ch);
    const span = btn.querySelector('.ch-progress-text');
    if (span) span.textContent = `${prog.done}/${prog.total}`;
  });
}

// ── Build Home View ─────────────────────────────
function buildHomeView() {
  // Stats
  const allTopics = getAllTopics();
  $('#stat-topics').textContent = allTopics.length;
  $('#stat-flashcards').textContent = getAllFlashcards().length;
  $('#stat-questions').textContent = getAllQuizQuestions().length;

  // Chapter grid
  const grid = $('#chapter-grid');
  grid.innerHTML = '';
  CHAPTERS.forEach(ch => {
    const card = document.createElement('div');
    card.className = 'chapter-card';
    card.style.setProperty('--ch-color', ch.color);
    card.dataset.chapterId = ch.id;
    const prog = getChapterProgress(ch);
    const circumference = 2 * Math.PI * 18;
    const offset = circumference - (prog.pct / 100) * circumference;
    card.innerHTML = `
      <div class="card-icon">${ch.icon}</div>
      <div class="card-num">Chapter ${ch.id}</div>
      <div class="card-title">${ch.title}</div>
      <div class="card-subtitle">${ch.subtitle}</div>
      <div class="card-footer">
        <span class="topic-count">${ch.topics.length} topics</span>
        <div class="card-progress-ring">
          <svg class="ring-svg" width="44" height="44" viewBox="0 0 44 44">
            <circle class="ring-track" cx="22" cy="22" r="18" stroke-width="4" />
            <circle class="ring-fill" cx="22" cy="22" r="18" stroke-width="4"
              stroke="${ch.color}"
              stroke-dasharray="${circumference}"
              stroke-dashoffset="${offset}"
              data-chid="${ch.id}" />
          </svg>
        </div>
      </div>
    `;
    card.addEventListener('click', () => openChapter(ch.id));
    grid.appendChild(card);
  });
  updateStudiedStat();
  updateHeaderProgress();
}
function updateStudiedStat() {
  $('#stat-studied').textContent = getStudiedCount();
}
function updateChapterCards() {
  $$('.chapter-card').forEach(card => {
    const chId = parseInt(card.dataset.chapterId);
    const ch = CHAPTERS.find(c => c.id === chId);
    if (!ch) return;
    const prog = getChapterProgress(ch);
    const circumference = 2 * Math.PI * 18;
    const offset = circumference - (prog.pct / 100) * circumference;
    const circle = card.querySelector('.ring-fill');
    if (circle) circle.setAttribute('stroke-dashoffset', offset);
  });
  updateStudiedStat();
}
function updateHeaderProgress() {
  const pct = getOverallPct();
  $('#header-pct').textContent = pct + '%';
  $('#pill-fill').style.width = pct + '%';
}

// ── Open Chapter ────────────────────────────────
function openChapter(chId) {
  const ch = CHAPTERS.find(c => c.id === chId);
  if (!ch) return;
  STATE.currentChapter = chId;

  // Header card
  const hc = $('#chapter-header-card');
  hc.style.setProperty('--ch-color', ch.color);
  const prog = getChapterProgress(ch);
  hc.innerHTML = `
    <div class="ch-header-top">
      <div class="ch-icon-big">${ch.icon}</div>
      <div class="ch-header-text">
        <h2>Chapter ${ch.id}: ${ch.title}</h2>
        <p>${ch.subtitle} · ${prog.done}/${prog.total} topics studied</p>
      </div>
    </div>
    <div class="ch-overview">${ch.overview}</div>
    <div class="ch-speech-btn-row">
      ${ch.chapterSpeech ? `<button class="btn-primary" onclick="openChapterSpeechModal()">🎤 Full Chapter Speech</button>` : ''}
      ${ch.notes ? `<button class="btn-secondary" id="notes-toggle-btn" onclick="toggleChapterNotes()">📝 Full Notes</button>` : ''}
    </div>
  `;

  // Notes panel
  const existingNotes = document.getElementById('chapter-notes-panel');
  if (existingNotes) existingNotes.remove();
  if (ch.notes && ch.notes.length) {
    const panel = document.createElement('div');
    panel.id = 'chapter-notes-panel';
    panel.className = 'chapter-notes-panel hidden';
    panel.innerHTML = `
      <div class="notes-panel-header">
        <h3>📝 Chapter ${ch.id} — Full Study Notes</h3>
        <button class="notes-close-btn" onclick="toggleChapterNotes()">✕ Close</button>
      </div>
      ${ch.notes.map(section => `
        <div class="notes-section">
          <h4 class="notes-section-heading">${section.heading}</h4>
          <ul class="notes-points-list">
            ${section.points.map(p => `<li>${p}</li>`).join('')}
          </ul>
        </div>
      `).join('')}
    `;
    $('#topics-list').before(panel);
  }

  window.toggleChapterNotes = function() {
    const panel = document.getElementById('chapter-notes-panel');
    if (!panel) return;
    const hidden = panel.classList.toggle('hidden');
    const btn = document.getElementById('notes-toggle-btn');
    if (btn) btn.textContent = hidden ? '📝 Full Notes' : '📝 Hide Notes';
  };

  // Topics list
  const list = $('#topics-list');
  list.innerHTML = '';
  ch.topics.forEach(topic => {
    const studied = STATE.progress[topic.id];
    const card = document.createElement('div');
    card.className = `topic-card${studied ? ' studied' : ''}`;
    card.innerHTML = `
      ${studied ? '<span class="topic-studied-badge">✓ Studied</span>' : ''}
      <div class="topic-card-body">
        <div class="topic-id">Section ${topic.id}</div>
        <div class="topic-title">${topic.title}</div>
        <div class="topic-meta">${topic.keyPoints.length} key points · ${(topic.flashcards || []).length} flashcards · ${(topic.quiz || []).length} quiz questions</div>
      </div>
      <div class="topic-arrow">›</div>
    `;
    card.addEventListener('click', () => openTopic(chId, topic.id));
    list.appendChild(card);
  });

  // Update sidebar active state
  $$('.chapter-nav-btn').forEach(b => b.classList.toggle('active', parseInt(b.dataset.chapterId) === chId));

  showView('chapter');
}

// ── Open Topic ──────────────────────────────────
function openTopic(chId, topicId) {
  const ch = CHAPTERS.find(c => c.id === chId);
  if (!ch) return;
  const topic = ch.topics.find(t => t.id === topicId);
  if (!topic) return;
  STATE.currentChapter = chId;
  STATE.currentTopic = topic;

  const studied = STATE.progress[topic.id];
  const container = $('#topic-content');

  // Build mini-flashcards HTML
  const fcHtml = (topic.flashcards || []).map(fc => `
    <div class="mini-fc-item" tabindex="0" role="button" onclick="this.classList.toggle('revealed')">
      <div class="mini-fc-term">${fc.term}</div>
      <div class="mini-fc-def">${fc.def}</div>
      <div class="mini-fc-hint">Tap to reveal definition</div>
    </div>
  `).join('');

  container.innerHTML = `
    <div class="topic-view-header">
      <div class="topic-chap-label">Chapter ${ch.id}: ${ch.title} › Section ${topic.id}</div>
      <h2>${topic.title}</h2>
      <div style="margin:6px 0 18px;font-size:0.82rem;color:var(--text-dim)">
        ${studied ? '✅ You\'ve studied this topic.' : '📖 Not yet studied'}
      </div>
      <div class="topic-actions">
        <button class="btn-primary" onclick="openSpeechModal()">🎤 View 2-Min Speech</button>
        ${!studied ? `<button class="btn-secondary" onclick="markTopicStudied('${topic.id}')">✅ Mark as Studied</button>` : ''}
      </div>
    </div>

    <div class="key-points-card">
      <h3>🎯 Key Points</h3>
      <ul class="key-points-list">
        ${topic.keyPoints.map(kp => `<li>${kp}</li>`).join('')}
      </ul>
    </div>

    ${fcHtml ? `
    <div class="mini-flashcards-card">
      <h3>🃏 Flashcards — Click to Reveal</h3>
      <div class="mini-fc-grid">${fcHtml}</div>
    </div>` : ''}

    ${(topic.quiz || []).length > 0 ? `
    <div class="mini-quiz-card">
      <h3>❓ Quick Quiz</h3>
      <div id="inline-quiz-${topic.id}"></div>
    </div>` : ''}
  `;

  // Render inline quiz
  if ((topic.quiz || []).length > 0) {
    renderInlineQuiz(topic, `inline-quiz-${topic.id}`);
  }

  showView('topic');
}

// ── Inline Quiz ─────────────────────────────────
function renderInlineQuiz(topic, containerId) {
  const container = document.getElementById(containerId);
  if (!container) return;
  let score = 0;
  let answered = 0;
  const total = topic.quiz.length;

  const html = topic.quiz.map((q, qi) => `
    <div class="quiz-card" style="margin-bottom:12px" id="iq-${qi}">
      <p class="quiz-question">${qi + 1}. ${q.q}</p>
      <div class="quiz-options">
        ${q.options.map((opt, oi) => `
          <button class="quiz-opt" onclick="handleInlineAnswer(${qi}, ${oi}, ${q.answer}, '${containerId}', ${total})" id="iqopt-${qi}-${oi}">${opt}</button>
        `).join('')}
      </div>
      <div class="quiz-feedback hidden" id="iq-fb-${qi}"></div>
    </div>
  `).join('');

  container.innerHTML = html + `<div id="iq-score-${containerId}" class="hidden" style="text-align:center;padding:14px;font-weight:700;font-size:1rem;"></div>`;
  container._score = 0;
  container._answered = 0;
}

window.handleInlineAnswer = function(qi, oi, correct, containerId, total) {
  const opts = document.querySelectorAll(`#iqopt-${qi}-0, #iqopt-${qi}-1, #iqopt-${qi}-2, #iqopt-${qi}-3`);
  opts.forEach((o, i) => {
    o.disabled = true;
    if (i === correct) o.classList.add('correct');
    if (i === oi && oi !== correct) o.classList.add('wrong');
  });
  const fb = document.getElementById(`iq-fb-${qi}`);
  const isCorrect = oi === correct;
  if (fb) {
    fb.classList.remove('hidden');
    fb.classList.add(isCorrect ? 'correct-fb' : 'wrong-fb');
    fb.textContent = isCorrect ? '✓ Correct!' : `✗ Incorrect. The correct answer is: "${document.getElementById(`iqopt-${qi}-${correct}`).textContent}"`;
  }
  const cont = document.getElementById(containerId);
  if (cont) {
    if (isCorrect) cont._score = (cont._score || 0) + 1;
    cont._answered = (cont._answered || 0) + 1;
    if (cont._answered >= total) {
      const scoreEl = document.getElementById(`iq-score-${containerId}`);
      if (scoreEl) {
        scoreEl.classList.remove('hidden');
        const pct = Math.round((cont._score / total) * 100);
        scoreEl.textContent = `You scored ${cont._score}/${total} (${pct}%) on this topic's quiz!`;
        scoreEl.style.color = pct >= 70 ? 'var(--success)' : 'var(--warn)';
      }
    }
  }
};

// ── Mark studied helper (inline) ────────────────
window.markTopicStudied = function(topicId) {
  STATE.progress[topicId] = true;
  saveProgress();
  updateHeaderProgress();
  updateSidebarChapters();
  updateChapterCards();
  if (STATE.currentChapter) openTopic(STATE.currentChapter, topicId);
  showToast('✅ Marked as studied!', 'success');
};

// ── Speech Modal ────────────────────────────────
window.openSpeechModal = function() {
  if (!STATE.currentTopic) return;
  const topic = STATE.currentTopic;
  $('#modal-title').textContent = `🎤 ${topic.title}`;
  $('#speech-text').textContent = topic.speech;
  resetSpeechTimer();
  $('#speech-modal').classList.remove('hidden');
  document.body.style.overflow = 'hidden';
};

window.openChapterSpeechModal = function() {
  const ch = CHAPTERS.find(c => c.id === STATE.currentChapter);
  if (!ch || !ch.chapterSpeech) return;
  $('#modal-title').textContent = `🎤 Chapter ${ch.id}: ${ch.title} — Full Chapter Speech`;
  $('#speech-text').textContent = ch.chapterSpeech;
  resetSpeechTimer();
  $('#speech-modal').classList.remove('hidden');
  document.body.style.overflow = 'hidden';
};

function closeModal() {
  stopTTS();
  stopSpeechTimer();
  $('#speech-modal').classList.add('hidden');
  document.body.style.overflow = '';
}

// ── TTS ─────────────────────────────────────────
function startTTS() {
  if (!('speechSynthesis' in window)) {
    showToast('Text-to-speech not supported in this browser.', 'error');
    return;
  }
  stopTTS();
  const text = $('#speech-text').textContent;
  STATE.ttsUtterance = new SpeechSynthesisUtterance(text);
  STATE.ttsUtterance.rate = 0.95;
  STATE.ttsUtterance.pitch = 1;
  STATE.ttsUtterance.lang = 'en-US';
  STATE.ttsUtterance.onstart = () => {
    $('#tts-btn').classList.add('hidden');
    $('#tts-stop-btn').classList.remove('hidden');
  };
  STATE.ttsUtterance.onend = () => {
    $('#tts-btn').classList.remove('hidden');
    $('#tts-stop-btn').classList.add('hidden');
  };
  STATE.ttsUtterance.onerror = () => {
    $('#tts-btn').classList.remove('hidden');
    $('#tts-stop-btn').classList.add('hidden');
  };
  window.speechSynthesis.speak(STATE.ttsUtterance);
}
function stopTTS() {
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  $('#tts-btn').classList.remove('hidden');
  $('#tts-stop-btn').classList.add('hidden');
}

// ── Speech Timer ────────────────────────────────
function formatTime(secs) {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
function updateTimerUI() {
  const display = $('#timer-display');
  const fill = $('#timer-track-fill');
  display.textContent = formatTime(STATE.timerSeconds);
  const pct = (STATE.timerSeconds / 120) * 100;
  fill.style.width = pct + '%';
  display.classList.remove('timer-warn', 'timer-done');
  fill.classList.remove('timer-warn', 'timer-done');
  if (STATE.timerSeconds <= 0) {
    display.classList.add('timer-done');
    fill.classList.add('timer-done');
  } else if (STATE.timerSeconds <= 30) {
    display.classList.add('timer-warn');
    fill.classList.add('timer-warn');
  }
}
function openTimerPopup() {
  $('#timer-popup').classList.remove('hidden');
}
function closeTimerPopup() {
  $('#timer-popup').classList.add('hidden');
}
function startSpeechTimer() {
  if (STATE.timerRunning || STATE.timerSeconds <= 0) return;
  STATE.timerRunning = true;
  $('#timer-start-btn').classList.add('hidden');
  $('#timer-stop-btn').classList.remove('hidden');
  $('#timer-reset-btn').classList.remove('hidden');
  STATE.timerInterval = setInterval(() => {
    STATE.timerSeconds--;
    updateTimerUI();
    if (STATE.timerSeconds <= 0) {
      clearInterval(STATE.timerInterval);
      STATE.timerRunning = false;
      $('#timer-stop-btn').classList.add('hidden');
      showToast("⏰ Time's up!", 'warn');
    }
  }, 1000);
  updateTimerUI();
}
function pauseSpeechTimer() {
  if (!STATE.timerRunning) return;
  clearInterval(STATE.timerInterval);
  STATE.timerRunning = false;
  $('#timer-start-btn').classList.remove('hidden');
  $('#timer-stop-btn').classList.add('hidden');
  updateTimerUI();
}
function stopSpeechTimer() {
  clearInterval(STATE.timerInterval);
  STATE.timerRunning = false;
}
function resetSpeechTimer() {
  stopSpeechTimer();
  STATE.timerSeconds = 120;
  $('#timer-start-btn').classList.remove('hidden');
  $('#timer-stop-btn').classList.add('hidden');
  $('#timer-reset-btn').classList.add('hidden');
  updateTimerUI();
}

// ── Flashcards ──────────────────────────────────
function buildFlashcardFilters() {
  const sel = $('#fc-chapter-filter');
  CHAPTERS.forEach(ch => {
    const opt = document.createElement('option');
    opt.value = ch.id;
    opt.textContent = `Ch. ${ch.id}: ${ch.title}`;
    sel.appendChild(opt);
  });
  buildFlashcardPool();
  renderFlashcard();
}
function buildFlashcardPool() {
  const filter = $('#fc-chapter-filter').value;
  if (filter === 'all') {
    STATE.fcPool = getAllFlashcards();
  } else {
    const chId = parseInt(filter);
    const ch = CHAPTERS.find(c => c.id === chId);
    STATE.fcPool = ch ? ch.topics.flatMap(t => (t.flashcards || []).map(fc => ({ ...fc, chapterId: ch.id }))) : [];
  }
  STATE.fcIndex = 0;
  STATE.fcFlipped = false;
}
function resetFlashcards() {
  buildFlashcardPool();
  renderFlashcard();
}
function shuffleFlashcards() {
  for (let i = STATE.fcPool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [STATE.fcPool[i], STATE.fcPool[j]] = [STATE.fcPool[j], STATE.fcPool[i]];
  }
  STATE.fcIndex = 0;
  STATE.fcFlipped = false;
  renderFlashcard();
  showToast('🔀 Cards shuffled!');
}
function renderFlashcard() {
  const pool = STATE.fcPool;
  if (!pool.length) {
    $('#fc-term-text').textContent = 'No flashcards for this selection.';
    $('#fc-def-text').textContent = '';
    $('#fc-counter').textContent = '0 / 0';
    return;
  }
  const card = pool[STATE.fcIndex];
  $('#fc-term-text').textContent = card.term;
  $('#fc-def-text').textContent = card.def;
  $('#fc-counter').textContent = `Card ${STATE.fcIndex + 1} / ${pool.length}`;

  const fc = $('#flashcard');
  if (STATE.fcFlipped) {
    fc.classList.add('flipped');
  } else {
    fc.classList.remove('flipped');
  }
}
function flipCard() {
  STATE.fcFlipped = !STATE.fcFlipped;
  $('#flashcard').classList.toggle('flipped', STATE.fcFlipped);
}
function navFlashcard(dir) {
  const pool = STATE.fcPool;
  if (!pool.length) return;
  STATE.fcIndex = (STATE.fcIndex + dir + pool.length) % pool.length;
  STATE.fcFlipped = false;
  renderFlashcard();
}

// ── Quiz ────────────────────────────────────────
function buildQuizFilters() {
  const sel = $('#quiz-chapter-filter');
  CHAPTERS.forEach(ch => {
    const opt = document.createElement('option');
    opt.value = ch.id;
    opt.textContent = `Ch. ${ch.id}: ${ch.title}`;
    sel.appendChild(opt);
  });
}
function startQuiz() {
  const filter = $('#quiz-chapter-filter').value;
  let pool;
  if (filter === 'all') {
    pool = getAllQuizQuestions();
  } else {
    const chId = parseInt(filter);
    const ch = CHAPTERS.find(c => c.id === chId);
    pool = ch ? ch.topics.flatMap(t => (t.quiz || []).map(q => ({ ...q, chapterId: ch.id }))) : [];
  }
  // Shuffle and take up to 10
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  STATE.quizPool = pool.slice(0, Math.min(10, pool.length));
  STATE.quizIndex = 0;
  STATE.quizCorrect = 0;
  STATE.quizWrong = 0;
  STATE.quizAnswered = false;

  $('#quiz-area').classList.remove('hidden');
  $('#quiz-result').classList.add('hidden');
  $('#quiz-next-btn').classList.add('hidden');
  renderQuizQuestion();
}
function renderQuizQuestion() {
  const pool = STATE.quizPool;
  if (!pool.length) return;
  const q = pool[STATE.quizIndex];
  const total = pool.length;

  $('#quiz-progress-bar').style.width = `${(STATE.quizIndex / total) * 100}%`;
  $('#quiz-qnum').textContent = `Question ${STATE.quizIndex + 1} of ${total}`;
  $('#quiz-question').textContent = q.q;

  const opts = $('#quiz-options');
  opts.innerHTML = '';
  q.options.forEach((opt, i) => {
    const btn = document.createElement('button');
    btn.className = 'quiz-opt';
    btn.textContent = opt;
    btn.addEventListener('click', () => handleQuizAnswer(i, q.answer));
    opts.appendChild(btn);
  });

  const fb = $('#quiz-feedback');
  fb.classList.add('hidden');
  fb.className = 'quiz-feedback hidden';
  fb.textContent = '';
  $('#quiz-next-btn').classList.add('hidden');
  STATE.quizAnswered = false;
}
function handleQuizAnswer(chosen, correct) {
  if (STATE.quizAnswered) return;
  STATE.quizAnswered = true;

  const opts = $$('#quiz-options .quiz-opt');
  opts.forEach((btn, i) => {
    btn.disabled = true;
    if (i === correct) btn.classList.add('correct');
    if (i === chosen && chosen !== correct) btn.classList.add('wrong');
  });

  const isCorrect = chosen === correct;
  if (isCorrect) STATE.quizCorrect++; else STATE.quizWrong++;

  const fb = $('#quiz-feedback');
  fb.classList.remove('hidden', 'correct-fb', 'wrong-fb');
  fb.classList.add(isCorrect ? 'correct-fb' : 'wrong-fb');
  fb.textContent = isCorrect
    ? '✓ Correct! Well done.'
    : `✗ Incorrect. The correct answer was: "${STATE.quizPool[STATE.quizIndex].options[correct]}"`;

  const isLast = STATE.quizIndex >= STATE.quizPool.length - 1;
  const nextBtn = $('#quiz-next-btn');
  nextBtn.classList.remove('hidden');
  nextBtn.textContent = isLast ? 'See Results →' : 'Next Question →';
}
function quizNextQuestion() {
  STATE.quizIndex++;
  if (STATE.quizIndex >= STATE.quizPool.length) {
    showQuizResult();
  } else {
    renderQuizQuestion();
  }
}
function showQuizResult() {
  $('#quiz-area').classList.add('hidden');
  const result = $('#quiz-result');
  result.classList.remove('hidden');
  const total = STATE.quizPool.length;
  const pct = Math.round((STATE.quizCorrect / total) * 100);

  let emoji = '😔';
  let title = 'Keep practicing!';
  if (pct >= 90) { emoji = '🏆'; title = 'Outstanding!'; }
  else if (pct >= 75) { emoji = '🎉'; title = 'Great job!'; }
  else if (pct >= 60) { emoji = '👍'; title = 'Good effort!'; }
  else if (pct >= 40) { emoji = '📚'; title = 'Keep studying!'; }

  $('#result-emoji').textContent = emoji;
  $('#result-title').textContent = title;
  $('#result-score').textContent = `You answered ${STATE.quizCorrect} out of ${total} questions correctly (${pct}%)`;
  $('#result-breakdown').innerHTML = `
    <div class="result-stat"><span style="color:var(--success)">${STATE.quizCorrect}</span><small>Correct</small></div>
    <div class="result-stat"><span style="color:var(--danger)">${STATE.quizWrong}</span><small>Wrong</small></div>
    <div class="result-stat"><span style="color:var(--accent)">${pct}%</span><small>Score</small></div>
  `;
  $('#quiz-progress-bar').style.width = '100%';
}

// ── Progress View ────────────────────────────────
function renderProgressView() {
  const allTopics = getAllTopics();
  const total = allTopics.length;
  const done = getStudiedCount();
  const pct = getOverallPct();
  const circumference = 2 * Math.PI * 40;
  const offset = circumference - (pct / 100) * circumference;

  $('#overall-progress-card').innerHTML = `
    <div class="overall-ring">
      <svg width="100" height="100" viewBox="0 0 100 100" style="transform:rotate(-90deg)">
        <circle cx="50" cy="50" r="40" fill="none" stroke="var(--bg3)" stroke-width="8"/>
        <circle cx="50" cy="50" r="40" fill="none" stroke="var(--accent)" stroke-width="8"
          stroke-linecap="round"
          stroke-dasharray="${circumference}"
          stroke-dashoffset="${offset}"
          style="transition:stroke-dashoffset 0.8s ease"/>
      </svg>
      <div style="position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);text-align:center;font-weight:700;font-size:1.1rem">
        ${pct}%
      </div>
    </div>
    <div class="overall-text">
      <h3>Overall Progress</h3>
      <p>${done} of ${total} topics studied</p>
      ${pct === 100 ? '<p style="color:var(--success);font-weight:600;margin-top:8px">🎉 You\'ve studied everything! Good luck on your revalida!</p>' : ''}
    </div>
  `;
  // Fix the ring container
  const ring = $('#overall-progress-card .overall-ring');
  if (ring) ring.style.position = 'relative';

  const progChapters = $('#progress-chapters');
  progChapters.innerHTML = '';
  CHAPTERS.forEach(ch => {
    const prog = getChapterProgress(ch);
    const row = document.createElement('div');
    row.className = 'progress-chapter-row';
    row.style.cursor = 'pointer';
    row.innerHTML = `
      <div class="pch-icon">${ch.icon}</div>
      <div class="pch-info">
        <div class="pch-title">Ch.${ch.id}: ${ch.title}</div>
        <div class="pch-bar-wrap">
          <div class="pch-bar" style="width:${prog.pct}%;background:${ch.color}"></div>
        </div>
      </div>
      <div class="pch-pct">${prog.pct}%</div>
    `;
    row.addEventListener('click', () => openChapter(ch.id));
    progChapters.appendChild(row);
  });
}

// ── Toast ────────────────────────────────────────
let toastTimer = null;
function showToast(msg, type = '') {
  const t = $('#toast');
  t.textContent = msg;
  t.className = `toast${type ? ' ' + type : ''}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), 2800);
}

// ── Keyboard shortcuts ──────────────────────────
document.addEventListener('keydown', e => {
  if ($('#speech-modal').classList.contains('hidden')) {
    if (STATE.currentView === 'flashcards') {
      if (e.key === 'ArrowRight') navFlashcard(1);
      if (e.key === 'ArrowLeft') navFlashcard(-1);
      if (e.key === ' ') { e.preventDefault(); flipCard(); }
    }
  }
});
