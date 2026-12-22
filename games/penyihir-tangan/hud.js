// hud.js - semua yang digambar di atas dunia: bar, slot sihir, angka damage, panah ancaman, gambar pose tangan, kursor tangan.
import { synthHand } from './synth.js';
import { MOVES_INFO, ORDER } from './waves.js';
const $ = (id) => document.getElementById(id);
const FIST = { index: false, middle: false, ring: false, pinky: false }, POINT = { middle: false, ring: false, pinky: false };
export const HUE = { wind: '#4fd79a', punch: '#f0c9a0', spear: '#ffd23a', ball: '#ff8a3a', frost: '#7fdcff', sun: '#ffb02e', cleave: '#dfe9ff', walk: '#9ad86a', look: '#9ad86a' };
// tiap gerakan = dua langkah gambar (siapkan → lepaskan)
const R = (o = {}) => synthHand({ side: 'right', ...o }).img, L = (o = {}) => synthHand({ side: 'left', ...o }).img;
const PAIRS = {
  wind: () => [R({ pinch: 'wind' }), R()], sun: () => [R({ pinch: 'sun' }), R()], frost: () => [R({ pinch: 'frost' }), R()], spear: () => [R({ ext: FIST }), R()], punch: () => [R({ ext: FIST }), R({ ext: FIST })],
  ball: () => [R({ palmToCamera: false, tilt: 62 }), R({ ext: FIST })], cleave: () => [R({ ext: POINT }), R({ pinch: 'wind', ext: POINT })], walk: () => [L(), L({ ext: FIST })],
};
const cache = {}; const pair = (k) => (cache[k] = cache[k] || (PAIRS[k] || PAIRS.wind)());
const BN = [[0, 1], [1, 2], [2, 3], [3, 4], [5, 6], [6, 7], [7, 8], [9, 10], [10, 11], [11, 12], [13, 14], [14, 15], [15, 16], [17, 18], [18, 19], [19, 20]];
/** Gambar tangan bergaya sarung tangan dari 21 landmark, dipaskan ke kanvas. */
export function drawHand(cv, key, step = 0, dim = false) {
  const c = cv.getContext('2d'), W = cv.width, H = cv.height, src = pair(key)[step], mx = src.reduce((q, p) => q + p.x / 21, 0), lm = src.map((p) => ({ x: mx + (p.x - mx) * 1.6, y: p.y })); c.clearRect(0, 0, W, H);
  const ref = 0.29, k = (H * 0.74) / ref * (key === 'punch' && step ? 1.22 : 1), xs = lm.map((p) => 1 - p.x), ys = lm.map((p) => p.y), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const P = lm.map((p) => [W / 2 + (1 - p.x - cx) * k, H / 2 + (p.y - cy) * k]), skin = dim ? '#8d938a' : '#f3cfa6', line = dim ? '#4c544d' : '#7a4a2c', w = H * 0.085;
  const path = () => { c.beginPath(); for (const [a, b] of BN) { c.moveTo(...P[a]); c.lineTo(...P[b]); } }, palm = () => { c.beginPath(); [0, 1, 5, 9, 13, 17].forEach((i, n) => (n ? c.lineTo(...P[i]) : c.moveTo(...P[i]))); c.closePath(); };
  c.lineCap = c.lineJoin = 'round'; c.strokeStyle = c.fillStyle = line; c.lineWidth = w + H * 0.04; path(); c.stroke(); palm(); c.stroke(); c.fill();
  c.strokeStyle = c.fillStyle = skin; c.lineWidth = w; path(); c.stroke(); palm(); c.stroke(); c.fill();
  c.strokeStyle = line; c.globalAlpha = 0.35; c.lineWidth = Math.max(1, H * 0.018); c.beginPath(); for (const [a, b] of [[5, 6], [9, 10], [13, 14], [17, 18]]) { c.moveTo(...P[a]); c.lineTo(...P[b]); } c.stroke(); c.globalAlpha = 1;
  if (!dim && key !== 'walk') { const tip = { wind: [4, 8], sun: [4, 12, 16], frost: [4, 20], cleave: step ? [4, 8] : [8], ball: step ? [9] : [9], spear: [9], punch: [9] }[key]; if (tip && (step === 0 || key === 'cleave' || key === 'ball')) { const x = tip.reduce((s, i) => s + P[i][0], 0) / tip.length, y = tip.reduce((s, i) => s + P[i][1], 0) / tip.length - (key === 'ball' && !step ? H * 0.16 : 0), r = H * (key === 'ball' ? 0.2 : 0.17), g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, '#fff'); g.addColorStop(0.35, HUE[key]); g.addColorStop(1, HUE[key] + '00'); c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); } }
}

export function createHud() {
  const el = {}; for (const id of ['hud', 'hp', 'hpLag', 'hpNum', 'mana', 'manaBox', 'score', 'comboBox', 'combo', 'comboBar', 'waveName', 'left', 'bossBox', 'boss', 'bossLag', 'spell', 'cross', 'hurt', 'low', 'toast', 'toastSub', 'slots', 'arrows', 'nums', 'lesson', 'lessonHand', 'lessonName', 'lessonHow', 'lessonTip', 'lessonDots', 'cursor', 'camWarn']) el[id] = $(id);
  const slots = {}; for (const k of ORDER) { const b = document.createElement('button'); b.type = 'button'; b.className = 'slot'; b.dataset.k = k; b.style.setProperty('--c', HUE[k]); b.setAttribute('aria-label', MOVES_INFO[k].name); b.innerHTML = `<canvas width="88" height="88"></canvas><i></i><span class="nm">${MOVES_INFO[k].name}</span><span class="ky">${MOVES_INFO[k].key === 'Space' ? 'Spasi' : MOVES_INFO[k].key}</span>`; el.slots.appendChild(b); slots[k] = b; drawHand(b.firstChild, k, 0, false); }
  const mk = (n, cls, par) => Array.from({ length: n }, () => { const s = document.createElement('div'); s.className = cls; s.hidden = true; par.appendChild(s); return s; });
  const nums = mk(16, 'num', el.nums).map((e) => ({ e, t: 9 })), arrows = mk(8, 'arrow', el.arrows), hurts = mk(4, 'hurtArc', el.hurt).map((e) => ({ e, t: 9 }));
  let toastT = 0, lag = 1, bLag = 1, prev = {}, lessonK = null, lessonT = 0; const set = (k, v, f) => { if (prev[k] !== v) { prev[k] = v; f(v); } };
  return {
    el, slots,
    say(s) { set('say', s, () => { el.spell.textContent = s; el.spell.hidden = !s; }); },
    toast(a, b = '', ms = 1700, cls = '') { el.toast.firstElementChild.textContent = a; el.toastSub.textContent = b; el.toast.className = 'show ' + cls; clearTimeout(toastT); toastT = setTimeout(() => (el.toast.className = ''), ms); },
    unlock(list, fresh = []) { for (const k in slots) { const on = list.includes(k); slots[k].hidden = !on; slots[k].classList.toggle('fresh', fresh.includes(k)); } },
    bars(o, dt) {
      const hp = Math.max(0, o.hp / o.maxHp); lag = lag < hp ? hp : lag + (hp - lag) * (1 - Math.exp(-dt * 3)); el.hp.style.transform = `scaleX(${hp.toFixed(3)})`; el.hpLag.style.transform = `scaleX(${lag.toFixed(3)})`; el.mana.style.transform = `scaleX(${(o.mana / 100).toFixed(3)})`;
      set('hpn', Math.ceil(Math.max(0, o.hp)), (v) => (el.hpNum.textContent = v)); set('sc', o.score, (v) => (el.score.textContent = v.toLocaleString('id-ID'))); set('wn', o.title, (v) => (el.waveName.textContent = v)); set('lf', o.left, (v) => (el.left.textContent = v));
      set('cm', o.mult > 1 || o.combo > 1 ? `${o.combo} beruntun · x${o.mult}` : '', (v) => { el.combo.textContent = v; el.comboBox.hidden = !v; }); el.comboBar.style.transform = `scaleX(${o.comboLeft.toFixed(2)})`;
      set('bs', !!o.boss, (v) => { el.bossBox.hidden = !v; bLag = 1; }); if (o.boss) { const b = Math.max(0, o.boss.hp / o.boss.max); bLag += (b - bLag) * (1 - Math.exp(-dt * 3)); el.boss.style.transform = `scaleX(${b.toFixed(3)})`; el.bossLag.style.transform = `scaleX(${bLag.toFixed(3)})`; }
      const low = hp < 0.3 && hp > 0; set('low', low, (v) => el.low.classList.toggle('on', v));
      for (const k in slots) { const cost = o.cost(k), s = slots[k]; set('s' + k, (o.mana < cost ? 'poor ' : '') + (o.active === k ? 'on' : ''), (v) => { s.classList.toggle('poor', v.includes('poor')); s.classList.toggle('on', v.includes('on')); }); if (o.active === k) s.style.setProperty('--p', o.charge.toFixed(2)); }
      for (const h of hurts) if (h.t < 0.9) { h.t += dt; h.e.style.opacity = Math.max(0, 1 - h.t / 0.9); if (h.t >= 0.9) h.e.hidden = true; }
      if (lessonK) { lessonT += dt; const st = Math.floor(lessonT / 0.95) % 2; set('ls', lessonK + st, () => { if (lessonK !== 'look') drawHand(el.lessonHand, lessonK, st); }); }
    },
    noMana() { el.manaBox.classList.remove('shake'); void el.manaBox.offsetWidth; el.manaBox.classList.add('shake'); },
    hurtFrom(ang) { const h = hurts.reduce((a, b) => (b.t > a.t ? b : a)); h.t = 0; h.e.hidden = false; h.e.style.transform = `rotate(${ang}rad)`; el.hurt.classList.remove('hit'); void el.hurt.offsetWidth; el.hurt.classList.add('hit'); },
    num(txt, cls, x, y) { const n = nums.reduce((a, b) => (b.t > a.t ? b : a)); n.t = 0; n.x = x; n.y = y; n.e.textContent = txt; n.e.className = 'num ' + cls; n.e.hidden = false; },
    stepNums(dt) { for (const n of nums) if (n.t < 0.8) { n.t += dt; const k = n.t / 0.8; n.e.style.transform = `translate(${n.x}px,${n.y - 46 * (1 - (1 - k) * (1 - k))}px) translate(-50%,-50%) scale(${(k < 0.15 ? 0.6 + k * 4 : 1.2 - k * 0.2).toFixed(2)})`; n.e.style.opacity = Math.min(1, 2.4 - k * 2.4); if (n.t >= 0.8) n.e.hidden = true; } },
    /** list: [{ang (0 = depan, + = kanan), hot}] musuh di luar pandangan */
    threat(list) { arrows.forEach((a, i) => { const t = list[i]; if (!t) { a.hidden = true; return; } a.hidden = false; a.className = 'arrow' + (t.hot ? ' hot' : ''); const x = Math.sin(t.ang) * innerWidth * 0.4, y = -Math.cos(t.ang) * innerHeight * 0.3; a.style.transform = `translate(${x}px,${y}px) rotate(${t.ang}rad)`; }); },
    cross(x, y, locked, on) { el.cross.style.transform = `translate(${x}px,${y}px)`; set('cr', `${locked}${on}`, () => { el.cross.classList.toggle('lock', locked); el.cross.hidden = !on; }); },
    hitmark(kill) { el.cross.classList.remove('hit', 'kill'); void el.cross.offsetWidth; el.cross.classList.add(kill ? 'kill' : 'hit'); },
    lesson(k, o) { lessonK = k; lessonT = 0; prev.ls = null; el.lesson.hidden = !k; if (!k) return; el.lesson.classList.remove('done'); el.lessonName.textContent = o.name; el.lessonHow.textContent = o.how; el.lessonTip.textContent = o.tip || ''; el.lessonHand.hidden = k === 'look'; el.lesson.style.setProperty('--c', HUE[k] || '#9ad86a'); el.lessonDots.textContent = o.n > 1 ? `${o.i + 1} dari ${o.n}` : ''; },
    lessonDone() { el.lesson.classList.add('done'); el.lessonHow.textContent = 'Bagus!'; },
  };
}
