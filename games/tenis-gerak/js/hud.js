// hud.js - DOM/CSS HUD & Screen controller for Tenis Gerak (frame-safe, zero external dependencies).

const SCREEN_IDS = ['scr-title', 'scr-menu', 'scr-calib', 'scr-result', 'scr-pause'];
const RING_CIRCUMFERENCE = 2 * Math.PI * 88;

const CALIB_STAGE_TITLES = {
  stand: 'Berdiri di tengah',
  back: 'Mundur sampai badan atas terlihat',
  raise: 'Angkat tangan untuk mulai!',
  hold: 'Tahan...',
  done: 'Siap!',
};

const CALIB_DEFAULT_HINTS = {
  stand: 'Posisikan badan di garis tengah kotak kamera',
  back: 'Mundur perlahan agar kepala, bahu, dan lengan terlihat jelas',
  raise: 'Angkat tangan raketmu tinggi-tinggi ke atas',
  hold: 'Pertahankan posisi tangan sampai lingkaran penuh',
  done: 'Posisi bagus! Bersiap memukul bola',
};

const PIP_STATUS_MAP = {
  ok: { cls: 'pip-badge--ok', text: 'Terdeteksi' },
  lost: { cls: 'pip-badge--lost', text: 'Mundur sedikit' },
  noCam: { cls: 'pip-badge--nocam', text: 'Tidak terlihat' },
};

const TOAST_ICONS = {
  good: '<svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="9" fill="#5ee07a"/><path d="M5.5 10.3l3 3 6-6.3" fill="none" stroke="#0b1624" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  info: '<svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="9" fill="#3aa0ff"/><rect x="8.8" y="8.6" width="2.4" height="6.2" rx="1.1" fill="#0b1624"/><circle cx="10" cy="5.8" r="1.4" fill="#0b1624"/></svg>',
  warn: '<svg viewBox="0 0 20 20"><path d="M10 2.2l8.4 14.8a1.2 1.2 0 0 1-1 1.8H2.6a1.2 1.2 0 0 1-1-1.8L10 2.2Z" fill="#ffe066"/><rect x="8.9" y="7.2" width="2.2" height="5.4" rx="1.1" fill="#0b1624"/><circle cx="10" cy="15.1" r="1.3" fill="#0b1624"/></svg>',
};

const RESULT_ICONS = {
  win: '<svg viewBox="0 0 36 36"><path d="M10 7h16v6a8 8 0 0 1-16 0V7Z" fill="currentColor"/><path d="M10 9H6a3 3 0 0 0 0 6h4M26 9h4a3 3 0 0 1 0 6h-4" fill="none" stroke="currentColor" stroke-width="2.6"/><rect x="15.5" y="21" width="5" height="5" fill="currentColor"/><rect x="11" y="26" width="14" height="3.5" rx="1.5" fill="currentColor"/></svg>',
  lose: '<svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="12" fill="none" stroke="currentColor" stroke-width="3"/><path d="M10.5 10.5C16 15,16 21,10.5 25.5M25.5 10.5C20 15,20 21,25.5 25.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
};

const CONFETTI_COLORS = ['#5ee07a', '#ffe066', '#3aa0ff', '#ff8a3a', '#ffffff'];

const el = (id) => document.getElementById(id);

const dom = {
  hud: el('hud'),
  splitDivider: el('split-divider'),
  scoreboard: el('hud-scoreboard'),
  name0: el('score-name-0'),
  name1: el('score-name-1'),
  serve0: el('score-serve-0'),
  serve1: el('score-serve-1'),
  game0: el('score-game-0'),
  game1: el('score-game-1'),
  point0: el('score-point-0'),
  point1: el('score-point-1'),
  scoreStatus: el('score-status'),
  pipWrap: el('pip-wrap'),
  pipCanvas: el('pip'),
  pipLabel1: el('pip-label-1'),
  pipStatus: el('pip-status'),
  pipStatusText: el('pip-status-text'),
  pip2Wrap: el('pip2-wrap'),
  pipCanvas2: el('pip2'),
  powerWidget: el('hud-power'),
  powerLabel: el('power-label'),
  powerFill: el('power-fill'),
  powerHand: el('power-hand'),
  btnPause: el('btn-pause'),
  btnSound: el('btn-sound'),
  bigMsg: el('hud-big-msg'),
  ovToast: el('ov-toast'),
  toastBox: el('toast-box'),
  toastIcon: el('toast-icon'),
  toastText: el('toast-text'),
  calibCard: document.querySelector('#scr-calib .calib-card'),
  calibRing: el('calib-ring'),
  calibArmRaise: el('calib-arm-raise'),
  calibHandRaise: el('calib-hand-raise'),
  calibStageText: el('calib-stage-text'),
  calibHintText: el('calib-hint-text'),
  scrResult: el('scr-result'),
  confettiLayer: el('confetti-layer'),
  resultBadge: el('result-badge'),
  resultHeading: el('result-heading'),
  resultScore: el('result-score'),
  statPukulan: el('stat-pukulan'),
  statAce: el('stat-ace'),
  statRally: el('stat-rally'),
};

const listeners = new Map();

const state = {
  activeScreen: 'scr-title',
  difficulty: 'easy',
  hand: 'right',
  mode: '1p',
  muted: false,
  pipVisible: true,
  pipStatus: 'ok',
  split: false,
  power: 0,
  powerHidden: false,
  powerLabel: 'KUAT',
  scoreInitialized: false,
  score: {
    p0: 'KAMU',
    p1: 'LAWAN',
    g0: '0',
    g1: '0',
    pt0: '0',
    pt1: '0',
    server: 0,
    setTarget: 3,
    status: '',
  },
  calib: {
    stage: '',
    hint: null,
    progress: -1,
  },
  result: {
    win: null,
    score: '',
    pukulan: null,
    ace: null,
    rataRally: null,
  },
  toastTimer: 0,
  toastKey: '',
  bigMsgTimer: 0,
  bigMsgKey: '',
};

function normalizeScreenId(id) {
  if (!id || id === 'play' || id === 'none') return null;
  const full = id.startsWith('scr-') ? id : `scr-${id}`;
  return SCREEN_IDS.includes(full) ? full : null;
}

function triggerPointPop(cell) {
  if (!cell) return;
  if (typeof cell.animate === 'function') {
    cell.animate(
      [
        { transform: 'scale(1)' },
        { transform: 'scale(1.25)' },
        { transform: 'scale(1)' },
      ],
      { duration: 150, easing: 'ease-out' }
    );
  } else {
    cell.classList.remove('is-popping');
    void cell.offsetWidth;
    cell.classList.add('is-popping');
  }
}

function buildConfettiOnce() {
  if (!dom.confettiLayer || dom.confettiLayer.childElementCount > 0) return;
  const frag = document.createDocumentFragment();
  for (let i = 0; i < 40; i++) {
    const piece = document.createElement('span');
    piece.className = 'confetti-piece';
    const x = ((i * 2.5 + (i % 3) * 0.9) % 98) + 1;
    const dur = 2200 + (i % 7) * 260;
    const delay = -((i * 173) % dur);
    const drift = ((i % 2 === 0 ? 1 : -1) * (12 + (i % 5) * 7));
    const w = 8 + (i % 4) * 2;
    const h = 13 + (i % 3) * 4;
    const color = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
    piece.style.setProperty('--x', `${x.toFixed(1)}%`);
    piece.style.setProperty('--dur', `${dur}ms`);
    piece.style.setProperty('--delay', `${delay}ms`);
    piece.style.setProperty('--drift', `${drift}px`);
    piece.style.setProperty('--w', `${w}px`);
    piece.style.setProperty('--h', `${h}px`);
    piece.style.setProperty('--c', color);
    frag.appendChild(piece);
  }
  dom.confettiLayer.appendChild(frag);
}

function syncPipVisibility() {
  if (dom.pipWrap) {
    dom.pipWrap.classList.toggle('is-hidden', !state.pipVisible);
  }
  if (dom.pip2Wrap) {
    dom.pip2Wrap.classList.toggle('is-hidden', !(state.pipVisible && state.split));
  }
}

function setDifficultyUI(diff) {
  const valid = diff === 'medium' || diff === 'hard' ? diff : 'easy';
  state.difficulty = valid;
  document.querySelectorAll('#scr-menu [data-difficulty]').forEach((btn) => {
    const active = btn.dataset.difficulty === valid;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
}

function setModeUI(mode) {
  const valid = mode === '2p' ? '2p' : '1p';
  state.mode = valid;
  document.querySelectorAll('#scr-menu [data-mode]').forEach((btn) => {
    const active = btn.dataset.mode === valid;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
}

export const hud = {
  pipCanvas: dom.pipCanvas,
  pipCanvas2: dom.pipCanvas2,

  on(eventName, fn) {
    if (typeof fn !== 'function') return () => {};
    let set = listeners.get(eventName);
    if (!set) {
      set = new Set();
      listeners.set(eventName, set);
    }
    set.add(fn);
    return () => hud.off(eventName, fn);
  },

  off(eventName, fn) {
    const set = listeners.get(eventName);
    if (set) set.delete(fn);
  },

  emit(eventName, payload) {
    const set = listeners.get(eventName);
    if (!set) return;
    for (const fn of [...set]) {
      fn(payload);
    }
  },

  setScore(data = {}) {
    const players = Array.isArray(data.players) ? data.players : ['KAMU', 'LAWAN'];
    const games = Array.isArray(data.games) ? data.games : [0, 0];
    const points = Array.isArray(data.points) ? data.points : ['0', '0'];
    const server = data.server === 1 ? 1 : data.server === 0 ? 0 : -1;
    const setTarget = typeof data.setTarget === 'number' ? data.setTarget : 3;
    const status = typeof data.status === 'string' ? data.status.trim() : '';

    const p0 = String(players[0] ?? 'KAMU');
    const p1 = String(players[1] ?? 'LAWAN');
    const g0 = String(games[0] ?? 0);
    const g1 = String(games[1] ?? 0);
    const pt0 = String(points[0] ?? '0');
    const pt1 = String(points[1] ?? '0');

    const prev = state.score;
    const hadInit = state.scoreInitialized;
    state.scoreInitialized = true;

    if (p0 !== prev.p0) {
      prev.p0 = p0;
      if (dom.name0) dom.name0.textContent = p0;
    }
    if (p1 !== prev.p1) {
      prev.p1 = p1;
      if (dom.name1) dom.name1.textContent = p1;
    }
    if (g0 !== prev.g0) {
      prev.g0 = g0;
      if (dom.game0) dom.game0.textContent = g0;
    }
    if (g1 !== prev.g1) {
      prev.g1 = g1;
      if (dom.game1) dom.game1.textContent = g1;
    }
    if (pt0 !== prev.pt0) {
      prev.pt0 = pt0;
      if (dom.point0) {
        dom.point0.textContent = pt0;
        if (hadInit) triggerPointPop(dom.point0);
      }
    }
    if (pt1 !== prev.pt1) {
      prev.pt1 = pt1;
      if (dom.point1) {
        dom.point1.textContent = pt1;
        if (hadInit) triggerPointPop(dom.point1);
      }
    }
    if (server !== prev.server) {
      prev.server = server;
      if (dom.serve0) dom.serve0.classList.toggle('is-serving', server === 0);
      if (dom.serve1) dom.serve1.classList.toggle('is-serving', server === 1);
    }
    if (setTarget !== prev.setTarget) {
      prev.setTarget = setTarget;
      if (dom.scoreboard) dom.scoreboard.dataset.setTarget = String(setTarget);
    }
    if (status !== prev.status) {
      prev.status = status;
      if (dom.scoreStatus) {
        dom.scoreStatus.textContent = status;
        dom.scoreStatus.classList.toggle('is-empty', status.length === 0);
      }
    }
  },

  setSwingPower(p, label) {
    if (typeof label === 'string' && label.length > 0 && label !== state.powerLabel) {
      state.powerLabel = label;
      if (dom.powerLabel) dom.powerLabel.textContent = label;
    }

    if (p === null || p === undefined || Number.isNaN(p)) {
      if (!state.powerHidden) {
        state.powerHidden = true;
        if (dom.powerWidget) dom.powerWidget.classList.add('is-hidden');
      }
      return;
    }

    if (state.powerHidden) {
      state.powerHidden = false;
      if (dom.powerWidget) dom.powerWidget.classList.remove('is-hidden');
    }

    const clamped = Math.max(0, Math.min(1, Number(p)));
    const rounded = Math.round(clamped * 1000) / 1000;
    if (Math.abs(rounded - state.power) < 0.001) return;
    state.power = rounded;

    if (dom.powerFill) {
      dom.powerFill.style.setProperty('--power', String(rounded));
    }
    if (dom.powerWidget) {
      dom.powerWidget.setAttribute('aria-valuenow', String(Math.round(rounded * 100)));
    }
  },

  setHandedness(hand) {
    const valid = hand === 'left' ? 'left' : 'right';
    if (valid === state.hand && dom.powerHand?.dataset.hand === valid) return;
    state.hand = valid;

    if (dom.powerHand) {
      dom.powerHand.dataset.hand = valid;
      dom.powerHand.setAttribute('aria-label', valid === 'left' ? 'Tangan kiri' : 'Tangan kanan');
    }
    if (dom.calibCard) {
      dom.calibCard.dataset.hand = valid;
    }
    document.querySelectorAll('#scr-menu [data-hand]').forEach((btn) => {
      const active = btn.dataset.hand === valid;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  },

  toast(text, ms = 1400, kind = 'info') {
    if (!dom.toastBox || !dom.toastText) return;
    const cleanText = String(text ?? '').trim();
    if (!cleanText) {
      dom.toastBox.classList.add('is-hidden');
      state.toastKey = '';
      return;
    }

    const validKind = kind === 'good' || kind === 'warn' ? kind : 'info';
    const key = `${validKind}:${cleanText}`;
    if (key !== state.toastKey) {
      state.toastKey = key;
      dom.toastBox.dataset.kind = validKind;
      dom.toastText.textContent = cleanText;
      if (dom.toastIcon) dom.toastIcon.innerHTML = TOAST_ICONS[validKind];
    }
    dom.toastBox.classList.remove('is-hidden');

    if (state.toastTimer) clearTimeout(state.toastTimer);
    if (ms > 0 && Number.isFinite(ms)) {
      state.toastTimer = window.setTimeout(() => {
        dom.toastBox.classList.add('is-hidden');
        state.toastKey = '';
        state.toastTimer = 0;
      }, ms);
    }
  },

  bigMessage(text, ms = 900) {
    if (!dom.bigMsg) return;
    const cleanText = String(text ?? '').trim();
    if (!cleanText) {
      dom.bigMsg.classList.add('is-hidden');
      state.bigMsgKey = '';
      return;
    }

    const upper = cleanText.toUpperCase();
    let tone = 'accent';
    if (upper.includes('FAULT') || upper.includes('OUT') || upper.includes('NET')) {
      tone = 'warn';
    } else if (upper.includes('ACE') || upper.includes('MENANG') || upper.includes('MASUK')) {
      tone = 'good';
    }

    if (cleanText !== state.bigMsgKey) {
      state.bigMsgKey = cleanText;
      dom.bigMsg.textContent = cleanText;
      dom.bigMsg.dataset.tone = tone;
    }
    dom.bigMsg.classList.remove('is-hidden');

    if (state.bigMsgTimer) clearTimeout(state.bigMsgTimer);
    if (ms > 0 && Number.isFinite(ms)) {
      state.bigMsgTimer = window.setTimeout(() => {
        dom.bigMsg.classList.add('is-hidden');
        state.bigMsgKey = '';
        state.bigMsgTimer = 0;
      }, ms);
    }
  },

  setPipVisible(visible) {
    const next = Boolean(visible);
    if (next === state.pipVisible) return;
    state.pipVisible = next;
    syncPipVisibility();
  },

  setPipStatus(status) {
    const key = status === 'lost' || status === 'noCam' ? status : 'ok';
    if (key === state.pipStatus) return;
    state.pipStatus = key;

    const info = PIP_STATUS_MAP[key];
    if (dom.pipStatus) {
      dom.pipStatus.classList.remove('pip-badge--ok', 'pip-badge--lost', 'pip-badge--nocam');
      dom.pipStatus.classList.add(info.cls);
    }
    if (dom.pipStatusText) {
      dom.pipStatusText.textContent = info.text;
    }
  },

  setSplitDivider(enabled) {
    const next = Boolean(enabled);
    if (next === state.split) return;
    state.split = next;

    if (dom.hud) dom.hud.dataset.split = next ? 'true' : 'false';
    if (dom.splitDivider) dom.splitDivider.classList.toggle('is-hidden', !next);
    if (dom.pipLabel1) dom.pipLabel1.textContent = next ? 'KAMERA 1' : 'KAMERA';
    syncPipVisibility();
  },

  showScreen(id) {
    const target = normalizeScreenId(id);
    if (target === state.activeScreen) return;
    state.activeScreen = target;

    document.body.dataset.activeScreen = target || 'play';

    for (const scrId of SCREEN_IDS) {
      const node = el(scrId);
      if (!node) continue;
      const isTarget = scrId === target;
      if (isTarget) {
        node.hidden = false;
        node.inert = false;
        node.classList.add('is-active');
      } else {
        node.inert = true;
        node.classList.remove('is-active');
      }
    }

    const controls = document.querySelector('.hud-controls');
    if (controls) {
      controls.inert = Boolean(target);
    }
  },

  setCalibration(opts = {}) {
    const stage = CALIB_STAGE_TITLES[opts.stage] ? opts.stage : 'stand';
    const rawProgress = stage === 'done' && opts.progress === undefined ? 1 : Number(opts.progress ?? 0);
    const progress = Math.max(0, Math.min(1, Number.isFinite(rawProgress) ? rawProgress : 0));
    const hint = opts.hint === undefined ? CALIB_DEFAULT_HINTS[stage] : String(opts.hint);

    if (stage !== state.calib.stage) {
      state.calib.stage = stage;
      if (dom.calibCard) dom.calibCard.dataset.stage = stage;
      if (dom.calibStageText) dom.calibStageText.textContent = CALIB_STAGE_TITLES[stage];

      const highRaise = stage === 'raise' || stage === 'hold' || stage === 'done';
      if (dom.calibArmRaise) {
        dom.calibArmRaise.setAttribute('d', highRaise ? 'M129 107 L154 56' : 'M129 107 L154 82');
      }
      if (dom.calibHandRaise) {
        dom.calibHandRaise.setAttribute('cx', '156');
        dom.calibHandRaise.setAttribute('cy', highRaise ? '52' : '79');
      }
    }

    if (hint !== state.calib.hint) {
      state.calib.hint = hint;
      if (dom.calibHintText) {
        dom.calibHintText.textContent = hint;
        dom.calibHintText.hidden = hint.length === 0;
      }
    }

    const roundedProg = Math.round(progress * 1000) / 1000;
    if (Math.abs(roundedProg - state.calib.progress) >= 0.001) {
      state.calib.progress = roundedProg;
      if (dom.calibRing) {
        const offset = RING_CIRCUMFERENCE * (1 - roundedProg);
        dom.calibRing.setAttribute('stroke-dashoffset', offset.toFixed(2));
      }
    }
  },

  setResult(opts = {}) {
    buildConfettiOnce();
    const win = Boolean(opts.win);
    const rawScore = String(opts.score ?? '0 - 0').trim();
    const formattedScore = rawScore.replace(/\s*-\s*/, ' - ');
    const stats = opts.stats || {};
    const pukulan = String(stats.pukulan ?? 0);
    const ace = String(stats.ace ?? 0);
    const rataRally = String(stats.rataRally ?? 0);

    if (win !== state.result.win) {
      state.result.win = win;
      if (dom.scrResult) dom.scrResult.dataset.result = win ? 'win' : 'lose';
      if (dom.resultHeading) dom.resultHeading.textContent = win ? 'KAMU MENANG!' : 'Ayo coba lagi!';
      if (dom.resultBadge) dom.resultBadge.innerHTML = win ? RESULT_ICONS.win : RESULT_ICONS.lose;
    }
    if (formattedScore !== state.result.score) {
      state.result.score = formattedScore;
      if (dom.resultScore) dom.resultScore.textContent = formattedScore;
    }
    if (pukulan !== state.result.pukulan) {
      state.result.pukulan = pukulan;
      if (dom.statPukulan) dom.statPukulan.textContent = pukulan;
    }
    if (ace !== state.result.ace) {
      state.result.ace = ace;
      if (dom.statAce) dom.statAce.textContent = ace;
    }
    if (rataRally !== state.result.rataRally) {
      state.result.rataRally = rataRally;
      if (dom.statRally) dom.statRally.textContent = rataRally;
    }
  },

  setDifficulty(diff) {
    setDifficultyUI(diff);
  },

  setMode(mode) {
    setModeUI(mode);
  },

  setMuted(muted) {
    state.muted = Boolean(muted);
    if (dom.btnSound) {
      dom.btnSound.setAttribute('aria-pressed', state.muted ? 'false' : 'true');
      dom.btnSound.setAttribute(
        'aria-label',
        state.muted ? 'Suara mati, klik untuk nyalakan' : 'Suara aktif, klik untuk bisukan'
      );
    }
  },

  get isMuted() {
    return state.muted;
  },

  getState() {
    return {
      activeScreen: state.activeScreen,
      difficulty: state.difficulty,
      hand: state.hand,
      mode: state.mode,
      muted: state.muted,
      split: state.split,
    };
  },

  checkSafeArea() {
    const root = el('viewport-root') || document.documentElement;
    const rootRect = root.getBoundingClientRect();
    const w = rootRect.width || window.innerWidth;
    const h = rootRect.height || window.innerHeight;
    const safe = {
      left: rootRect.left + w * 0.2,
      right: rootRect.left + w * 0.8,
      top: rootRect.top + h * 0.15,
      bottom: rootRect.top + h * 0.85,
    };

    const targets = [
      ['scoreboard', dom.scoreboard],
      ['pip', dom.pipWrap],
      ['power', dom.powerWidget],
    ];

    const violations = [];
    for (const [name, node] of targets) {
      if (!node) continue;
      const r = node.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const overlaps =
        r.left < safe.right &&
        r.right > safe.left &&
        r.top < safe.bottom &&
        r.bottom > safe.top;
      if (overlaps) {
        violations.push({ name, rect: r });
      }
    }

    return { ok: violations.length === 0, safe, violations };
  },
};

function bindEvents() {
  buildConfettiOnce();

  el('btn-start-camera')?.addEventListener('click', () => {
    hud.emit('start-camera');
  });

  el('btn-start-nocam')?.addEventListener('click', () => {
    hud.emit('start-nocamera');
  });

  document.querySelectorAll('#scr-menu [data-difficulty]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const diff = btn.dataset.difficulty || 'easy';
      setDifficultyUI(diff);
      hud.emit('difficulty', state.difficulty);
    });
  });

  document.querySelectorAll('#scr-menu [data-hand]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const hand = btn.dataset.hand === 'left' ? 'left' : 'right';
      hud.setHandedness(hand);
      hud.emit('hand', state.hand);
    });
  });

  document.querySelectorAll('#scr-menu [data-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.mode === '2p' ? '2p' : '1p';
      setModeUI(mode);
      hud.emit('mode', state.mode);
    });
  });

  el('btn-menu-play')?.addEventListener('click', () => {
    const payload = { difficulty: state.difficulty, hand: state.hand, mode: state.mode };
    if (listeners.get('play')?.size) {
      hud.emit('play', payload);
    } else if (listeners.get('start')?.size) {
      hud.emit('start', payload);
    } else {
      hud.emit('restart', payload);
    }
  });

  el('btn-calib-skip')?.addEventListener('click', () => {
    hud.emit('calib-done');
  });

  el('btn-calib-nocam')?.addEventListener('click', () => {
    hud.emit('start-nocamera');
  });

  el('btn-result-again')?.addEventListener('click', () => {
    hud.emit('restart');
  });

  el('btn-result-menu')?.addEventListener('click', () => {
    hud.emit('menu');
  });

  el('btn-pause-resume')?.addEventListener('click', () => {
    hud.showScreen(null);
    hud.emit('resume');
  });

  el('btn-pause-menu')?.addEventListener('click', () => {
    hud.emit('menu');
  });

  dom.btnPause?.addEventListener('click', () => {
    hud.showScreen('scr-pause');
    hud.emit('pause');
  });

  dom.btnSound?.addEventListener('click', () => {
    hud.setMuted(!state.muted);
    hud.emit('sound', !state.muted);
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (state.activeScreen === null) {
        hud.showScreen('scr-pause');
        hud.emit('pause');
      } else if (state.activeScreen === 'scr-pause') {
        hud.showScreen(null);
        hud.emit('resume');
      }
    }
  });
}

bindEvents();
