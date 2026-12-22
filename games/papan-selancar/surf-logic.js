// surf-logic.js - berselancar di satu ombak (murni). x: 0 = buih ombak di kiri, 1 = bahu ombak yang aman di kanan.
// Makin dekat ke buih makin besar nilainya, tetapi buihnya bisa mengejar.
export const LEVELS = [
  { id: 'pagi', name: 'Ombak pagi', note: '45 detik, ombak santai', time: 45, gap: 4.4, speed: 0.4, pull: 0.035, surge: 0.05, kinds: ['pelampung', 'lidah', 'camar', 'tabung'], goal: 900, seed: 3 },
  { id: 'karang', name: 'Teluk karang', note: '55 detik, banyak pelampung', time: 55, gap: 3.7, speed: 0.46, pull: 0.05, surge: 0.08, kinds: ['pelampung', 'pelampung', 'camar', 'lidah', 'tabung'], goal: 1300, seed: 9 },
  { id: 'sore', name: 'Tabung sore', note: '60 detik, tabung panjang', time: 60, gap: 3.4, speed: 0.5, pull: 0.06, surge: 0.1, kinds: ['tabung', 'pelampung', 'camar', 'tabung', 'lidah'], goal: 1600, seed: 17, tube: 2.8 },
  { id: 'raksasa', name: 'Ombak raksasa', note: '70 detik, buih mengejar', time: 70, gap: 3.05, speed: 0.56, pull: 0.075, surge: 0.14, kinds: ['pelampung', 'camar', 'tabung', 'lidah', 'pelampung'], goal: 1950, seed: 28, tube: 2.3 },
];
export const LIVES = 3, JUMP = 0.8, AIR = 1.15, TIP = { pelampung: 'Angkat tangan, lompat!', camar: 'Jongkok!', tabung: 'Tabung! Jongkok dan tahan', lidah: 'Angkat tangan untuk salto!' };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function rng(a) { return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export class Surf {
  constructor(lv, { players = 1, seed = lv.seed } = {}) { Object.assign(this, { lv, n: players, R: rng(seed), t: 0, next: 3, items: [], tube: null, done: false, win: false, last: '' }); this.p = Array.from({ length: players }, (_, i) => ({ i, x: 0.5, v: 0, lives: LIVES, falls: 0, score: 0, down: 0, inv: 1, jump: -1, air: false, low: false, bad: 0, tubes: 0, tricks: 0, spin: 0, out: false })); }
  /** batas kanan buih */
  get foam() { const t = this.t, s = this.lv.surge; return 0.1 + s * (0.5 + 0.5 * Math.sin(t * 0.55 + 4)) + s * 0.8 * Math.max(0, Math.sin(t * 0.21 + 5)) ** 3; }
  mult(p) { const d = p.x - this.foam; return d < 0.17 ? 3 : d < 0.36 ? 2 : 1; }
  height(p) { if (p.jump < 0) return 0; const D = p.air ? AIR : JUMP, k = p.jump / D; return 4 * k * (1 - k) * (p.air ? 1.7 : 1); }
  fall(p, ev, why) { if (p.inv > 0 || p.down > 0) return; p.lives--; p.falls++; p.down = 1.3; p.jump = -1; p.bad = 0; ev.push({ type: 'fall', p, why }); if (p.lives <= 0) { p.out = true; ev.push({ type: 'out', p }); } }
  /** input[i] = { lean -1..1, low, up } ; up = baru saja mengangkat tangan */
  step(dt, input) {
    const ev = []; if (this.done) return ev; const { lv } = this; this.t += dt; this.next -= dt;
    if (this.next <= 0 && this.t < lv.time - 4) { let k = lv.kinds[Math.floor(this.R() * lv.kinds.length)]; if (k === this.last) k = lv.kinds[Math.floor(this.R() * lv.kinds.length)]; this.last = k; if (k === 'tabung') { this.tube = { t: -1.7, dur: lv.tube || 1.8 }; this.next = lv.gap + 1.2 + this.tube.dur; } else { this.items.push({ kind: k, x: 1.25, hit: [] }); this.next = lv.gap * (0.85 + this.R() * 0.3); } ev.push({ type: 'warn', kind: k }); }
    if (this.tube) { const a = this.tube.t; this.tube.t += dt; if (a < 0 && this.tube.t >= 0) ev.push({ type: 'tubeIn' }); if (this.tube.t > this.tube.dur) { for (const p of this.p) if (!p.out && p.down <= 0 && this.tube.ok?.[p.i] !== false) { p.score += 120; p.tubes++; ev.push({ type: 'tube', p }); } this.tube = null; } }
    for (const p of this.p) {
      if (p.out) continue; p.inv = Math.max(0, p.inv - dt); if (p.down > 0) { p.down -= dt; if (p.down <= 0) { p.x = Math.max(0.55, this.foam + 0.3); p.v = 0; p.inv = 2; ev.push({ type: 'back', p }); } if (this.tube) (this.tube.ok ||= [])[p.i] = false; continue; }
      const q = input[p.i] || {}, lean = clamp(q.lean || 0, -1, 1); p.low = !!q.low; p.lean = lean; p.v += (lean * 0.5 - p.v) * Math.min(1, dt * 5); p.x = clamp(p.x + (p.v - lv.pull) * dt, 0.03, 0.97);
      if (q.up && p.jump < 0 && !p.low) { p.jump = 0; p.air = this.items.some((o) => o.kind === 'lidah' && Math.abs(o.x - p.x) < 0.17); if (p.air) { p.score += 100; p.tricks++; } ev.push({ type: p.air ? 'trick' : 'jump', p }); }
      if (p.jump >= 0) { p.jump += dt; if (p.jump >= (p.air ? AIR : JUMP)) { p.jump = -1; p.air = false; ev.push({ type: 'land', p }); } }
      if (this.tube && this.tube.t > 0.35) { if (!p.low) { p.bad += dt; if (p.bad > 0.55) { (this.tube.ok ||= [])[p.i] = false; this.fall(p, ev, 'tabung'); } } } else p.bad = 0;
      if (p.x < this.foam && p.jump < 0) { if (p.inv > 0) p.x = this.foam + 0.02; else this.fall(p, ev, 'buih'); }
      const m = this.mult(p); if (m !== p.m) { p.m = m; ev.push({ type: 'mult', p, m }); } p.score += dt * 8 * m;
    }
    for (const o of this.items) { const a = o.x; o.x -= lv.speed * dt; for (const p of this.p) { if (p.out || p.down > 0 || o.hit[p.i] || !(a >= p.x && o.x < p.x)) continue; o.hit[p.i] = true; if (o.kind === 'lidah') continue; const ok = o.kind === 'pelampung' ? this.height(p) > 0.3 : p.low; if (ok) { p.score += 40; ev.push({ type: 'pass', p, kind: o.kind }); } else this.fall(p, ev, o.kind); } } this.items = this.items.filter((o) => o.x > -0.2);
    if (this.p.every((p) => p.out)) { this.done = true; ev.push({ type: 'end' }); } else if (this.t >= lv.time) { this.done = this.win = true; ev.push({ type: 'end' }); } return ev;
  }
  stars() { const p = this.p[0]; return this.win && this.n === 1 ? 1 + (p.score >= this.lv.goal ? 1 : 0) + (p.falls === 0 ? 1 : 0) : 0; }
}
/** Dari landmark: condong/geser badan, jongkok, dan mengangkat tangan. */
export class SurfReader {
  constructor() { this.reset(); } reset() { this.bx = null; this.by = null; this.sw = 0; this.low = false; this.lean = 0; this.hands = true; }
  update(lm, asp, dt, still = false) {
    if (!lm) return { lean: 0, low: false, up: false }; const w = Math.hypot((lm[11].x - lm[12].x) * asp, lm[11].y - lm[12].y); this.sw = this.sw ? this.sw + (w - this.sw) * Math.min(1, dt * (w > this.sw ? 3 : 0.6)) : w; const u = Math.max(0.04, this.sw), x = -((lm[11].x + lm[12].x) / 2) * asp, y = (lm[11].y + lm[12].y) / 2; if (this.bx === null) { this.bx = x; this.by = y; }
    const k = still ? 1 - Math.exp(-dt * 6) : 0, d = (y - this.by) / u; if (still) { this.bx += (x - this.bx) * k; this.by += (y - this.by) * k; } this.low = d > (this.low ? 0.32 : 0.5); if (!this.low && !still) this.by += (y - this.by) * (1 - Math.exp(-dt / (y < this.by ? 0.5 : 5)));
    const s = (x - this.bx) / u, a = Math.abs(s); if (!still && a < 0.08) this.bx += (x - this.bx) * Math.min(1, dt * 0.15); const L = a < 0.15 ? 0 : Math.sign(s) * clamp((a - 0.15) / 0.6, 0, 1); this.lean += (L - this.lean) * Math.min(1, dt * 14);
    const h = Math.min(y - lm[15].y, y - lm[16].y) / u, was = this.hands; this.hands = h > (was ? 0.45 : 0.75); return { lean: this.lean, low: this.low, up: !still && this.hands && !was };
  }
}
/** Peselancar simulasi: react = keterlambatan, miss = peluang lupa. */
export class Bot {
  constructor({ react = 0.25, miss = 0.05, brave = 0.12, seed = 3 } = {}) { Object.assign(this, { react, miss, brave, R: rng(seed), lean: 0, w: 0, seen: new Map() }); }
  step(dt, s, i = 0) { const p = s.p[i]; if ((this.w -= dt) <= 0) { this.w = this.react * 0.6; const goal = s.foam + this.brave + 0.06 + s.lv.surge * 0.5; this.lean = clamp((goal - p.x) * 7 + (s.lv.pull * 2), -1, 1); } let up = false, low = false; for (const o of s.items) { if (!this.seen.has(o)) this.seen.set(o, { skip: this.R() < this.miss, d: (this.R() - 0.5) * this.react * 0.5 }); const q = this.seen.get(o), eta = (o.x - p.x) / s.lv.speed; if (q.skip || eta < -0.15) continue; if (o.kind === 'camar') { if (eta < 0.55 + q.d) low = true; } else if (!q.up && eta < 0.3 + q.d) { q.up = true; up = true; } } if (s.tube) { const q = this.tq === s.tube ? this.tk : ((this.tq = s.tube), (this.tk = { skip: this.R() < this.miss })); if (!q.skip && s.tube.t > -0.5 + this.react) low = true; } return { lean: this.lean, low, up: up && !low }; }
}
