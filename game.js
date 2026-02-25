/* =============================================
   MOO – BCS CARE GAME  |  game.js
   Full game logic: events, BCS, levels, tips
   ============================================= */
'use strict';

// ============================================
// CONFIGURATION
// ============================================
const CONFIG = {
  BCS: {
    MIN: 1.0, MAX: 5.0,
    IDEAL_LOW: 3.0, IDEAL_HIGH: 3.5,
    WARN_LOW: 2.0,  WARN_HIGH: 4.0,
    LOSE_LOW: 1.0,  LOSE_HIGH: 5.0
  },
  DECAY: {          // points lost per second
    nutrition: 0.6,
    health:    0.2,
    water:     0.9
  },
  EVENTS: {
    MIN_DELAY:  6000,
    MAX_DELAY: 13000,
    TIMEOUT:   14000   // auto-resolve if ignored
  },
  DAY_MS: 60000,       // 1 game-day = 60 real seconds
  LEVELS: [
    {
      id: 1,
      name: 'Nurse the Weak Cow',
      description: 'Your cow arrived underweight (BCS 1.5). Feed and water her back to health.',
      startScores: { nutrition: 15, health: 35, water: 20 },
      allowedEvents: ['hunger', 'thirst'],
      winCondition: { type: 'reachBCS', value: 3.0 },
      failCondition: { bcsMin: 1.0 },
      goal: 'Reach BCS 3.0',
      reward: { score: 150, xp: 100 }
    },
    {
      id: 2,
      name: 'Maintain the Healthy Cow',
      description: 'Your cow is healthy. Keep her BCS between 3.0 and 3.5 for 90 seconds.',
      startScores: { nutrition: 60, health: 70, water: 65 },
      allowedEvents: ['hunger', 'thirst', 'vaccination'],
      winCondition: { type: 'maintainBCS', low: 3.0, high: 3.8, duration: 90000 },
      failCondition: { bcsMin: 2.0, bcsMax: 4.5 },
      goal: 'Maintain BCS 3.0–3.5 for 90 seconds',
      reward: { score: 300, xp: 200 }
    },
    {
      id: 3,
      name: 'Handle Diseases',
      description: 'Worm infections and disease threats! Treat your cow before BCS drops.',
      startScores: { nutrition: 55, health: 45, water: 60 },
      allowedEvents: ['hunger', 'thirst', 'worm', 'vaccination'],
      winCondition: { type: 'surviveDay', days: 3 },
      failCondition: { bcsMin: 1.5 },
      goal: 'Survive 3 game-days',
      reward: { score: 400, xp: 300 }
    },
    {
      id: 4,
      name: 'Fix the Fat Cow',
      description: 'Your cow was overfed (BCS 4.5)! Reduce her condition back to ideal.',
      startScores: { nutrition: 95, health: 75, water: 90 },
      allowedEvents: ['hunger', 'thirst', 'worm', 'vaccination', 'overfeeding'],
      winCondition: { type: 'reduceBCS', value: 3.5 },
      failCondition: { bcsMax: 5.0 },
      goal: 'Reduce BCS to ≤ 3.5',
      reward: { score: 500, xp: 400 }
    }
  ]
};

// ============================================
// EVENTS DATABASE
// ============================================
const EVENTS = {
  hunger: {
    id: 'hunger', icon: '🌾', title: 'Hungry!',
    description: 'Your cow is hungry. She needs feed now!',
    cowState: 'hungry',
    correctActions: ['feed'],
    wrongActions:   ['water', 'deworm', 'vaccinate'],
    effects: {
      onCorrect: { nutrition: +28, message: '🌾 Well fed! +28 Nutrition' },
      onWrong:   { nutrition: -8,  message: '❌ That\'s not what she needs!' },
      onTimeout: { nutrition: -18, health: -5 }
    },
    tip: {
      icon: '🌾',
      title: 'Feeding & Body Condition Score',
      text: 'Proper nutrition is the #1 driver of BCS. Underfed cows rapidly lose body condition. Feed dairy cows a balanced ration of roughage and concentrates twice daily.',
      bcsImpact: '↑ BCS by ~0.3',
      fact: '💡 Fact: A dairy cow needs 3–4% of her body weight in dry matter every single day!'
    }
  },

  thirst: {
    id: 'thirst', icon: '💧', title: 'Thirsty!',
    description: 'Your cow is dehydrated. Fresh water required!',
    cowState: 'thirsty',
    correctActions: ['water'],
    wrongActions:   ['feed', 'deworm', 'vaccinate'],
    effects: {
      onCorrect: { water: +32, message: '💧 Refreshed! +32 Hydration' },
      onWrong:   { water: -8,  message: '❌ She needs water, not that!' },
      onTimeout: { water: -22, nutrition: -8 }
    },
    tip: {
      icon: '💧',
      title: 'Hydration & Milk Production',
      text: 'Cows drink 30–50 litres of water daily. Even mild dehydration cuts milk yield by 20% and speeds BCS loss. Always ensure clean, fresh water is freely available.',
      bcsImpact: '↑ BCS by ~0.2',
      fact: '💡 Fact: Water makes up 87% of milk — hydration is the single fastest lever for milk production!'
    }
  },

  worm: {
    id: 'worm', icon: '🪱', title: 'Worm Infection!',
    description: 'Worms spotted in dung! Treat immediately.',
    cowState: 'sick',
    correctActions: ['deworm'],
    wrongActions:   ['feed', 'water', 'vaccinate'],
    effects: {
      onCorrect: { health: +35, message: '💊 Dewormed! +35 Health' },
      onWrong:   { health: -12, message: '❌ She needs a deworming tablet!' },
      onTimeout: { health: -28, nutrition: -12 }
    },
    tip: {
      icon: '🪱',
      title: 'Internal Parasites & BCS',
      text: 'Worm infestations are a leading cause of poor BCS in cattle. Parasites steal nutrients, causing body condition loss even in well-fed cows. Deworm every 3–6 months.',
      bcsImpact: '↑ BCS by ~0.4',
      fact: '💡 Fact: A heavy worm burden can drop BCS by a full point in just 2–3 weeks!'
    }
  },

  vaccination: {
    id: 'vaccination', icon: '💉', title: 'Vaccination Due!',
    description: 'Vaccination schedule overdue. Protect your cow!',
    cowState: 'idle',
    correctActions: ['vaccinate'],
    wrongActions:   ['feed', 'water', 'deworm'],
    effects: {
      onCorrect: { health: +22, message: '💉 Vaccinated! +22 Health protection' },
      onWrong:   { health: -6,  message: '❌ She needs her vaccine!' },
      onTimeout: { health: -16 }
    },
    tip: {
      icon: '💉',
      title: 'Vaccination & Herd Health',
      text: 'Preventive vaccination protects against FMD, BRD, and clostridial diseases. A healthy, disease-free cow maintains better BCS and produces more milk. Prevention costs far less than treatment.',
      bcsImpact: '↑ BCS protection',
      fact: '💡 Fact: Vaccinated cows show 15–20% better productivity than unvaccinated herd-mates!'
    }
  },

  overfeeding: {
    id: 'overfeeding', icon: '⚖️', title: 'Overconditioned!',
    description: 'BCS too high! Exercise the cow to reduce condition.',
    cowState: 'fat',
    correctActions: ['exercise'],
    wrongActions:   ['feed'],
    effects: {
      onCorrect: { nutrition: -15, health: +5, message: '🏃 Exercised! Condition reducing...' },
      onWrong:   { nutrition: +12, message: '❌ Don\'t feed an overweight cow!' },
      onTimeout: { nutrition: +8 }
    },
    tip: {
      icon: '⚖️',
      title: 'Overconditioned Cows (BCS > 3.5)',
      text: 'Fat cows (BCS > 4) face serious risks: difficult calving, fatty liver disease, and ketosis. Overfeeding energy is just as harmful as underfeeding. Balance rations carefully based on production stage.',
      bcsImpact: '↓ BCS by ~0.3',
      fact: '💡 Fact: Overconditioned cows at calving have 3× higher risk of metabolic disease and reproductive failure!'
    }
  }
};

// ============================================
// GAME STATE
// ============================================
let state = {
  // Core scores (0–100)
  nutrition: 15,
  health:    35,
  water:     20,

  // Derived values
  bcs:  1.5,
  milk: 0,

  // Event engine
  currentEvent:     null,   // eventId string or null
  eventStartTime:   0,
  nextEventTimer:   null,
  eventTimeoutTimer: null,

  // Progress
  level:    1,
  score:    0,
  day:      1,
  xp:       0,
  streak:   0,

  // Timers (timestamps from performance.now)
  lastDecayTime:    0,
  dayStartTime:     0,
  levelStartTime:   0,
  maintainStart:    null,   // for maintainBCS condition
  maintainTimer:    0,

  // UI / control
  cowState:    'idle',
  gameRunning: false,
  isTipOpen:   false,
  isShaking:   false,
  currentLevel: null,
  levelDone:   false,

  rafId: null
};

// ============================================
// UTILITY
// ============================================
const clamp  = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const randBetween = (lo, hi) => Math.random() * (hi - lo) + lo;

// ============================================
// DERIVED CALCULATIONS
// ============================================
function calcBCS() {
  const w = (state.nutrition * 0.5) + (state.health * 0.3) + (state.water * 0.2);
  return clamp(1 + (w / 100) * 4, 1, 5);
}

function calcMilk() {
  const { bcs, health, nutrition, water } = state;
  const bcsFactor = Math.max(0, 1 - Math.abs(bcs - 3.25) * 0.55);
  const base = (health / 100) * (nutrition / 100) * (water / 100) * 30;
  return Math.round(base * bcsFactor * 10) / 10;
}

function getBCSCowState(bcs) {
  if (bcs < 1.8) return 'thin';
  if (bcs < 3.0) return 'thin';
  if (bcs <= 3.5) return 'healthy';
  if (bcs <= 4.2) return 'fat';
  return 'fat';
}

// ============================================
// INITIALISE
// ============================================
function initGame() {
  loadLevel(1);
  state.lastDecayTime = performance.now();
  state.dayStartTime  = performance.now();
  state.rafId = requestAnimationFrame(gameLoop);
}

function loadLevel(id) {
  const lvl = CONFIG.LEVELS.find(l => l.id === id);
  if (!lvl) return;

  state.currentLevel  = lvl;
  state.level         = id;
  state.nutrition     = lvl.startScores.nutrition;
  state.health        = lvl.startScores.health;
  state.water         = lvl.startScores.water;
  state.bcs           = calcBCS();
  state.milk          = calcMilk();
  state.currentEvent  = null;
  state.levelDone     = false;
  state.maintainStart = null;
  state.maintainTimer = 0;
  state.levelStartTime = performance.now();
  state.gameRunning   = false;   // paused until intro dismissed
  state.day           = (id === 1 ? 1 : state.day);

  clearTimers();
  clearActionHighlights();
  hideNeedBubble();
  updateUI();
  setCowState(getBCSCowState(state.bcs));
  showIntroOverlay(lvl);
}

// ============================================
// GAME LOOP
// ============================================
function gameLoop(ts) {
  if (state.gameRunning) {
    const dt = ts - state.lastDecayTime;
    if (dt >= 1000) {
      applyDecay();
      state.lastDecayTime = ts;
    }

    // Update derived
    state.bcs  = calcBCS();
    state.milk = calcMilk();

    // Day counter
    if (ts - state.dayStartTime >= CONFIG.DAY_MS) {
      state.day++;
      state.dayStartTime = ts;
    }

    // Maintain-BCS timer
    if (state.currentLevel && state.currentLevel.winCondition.type === 'maintainBCS') {
      const wc = state.currentLevel.winCondition;
      if (state.bcs >= wc.low && state.bcs <= wc.high) {
        if (!state.maintainStart) state.maintainStart = ts;
        state.maintainTimer = ts - state.maintainStart;
      } else {
        state.maintainStart = null;
        state.maintainTimer = 0;
      }
    }

    checkWinLose();
    updateUI();
  }

  state.rafId = requestAnimationFrame(gameLoop);
}

// ============================================
// STAT DECAY
// ============================================
function applyDecay() {
  let nd = CONFIG.DECAY.nutrition;
  let hd = CONFIG.DECAY.health;
  let wd = CONFIG.DECAY.water;

  // Active events accelerate related decay
  if (state.currentEvent === 'hunger')    nd *= 2.5;
  if (state.currentEvent === 'thirst')    wd *= 2.5;
  if (state.currentEvent === 'worm')      hd *= 3;
  if (state.currentEvent === 'overfeeding') nd = -0.5; // gaining while overfed

  state.nutrition = clamp(state.nutrition - nd, 0, 100);
  state.health    = clamp(state.health    - hd, 0, 100);
  state.water     = clamp(state.water     - wd, 0, 100);

  // Keep cow visually reflecting condition (unless event overrides)
  if (!state.currentEvent) {
    setCowState(getBCSCowState(state.bcs));
  }
}

// ============================================
// EVENT SYSTEM
// ============================================
function scheduleNextEvent() {
  clearTimeout(state.nextEventTimer);
  const delay = randBetween(CONFIG.EVENTS.MIN_DELAY, CONFIG.EVENTS.MAX_DELAY);
  state.nextEventTimer = setTimeout(() => {
    if (state.gameRunning && !state.currentEvent && !state.isTipOpen) {
      triggerRandomEvent();
    } else {
      scheduleNextEvent();
    }
  }, delay);
}

function triggerRandomEvent() {
  const lvl = state.currentLevel;
  if (!lvl) return;

  const pool = lvl.allowedEvents;
  // Weighted selection: prefer events matching low stats
  const weights = {};
  pool.forEach(id => { weights[id] = 1; });
  if (pool.includes('hunger')     && state.nutrition < 45) weights.hunger     = 4;
  if (pool.includes('thirst')     && state.water     < 35) weights.thirst     = 4;
  if (pool.includes('worm')       && state.health    < 50) weights.worm       = 3;
  if (pool.includes('overfeeding')&& state.bcs       > 4.0) weights.overfeeding = 4;

  const total = Object.values(weights).reduce((a,b) => a+b, 0);
  let r = Math.random() * total;
  let chosen = pool[0];
  for (const [id, w] of Object.entries(weights)) {
    r -= w; if (r <= 0) { chosen = id; break; }
  }
  triggerEvent(chosen);
}

function triggerEvent(id) {
  const ev = EVENTS[id];
  if (!ev) return;

  state.currentEvent   = id;
  state.eventStartTime = performance.now();

  showNeedBubble(ev.icon, ev.title);
  setCowState(ev.cowState);
  highlightActions(ev.correctActions);

  clearTimeout(state.eventTimeoutTimer);
  state.eventTimeoutTimer = setTimeout(() => {
    if (state.currentEvent === id) eventTimeout(id);
  }, CONFIG.EVENTS.TIMEOUT);
}

function eventTimeout(id) {
  const ev = EVENTS[id];
  applyEffects(ev.effects.onTimeout);
  state.streak = 0;
  clearEvent();
  showToast('⏰ Event missed! Stats dropped.', 'warning');
  showReaction('😔');
  scheduleNextEvent();
}

function clearEvent() {
  state.currentEvent = null;
  clearTimeout(state.eventTimeoutTimer);
  state.eventTimeoutTimer = null;
  hideNeedBubble();
  clearActionHighlights();
}

// ============================================
// PLAYER ACTIONS
// ============================================
function gameAction(actionId) {
  if (!state.gameRunning) return;
  if (state.isTipOpen)    return;

  const ev = state.currentEvent ? EVENTS[state.currentEvent] : null;

  if (ev) {
    if (ev.correctActions.includes(actionId)) {
      handleCorrect(ev, actionId);
    } else if (ev.wrongActions && ev.wrongActions.includes(actionId)) {
      handleWrong(ev, actionId);
    } else {
      handleNeutral(actionId);
    }
  } else {
    handleNoEvent(actionId);
  }
}

function handleCorrect(ev, actionId) {
  const elapsed = (performance.now() - state.eventStartTime) / 1000;
  applyEffects(ev.effects.onCorrect);

  let pts = 10;
  if (elapsed < 5) pts += 10;       // quick response
  if (state.streak >= 3) pts += 5;  // streak
  state.streak++;
  addScore(pts);

  clearEvent();
  showReaction('😊');
  spawnParticles(['⭐','✨','🌟'], 6);
  updateStreakBadge();

  // Show tip after brief delay
  setTimeout(() => showTip(ev.tip), 900);
  setTimeout(() => scheduleNextEvent(), 3200);
  setCowState(getBCSCowState(state.bcs));
}

function handleWrong(ev, actionId) {
  applyEffects(ev.effects.onWrong);
  addScore(-5);
  state.streak = 0;
  showReaction('😕');
  showToast(ev.effects.onWrong.message, 'error');
  shakeAction(actionId);
  updateStreakBadge();
}

function handleNeutral(actionId) {
  showToast('No effect right now — respond to the alert!', 'info');
}

function handleNoEvent(actionId) {
  const BENEFITS = {
    feed:      { nutrition: +8,  message: '🌾 Fed. +8 Nutrition' },
    water:     { water:     +10, message: '💧 Watered. +10 Hydration' },
    deworm:    { health:    +4,  message: '💊 Preventive deworming done.' },
    vaccinate: { health:    +4,  message: '💉 Preventive vaccination done.' },
    exercise:  { nutrition: state.nutrition > 75 ? -6 : 0, message: '🏃 Exercised! Good routine.' },
    groom:     { health:    +3,  message: '🪥 Groomed! Cow feels clean.' }
  };
  const eff = BENEFITS[actionId];
  if (eff) {
    applyEffects(eff);
    showToast(eff.message, 'success');
    showReaction('😊');
    addScore(2);
  }
}

function applyEffects(effects) {
  if (effects.nutrition !== undefined)
    state.nutrition = clamp(state.nutrition + effects.nutrition, 0, 100);
  if (effects.health !== undefined)
    state.health    = clamp(state.health    + effects.health,    0, 100);
  if (effects.water !== undefined)
    state.water     = clamp(state.water     + effects.water,     0, 100);
  state.bcs  = calcBCS();
  state.milk = calcMilk();
}

// ============================================
// WIN / LOSE CHECK
// ============================================
function checkWinLose() {
  if (state.levelDone) return;
  const lvl = state.currentLevel;
  const wc  = lvl.winCondition;
  const fc  = lvl.failCondition;

  // Win checks
  if (wc.type === 'reachBCS'   && state.bcs >= wc.value)           return levelComplete();
  if (wc.type === 'reduceBCS'  && state.bcs <= wc.value)           return levelComplete();
  if (wc.type === 'surviveDay' && state.day  > wc.days)            return levelComplete();
  if (wc.type === 'maintainBCS'&& state.maintainTimer >= wc.duration) return levelComplete();

  // Fail checks
  if (fc.bcsMin !== undefined && state.bcs <= fc.bcsMin) return triggerGameOver('💀 BCS dropped critically! Your cow collapsed.');
  if (fc.bcsMax !== undefined && state.bcs >= fc.bcsMax) return triggerGameOver('🐷 BCS too high! Cow developed metabolic disease.');
}

function levelComplete() {
  state.levelDone  = true;
  state.gameRunning = false;
  clearTimers();
  clearEvent();

  addScore(state.currentLevel.reward.score);
  state.xp += state.currentLevel.reward.xp;

  setCowState('happy');
  spawnParticles(['⭐','🌟','✨','🎉','🥛','🐄'], 12);

  setTimeout(() => showLevelCompleteOverlay(), 1800);
}

function triggerGameOver(reason) {
  state.levelDone  = true;
  state.gameRunning = false;
  clearTimers();
  clearEvent();
  setCowState('sick');
  setTimeout(() => showGameOverOverlay(reason), 1200);
}

function advanceLevel() {
  const next = state.level + 1;
  if (next <= CONFIG.LEVELS.length) {
    loadLevel(next);
  } else {
    showCompleteOverlay();
  }
}

function restartGame() {
  state.score  = 0;
  state.xp     = 0;
  state.streak = 0;
  state.day    = 1;
  closeAllOverlays();
  loadLevel(1);
}

// ============================================
// SCORE
// ============================================
function addScore(pts) {
  state.score += pts;
  floatScoreText(pts > 0 ? `+${pts}` : `${pts}`, pts > 0);
}

function floatScoreText(text, positive) {
  const el = document.getElementById('score-popup');
  el.textContent = text;
  el.className = `score-popup ${positive ? 'positive' : 'negative'}`;
  el.classList.remove('hidden');
  el.style.animation = 'none';
  el.offsetHeight; // reflow
  el.style.animation = 'scoreFloat 1.5s ease-out forwards';
  setTimeout(() => el.classList.add('hidden'), 1500);
}

// ============================================
// COW ANIMATION
// ============================================
function setCowState(name) {
  const svg = document.getElementById('cow-svg');
  if (!svg) return;
  const states = ['idle','hungry','thirsty','sick','happy','fat','thin','healthy'];
  states.forEach(s => svg.parentElement.classList.remove(`cow-${s}`));
  svg.parentElement.classList.add(`cow-${name}`);
  state.cowState = name;
}

function showReaction(emoji) {
  const el = document.getElementById('reaction-emoji');
  el.textContent = emoji;
  el.classList.remove('hidden', 'reaction-animate');
  void el.offsetWidth;
  el.classList.add('reaction-animate');
  setTimeout(() => el.classList.add('hidden'), 1600);
}

function spawnParticles(emojis, count) {
  const cont = document.getElementById('particles');
  for (let i = 0; i < count; i++) {
    setTimeout(() => {
      const p  = document.createElement('div');
      const angle = Math.random() * Math.PI * 2;
      const dist  = randBetween(50, 130);
      p.className    = 'particle';
      p.textContent  = emojis[Math.floor(Math.random() * emojis.length)];
      p.style.cssText = `
        left:50%; top:50%;
        font-size:${randBetween(16,28)}px;
        --tx:${Math.cos(angle)*dist}px;
        --ty:${Math.sin(angle)*dist}px;
      `;
      cont.appendChild(p);
      setTimeout(() => p.remove(), 1300);
    }, i * 90);
  }
}

function showNeedBubble(icon, text) {
  const b = document.getElementById('need-bubble');
  document.getElementById('need-icon').textContent = icon;
  document.getElementById('need-text').textContent = text;
  b.classList.remove('hidden');
  b.style.animation = 'none';
  void b.offsetWidth;
  b.style.animation = 'cardPop 0.3s cubic-bezier(0.34,1.56,0.64,1)';
}

function hideNeedBubble() {
  document.getElementById('need-bubble').classList.add('hidden');
}

function highlightActions(actions) {
  document.querySelectorAll('.action-btn').forEach(btn => {
    btn.classList.remove('btn-highlight', 'btn-wrong');
  });
  actions.forEach(id => {
    const btn = document.getElementById(`btn-${id}`);
    if (btn) btn.classList.add('btn-highlight');
  });
}

function clearActionHighlights() {
  document.querySelectorAll('.action-btn').forEach(btn =>
    btn.classList.remove('btn-highlight', 'btn-wrong')
  );
}

function shakeAction(actionId) {
  const btn = document.getElementById(`btn-${actionId}`);
  if (!btn) return;
  btn.classList.add('btn-wrong');
  setTimeout(() => btn.classList.remove('btn-wrong'), 400);
}

function updateStreakBadge() {
  const el = document.getElementById('streak-badge');
  if (!el) return;
  if (state.streak >= 3) {
    el.style.display = 'block';
    el.textContent = `🔥 x${state.streak} Streak!`;
  } else {
    el.style.display = 'none';
  }
}

// ============================================
// UI UPDATES
// ============================================
function updateUI() {
  // BCS bar
  const bcsPct = ((state.bcs - 1) / 4) * 100;
  const fill   = document.getElementById('bcs-fill');
  const ptr    = document.getElementById('bcs-pointer');
  if (fill) {
    fill.style.width = `${bcsPct}%`;
    if      (state.bcs < 2.5)  fill.style.background = 'linear-gradient(90deg,#ef5350,#ff7043)';
    else if (state.bcs < 3.0)  fill.style.background = 'linear-gradient(90deg,#ffb300,#ff8f00)';
    else if (state.bcs <= 3.5) fill.style.background = 'linear-gradient(90deg,#66bb6a,#2e7d32)';
    else if (state.bcs <= 4.0) fill.style.background = 'linear-gradient(90deg,#ffa726,#f57c00)';
    else                       fill.style.background = 'linear-gradient(90deg,#ef5350,#b71c1c)';
  }
  if (ptr) ptr.style.left = `calc(${bcsPct}% - 2px)`;

  const bcsValEl  = document.getElementById('bcs-value');
  const bcsStatus = document.getElementById('bcs-status');
  if (bcsValEl) bcsValEl.textContent = state.bcs.toFixed(1);
  if (bcsStatus) {
    if      (state.bcs < 2.0)  { bcsStatus.textContent = '⚠️ Critical — Very Thin!';      bcsStatus.style.color = '#c62828'; }
    else if (state.bcs < 3.0)  { bcsStatus.textContent = '↑ Below Ideal — Needs Feed';    bcsStatus.style.color = '#e65100'; }
    else if (state.bcs <= 3.5) { bcsStatus.textContent = '✅ Ideal BCS — Keep it up!';    bcsStatus.style.color = '#2e7d32'; }
    else if (state.bcs <= 4.0) { bcsStatus.textContent = '↓ Slightly High — Monitor';    bcsStatus.style.color = '#f57c00'; }
    else                       { bcsStatus.textContent = '⚠️ Overweight — Reduce Feed!'; bcsStatus.style.color = '#c62828'; }
  }

  // Stat bars
  const stats = ['nutrition','health','water'];
  stats.forEach(s => {
    const fill = document.getElementById(`${s}-fill`);
    const num  = document.getElementById(`${s}-value`);
    const val  = state[s];
    if (fill) {
      fill.style.width = `${val}%`;
      fill.style.background =
        val < 25 ? '#ef5350' :
        val < 50 ? '#ffa726' :
        'linear-gradient(90deg,#66bb6a,#2e7d32)';
    }
    if (num) num.textContent = Math.round(val);
  });

  // Header
  const lnEl = document.getElementById('level-num');
  const svEl = document.getElementById('score-val');
  const dnEl = document.getElementById('day-num');
  if (lnEl) lnEl.textContent = state.level;
  if (svEl) svEl.textContent = state.score;
  if (dnEl) dnEl.textContent = state.day;

  // Milk
  const mlEl = document.getElementById('milk-value');
  if (mlEl) mlEl.textContent = state.milk.toFixed(1);
}

// ============================================
// TIP SYSTEM
// ============================================
function showTip(tip) {
  if (!tip) return;
  state.isTipOpen  = true;
  state.gameRunning = false;

  document.getElementById('tip-icon').textContent        = tip.icon;
  document.getElementById('tip-title').textContent       = tip.title;
  document.getElementById('tip-text').textContent        = tip.text;
  document.getElementById('tip-bcs-impact').textContent  = `BCS Impact: ${tip.bcsImpact}`;
  document.getElementById('tip-fact').textContent        = tip.fact;

  document.getElementById('tip-overlay').classList.remove('hidden');
}

function closeTip() {
  state.isTipOpen   = false;
  state.gameRunning = true;
  document.getElementById('tip-overlay').classList.add('hidden');
}

// ============================================
// OVERLAY SCREENS
// ============================================
function showIntroOverlay(lvl) {
  const ov = document.getElementById('intro-overlay');
  document.getElementById('intro-level-badge').textContent = `LEVEL ${lvl.id}`;
  document.getElementById('intro-title').textContent       = lvl.name;
  document.getElementById('intro-desc').textContent        = lvl.description;
  document.getElementById('intro-goal').textContent        = lvl.goal;
  ov.classList.remove('hidden');
}

function startLevel() {
  document.getElementById('intro-overlay').classList.add('hidden');
  state.gameRunning = true;
  scheduleNextEvent();
}

function showLevelCompleteOverlay() {
  const ov = document.getElementById('levelup-overlay');
  document.getElementById('levelup-title').textContent = `Level ${state.level} Complete! 🎉`;
  document.getElementById('levelup-bcs').textContent   = `BCS: ${state.bcs.toFixed(1)}`;
  document.getElementById('levelup-milk').textContent  = `${state.milk.toFixed(1)} L/day`;
  document.getElementById('levelup-score').textContent = `Score: ${state.score} pts`;

  const msgs = [
    'Excellent cow care! She\'s thriving!',
    'Outstanding! Your herd management skills are growing!',
    'Brilliant! Disease handled like a pro farmer!',
    'Champion! You reversed overconditioning perfectly!'
  ];
  document.getElementById('levelup-msg').textContent = msgs[(state.level - 1)] || 'Well done!';
  ov.classList.remove('hidden');
}

function closeLevelUp() {
  document.getElementById('levelup-overlay').classList.add('hidden');
  advanceLevel();
}

function showGameOverOverlay(reason) {
  const ov = document.getElementById('gameover-overlay');
  document.getElementById('gameover-reason').textContent = reason;
  document.getElementById('gameover-bcs').textContent    = state.bcs.toFixed(1);
  document.getElementById('gameover-score').textContent  = state.score;

  // Show a relevant learning tip in game over screen
  const tips = {
    hunger:    'Keep nutrition above 50 to maintain BCS.',
    thirst:    'Water is critical — check it every few seconds!',
    worm:      'Watch for worm events and deworm quickly.',
    overfeeding: 'Balance feed — BCS above 4 causes disease.'
  };
  const tipText = tips[state.currentEvent] || 'Respond to cow alerts quickly before stats drop too low.';
  document.getElementById('gameover-tip').textContent = `💡 Tip: ${tipText}`;
  ov.classList.remove('hidden');
}

function showCompleteOverlay() {
  const ov = document.getElementById('complete-overlay');
  document.getElementById('complete-score').textContent = state.score;
  document.getElementById('complete-milk').textContent  = state.milk.toFixed(1);
  ov.classList.remove('hidden');
}

function closeAllOverlays() {
  document.querySelectorAll('.overlay').forEach(o => o.classList.add('hidden'));
}

// ============================================
// TOAST NOTIFICATIONS
// ============================================
function showToast(msg, type = 'info') {
  const cont  = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.textContent = msg;
  cont.appendChild(toast);
  requestAnimationFrame(() => {
    requestAnimationFrame(() => toast.classList.add('toast-show'));
  });
  setTimeout(() => {
    toast.classList.remove('toast-show');
    setTimeout(() => toast.remove(), 400);
  }, 2500);
}

// ============================================
// UTILITY / CLEANUP
// ============================================
function clearTimers() {
  clearTimeout(state.nextEventTimer);
  clearTimeout(state.eventTimeoutTimer);
  state.nextEventTimer    = null;
  state.eventTimeoutTimer = null;
}

// ============================================
// STREAK BADGE (add dynamically if missing)
// ============================================
(function ensureStreakBadge() {
  if (!document.getElementById('streak-badge')) {
    const el = document.createElement('div');
    el.id = 'streak-badge';
    el.style.display = 'none';
    document.getElementById('header').appendChild(el);
  }
})();

// ============================================
// BOOT
// ============================================
document.addEventListener('DOMContentLoaded', initGame);
