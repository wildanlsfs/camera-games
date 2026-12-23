// bagi-logic.js - membagi kurma sama rata ke rumah-rumah. Tanpa DOM.
import { makeRng } from './kit.js';
export const LEVELS = [{ id: 'dua', name: '2 rumah', note: 'Sampai 10 kurma' }, { id: 'tiga', name: '3 rumah', note: 'Sampai 15 kurma' }, { id: 'lima', name: '4 dan 5 rumah', note: 'Sampai 20 kurma' }, { id: 'sisa', name: 'Ada sisanya', note: 'Tidak selalu habis dibagi' }];
export const ROUNDS = 5; const I = (R, a, b) => a + Math.floor(R() * (b - a + 1));
export function makeQ(id, k, R) { const hard = k >= 2, h = { dua: 2, tiga: 3, lima: hard ? 5 : 4, sisa: I(R, 2, 4) }[id], each = id === 'lima' ? I(R, 2, 4) : id === 'sisa' ? I(R, 1, hard ? 4 : 3) : I(R, hard ? 3 : 2, hard ? 5 : 4), rem = id === 'sisa' ? I(R, 1, h - 1) : 0; return { h, each, rem, total: h * each + rem }; }
export class Street {
  constructor(lv, { players = 1, seed = 1 } = {}) { this.lv = lv; this.n = players; const R = makeRng(seed); this.set = []; for (let t = 0; this.set.length < ROUNDS; t++) { const q = makeQ(lv.id, this.set.length, R); if (t > 60 || !this.set.some((o) => o.total === q.total && o.h === q.h)) this.set.push(q); } this.k = -1; this.t = 0; this.done = false; this.first = 0; this.wrong = 0; this.given = 0; this.p = Array.from({ length: players }, (_, i) => ({ i, x: i, v: 0, goal: null, give: 0 })); this.open(); }
  get q() { return this.set[this.k]; }
  open() { this.k++; this.house = Array(this.q.h).fill(0); this.stock = this.q.total; this.help = false; this.good = 0; this.fix = 0; this.p.forEach((p) => { p.x = this.n === 1 ? (this.q.h - 1) / 2 : p.i * (this.q.h - 1); if (this.n === 1) p.x = Math.floor(p.x); p.goal = null; }); }
  even() { return this.house.every((a) => a === this.house[0]); }
  /** acts[i] = { lean: -1..1, hop: -1|1, give, at: indeks rumah (ketuk) } */
  step(dt, acts) {
    const ev = []; if (this.done) return ev; this.t += dt; const m = this.q.h - 1;
    for (const p of this.p) { const a = acts[p.i] || {}, x0 = p.x; if (a.lean) { p.goal = null; p.x += a.lean * 1.9 * dt; } else { if (a.at !== undefined) p.goal = a.at; if (a.hop) p.goal = Math.round(p.goal ?? p.x) + a.hop; const g = Math.max(0, Math.min(m, p.goal ?? Math.round(p.x))), d = g - p.x; p.x += Math.sign(d) * Math.min(Math.abs(d), dt * (p.goal === null ? 1.5 : 4.5)); } p.x = Math.max(0, Math.min(m, p.x)); p.v = (p.x - x0) / Math.max(dt, 1e-4); p.give = Math.max(0, p.give - dt); if (a.give) p.want = 0.7; if (p.want > 0) { p.want -= dt; const h = Math.round(p.x); if (Math.abs(p.x - h) < 0.34 && this.good <= 0 && this.fix <= 0 && this.stock > 0) { p.want = 0; p.give = 0.35; this.stock--; this.house[h]++; this.given++; ev.push({ type: 'give', p, h, n: this.house[h] }); } } }
    if (this.good > 0) { if ((this.good -= dt) <= 0) { if (this.k + 1 >= ROUNDS) { this.good = 0; this.done = true; ev.push({ type: 'end' }); } else { this.open(); ev.push({ type: 'ask', q: this.q }); } } return ev; }
    if (this.fix > 0) { if ((this.fix -= dt) <= 0) { const lo = Math.min(...this.house), back = this.house.map((a) => a - lo); this.house = this.house.map(() => lo); this.stock += back.reduce((a, b) => a + b, 0); ev.push({ type: 'back', back }); this.check(ev); } return ev; }
    this.check(ev); return ev;
  }
  check(ev) { if (this.even() && this.stock < this.q.h) { this.good = 3.6; if (!this.help) this.first++; ev.push({ type: 'right', q: this.q }); } else if (this.stock === 0) { this.fix = 2.4; this.help = true; this.wrong++; ev.push({ type: 'wrong' }); } }
  stars() { return this.first >= ROUNDS ? 3 : this.first >= ROUNDS - 2 ? 2 : 1; }
}
/** Membagi berkeliling satu-satu; slip = peluang memberi rumah yang sama lagi. */
export class Bot { constructor({ pace = 0.75, slip = 0.03, seed = 4 } = {}) { this.R = makeRng(seed); this.pace = pace; this.slip = slip; this.w = 1; } step(dt, s, i = 0) { if (s.good > 0 || s.fix > 0) { this.w = 1; return {}; } const p = s.p[i]; if (this.g === undefined || this.g >= s.q.h) this.g = Math.round(p.x); if ((this.w -= dt) > 0) return { at: this.g }; if (!this.go) { const lo = Math.min(...s.house), L = s.house.map((a, h) => [a, h]).filter(([a]) => a === lo); if (this.R() >= this.slip) this.g = L.sort((a, b) => Math.abs(a[1] - p.x) - Math.abs(b[1] - p.x))[0][1]; this.go = true; } if (Math.abs(p.x - this.g) > 0.2) return { at: this.g }; this.go = false; this.w = this.pace * (0.8 + this.R() * 0.4); return { at: this.g, give: true }; } }
