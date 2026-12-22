// kite-logic.js - aduan layang-layang (murni). Langit: x 0..1.6, y 0..1 (0 = kaki langit).
// Benang yang bersilangan saling mengikis: makin cepat layanganmu bergerak, makin cepat benang lawan habis.
export const W = 1.6, FULL = 1, LIVES = 3, DUEL = 3;
export const LEVELS = [
  { id: 'sawah', name: 'Pematang sawah', foes: 3, same: 1, skill: 0.2, wind: 0, seed: 4 },
  { id: 'pantai', name: 'Pinggir pantai', foes: 5, same: 1, skill: 0.4, wind: 0.12, seed: 11 },
  { id: 'atap', name: 'Atap kampung', foes: 6, same: 2, skill: 0.38, wind: 0.14, seed: 23 },
  { id: 'festival', name: 'Festival naga', foes: 7, same: 2, skill: 0.36, wind: 0.16, seed: 37, boss: true },
];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export function rng(a) { return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** Titik silang ruas a-b dan c-d, atau null. */
export function cross(a, b, c, d) { const x1 = b.x - a.x, y1 = b.y - a.y, x2 = d.x - c.x, y2 = d.y - c.y, q = x1 * y2 - y1 * x2; if (Math.abs(q) < 1e-9) return null; const s = ((c.x - a.x) * y2 - (c.y - a.y) * x2) / q, t = ((c.x - a.x) * y1 - (c.y - a.y) * x1) / q; return s > 0.04 && s < 1 && t > 0.04 && t < 1 ? { x: a.x + x1 * s, y: a.y + y1 * s, s, t } : null; }
export class Kite {
  constructor(o) { Object.assign(this, { x: 0.8, y: 0.3, vx: 0, vy: 0, tx: 0.8, ty: 0.5, bx: 0.8, line: FULL, max: FULL, out: false, inv: 1.5, look: 0, foe: false, skill: 0, saw: 0, a: 0 }, o); }
  get base() { return { x: this.bx, y: -0.06 }; } get speed() { return Math.hypot(this.vx, this.vy); }
  move(dt, wind) { const ax = (this.tx + wind * 0.25 - this.x) * 60 - this.vx * 11, ay = (this.ty - this.y) * 60 - this.vy * 11; this.vx += ax * dt; this.vy += ay * dt; const s = this.speed; if (s > 2) { this.vx *= 2 / s; this.vy *= 2 / s; } this.x = clamp(this.x + this.vx * dt, 0.03, W - 0.03); this.y = clamp(this.y + this.vy * dt, 0.12, 1); this.inv = Math.max(0, this.inv - dt); this.saw += (Math.min(1.6, this.speed) - this.saw) * Math.min(1, dt * 7); this.a += (clamp(this.vx * 0.5, -0.8, 0.8) - this.a) * Math.min(1, dt * 8); }
}
export class Duel {
  constructor(lv, { players = 1, seed = lv.seed } = {}) {
    Object.assign(this, { lv, n: players, R: rng(seed), t: 0, wind: 0, windT: 5, cut: 0, got: 0, lives: LIVES, lostN: 0, score: [0, 0], sent: 0, falls: [], done: false, win: false, touchs: [], gap: 1, foes: [] });
    this.me = Array.from({ length: players }, (_, i) => this.fresh(i));
  }
  fresh(i) { const x = this.n === 2 ? (i ? 1.2 : 0.4) : 0.8; return new Kite({ x, tx: x, bx: x, y: 0.3, ty: 0.45, look: i, inv: 2, own: i }); }
  spawn(ev) { const boss = this.lv.boss && this.sent === this.lv.foes - 1, x = 0.2 + this.R() * 1.2, k = new Kite({ foe: true, boss, x, tx: x, y: 0.2, ty: 0.7, bx: clamp(x + (this.R() < 0.5 ? -1 : 1) * 0.25, 0.1, 1.5), look: 2 + Math.floor(this.R() * 5), skill: clamp(this.lv.skill + this.sent * 0.02 + (boss ? 0.05 : 0), 0, 0.9), max: boss ? 1.7 : 1, line: boss ? 1.7 : 1, plan: 0, mode: 'main', ph: this.R() * 6 }); this.sent++; this.foes.push(k); ev.push({ type: 'foe', k }); }
  think(k, dt) { // lawan: berkeliling, mendatangi benang pemain, menggesek, lalu kabur kalau benangnya tipis
    k.plan -= dt; k.ph += dt; k.age = (k.age || 0) + dt; const tgt = this.me.find((m) => !m.out); if (k.plan <= 0) { k.plan = 1.6 + this.R() * 2; k.mode = k.line < 0.35 * k.max && k.age < 25 && this.R() < 0.6 ? 'kabur' : tgt && this.R() < 0.3 + k.skill * 0.8 + k.age * 0.02 ? 'serang' : 'main'; k.gx = 0.15 + this.R() * 1.3; k.gy = 0.45 + this.R() * 0.5; }
    if (k.mode === 'serang' && tgt) { const m = 0.62, cx = tgt.bx + (tgt.x - tgt.bx) * m, cy = -0.06 + (tgt.y + 0.06) * m, side = k.bx < cx ? 1 : -1, w = 2.2 + k.skill * 3.4, amp = 0.05 + k.skill * 0.13; k.tx = clamp(cx + side * 0.22 + Math.sin(k.ph * w) * amp, 0.05, 1.55); k.ty = clamp(cy + 0.24 + Math.cos(k.ph * w * 0.8) * amp * 0.5, 0.2, 1); }
    else if (k.mode === 'kabur' && tgt) { k.tx = tgt.x > 0.8 ? 0.15 : 1.45; k.ty = 0.9; } else { k.tx = k.gx + Math.sin(k.ph * 0.9) * 0.12; k.ty = k.gy + Math.sin(k.ph * 1.3) * 0.06; }
  }
  /** input[i] = { x, y } 0..1 atau null (tangan tidak terlihat). */
  step(dt, input) {
    const ev = []; if (this.done) return ev; this.t += dt; const lv = this.lv;
    if (lv.wind) { this.windT -= dt; if (this.windT <= 0) { this.windT = 5 + this.R() * 4; this.windTo = (this.R() < 0.5 ? -1 : 1) * (0.5 + this.R() * 0.5) * lv.wind * 5; ev.push({ type: 'wind', d: Math.sign(this.windTo) }); } } this.wind += ((this.windTo || 0) - this.wind) * Math.min(1, dt * 1.2);
    if (this.n === 1) { this.gap -= dt; const live = this.foes.length; if (this.sent < lv.foes && live < (this.sent === lv.foes - 1 && lv.boss ? 1 : lv.same) && this.gap <= 0) { this.spawn(ev); this.gap = 1.6; } }
    this.me.forEach((k, i) => { if (k.out) { if ((k.back -= dt) <= 0) { this.me[i] = this.fresh(i); ev.push({ type: 'new', i }); } return; } const q = input[i]; if (q) { k.tx = clamp(q.x, 0, 1) * W; k.ty = 0.18 + clamp(q.y, 0, 1) * 0.8; } k.move(dt, this.wind); }); for (const k of this.foes) { this.think(k, dt); k.move(dt, this.wind); }
    // gesekan benang
    const crowd = this.was2 > 1 ? 0.6 : 1; this.touchs = []; const pairs = this.n === 2 ? [[this.me[0], this.me[1]]] : this.foes.map((f) => [this.me[0], f]); const busy = new Set();
    for (const [a, b] of pairs) { if (a.out || b.out) continue; const c = cross(a.base, a, b.base, b); if (!c) continue; busy.add(a).add(b); const wear = (k) => 0.05 + k.saw * 0.62; if (!b.inv && !a.inv) { b.line -= wear(a) * dt; a.line -= wear(b) * dt * (b.foe ? 0.62 * crowd : 1); } this.touchs.push({ ...c, v: a.saw + b.saw, a, b }); if (!this.was) ev.push({ type: 'touch' }); }
    this.was = this.touchs.length > 0; this.was2 = this.touchs.length; for (const k of [...this.me, ...this.foes]) if (!k.out && !busy.has(k)) if (!k.foe || k.age < 25) k.line = Math.min(k.max, k.line + 0.05 * dt);
    const drop = (k, by) => { k.out = true; this.falls.push({ x: k.x, y: k.y, vx: k.vx * 0.3 + this.wind * 0.2 + (this.R() - 0.5) * 0.15, look: k.look, foe: k.foe, boss: k.boss, own: k.own, t: 0 }); ev.push({ type: 'cut', k, by }); };
    for (const k of this.foes) if (k.line <= 0) { drop(k, 0); this.cut++; } this.foes = this.foes.filter((k) => !k.out);
    if (this.n === 2 && this.me.every((k) => !k.out && k.line <= 0)) { const [a, b] = this.me, w = Math.abs(a.line - b.line) > 1e-6 ? (a.line > b.line ? a : b) : this.R() < 0.5 ? a : b; w.line = 0.05; } // habis bersamaan: yang benangnya lebih tebal bertahan
    for (const [i, k] of this.me.entries()) if (!k.out && k.line <= 0) { k.line = 0; k.back = 1.8; drop(k, 1 - i); if (this.n === 2) { this.score[1 - i]++; if (this.score[1 - i] >= DUEL) { this.done = this.win = true; this.winner = 1 - i; ev.push({ type: 'win' }); } } else { this.lives--; this.lostN++; if (this.lives <= 0) { this.done = true; ev.push({ type: 'lose' }); } } }
    for (const f of this.falls) { f.t += dt; f.x += (f.vx + Math.sin(f.t * 3) * 0.12) * dt; f.y -= (0.1 + Math.min(0.1, f.t * 0.05)) * dt; if (f.foe && f.t > 0.35) for (const k of this.me) if (!k.out && Math.hypot(k.x - f.x, k.y - f.y) < 0.13) { f.gone = true; this.got++; k.line = Math.min(k.max, k.line + 0.35); ev.push({ type: 'got', f }); break; } if (f.y < -0.05 || f.x < -0.1 || f.x > W + 0.1) f.gone = true; } this.falls = this.falls.filter((f) => !f.gone);
    if (this.n === 1 && !this.done && this.cut >= lv.foes && !this.falls.some((f) => f.foe)) { this.done = this.win = true; ev.push({ type: 'win' }); } return ev;
  }
  get need() { return Math.ceil(this.lv.foes * 0.6); }
  stars() { return this.win && this.n === 1 ? 1 + (this.lostN === 0 ? 1 : 0) + (this.got >= this.need ? 1 : 0) : 0; }
}
/** Pemain simulasi: mendatangi benang lawan lalu menggoyang tangan. rate = kecepatan goyang, amp = lebar goyang. */
export class Bot {
  constructor({ rate = 7, amp = 0.16, react = 0.35, seed = 3 } = {}) { Object.assign(this, { rate, amp, react, R: rng(seed), w: 0, x: 0.5, y: 0.5 }); this.R(); this.t = this.R() * 20; this.rate = rate * (0.88 + this.R() * 0.24); this.w = this.R() * react; }
  step(dt, d, i = 0) { this.t += dt; const me = d.me[i], opp = d.n === 2 ? (d.me[1 - i].out ? null : d.me[1 - i]) : d.foes[0]; let tx = this.gx ?? 0.5, ty = this.gy ?? 0.5; const f = d.falls.find((q) => q.foe && q.t > 0.3); if ((this.w -= dt) <= 0) { this.w = this.react; if (f) { this.gx = (f.x + f.vx * 0.3) / W; this.gy = (f.y - 0.03 - 0.18) / 0.8; this.sawing = false; } else if (opp) { const m = 0.6, cx = opp.bx + (opp.x - opp.bx) * m, cy = -0.06 + (opp.y + 0.06) * m, side = me.bx < cx ? 1 : -1; this.gx = (cx + side * 0.25) / W; this.gy = (cy + 0.2 - 0.18) / 0.8; this.sawing = d.touchs.length > 0; } else { this.gx = this.gy = 0.5; this.sawing = false; } tx = this.gx; ty = this.gy; }
    if (this.sawing) { tx += Math.sin(this.t * this.rate) * this.amp; } const k = Math.min(1, dt * 14); this.x += (clamp(tx, 0, 1) - this.x) * k; this.y += (clamp(ty, 0, 1) - this.y) * k; return { x: this.x, y: this.y }; }
}
