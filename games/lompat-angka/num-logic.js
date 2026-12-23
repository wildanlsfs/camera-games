// num-logic.js - soal garis bilangan, lompatan di atas daun teratai, dan pembaca gerakan. Tanpa DOM supaya bisa dites.
export const LEVELS = [
  { id: 'tambah', name: 'Tambah', note: 'Angka 0 sampai 10', max: 10, count: true },
  { id: 'kurang', name: 'Kurang', note: 'Mundur dari angka awal', max: 10, count: true },
  { id: 'campur', name: 'Campur', note: 'Tambah dan kurang sampai 20', max: 20, count: false },
  { id: 'kali', name: 'Kali', note: 'Tiap lompatan 2 sampai 5 daun', max: 25, count: true },
];
export const ROUNDS = 8, HOP = 0.34, GOOD = 2.3, SPLASH = 1.9, LEAP = 0.7;
export function rng(a) { return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const plus = (a, b) => ({ a, b, op: '+', from: a, step: 1, ans: a + b, text: `${a} + ${b}`, say: `${a} tambah ${b}` });
const minus = (a, b) => ({ a, b, op: '-', from: a, step: 1, ans: a - b, text: `${a} − ${b}`, say: `${a} kurang ${b}` });
const times = (a, b) => ({ a, b, op: 'x', from: 0, step: b, ans: a * b, text: `${a} × ${b}`, say: `${a} kali ${b}`, sub: `${a} lompatan, tiap lompatan ${b}` });
/** Semua soal yang mungkin di satu tingkat; makin besar `hard` makin jauh lompatannya. */
export function pool(id, hard) {
  const L = [], top = id === 'campur' ? 20 : 10, reach = id === 'campur' ? (hard ? 7 : 4) : hard ? 5 : 3;
  if (id === 'kali') { for (let a = 2; a <= (hard ? 5 : 3); a++) for (let b = 2; b <= 5; b++) L.push(times(a, b)); return L; }
  for (let a = 0; a <= top; a++) for (let b = 1; b <= reach; b++) {
    if (id !== 'kurang' && a >= 1 && a + b <= top && (id !== 'campur' || a >= 5)) L.push(plus(a, b));
    if (id !== 'tambah' && a - b >= 0 && (id !== 'campur' || a >= 8)) L.push(minus(a, b));
  }
  return L;
}
export function makeSet(id, R, n = ROUNDS) {
  const out = []; while (out.length < n) { const L = pool(id, out.length >= n / 2), q = L[Math.floor(R() * L.length)]; if (!out.some((o) => o.text === q.text) && (!out.length || out[out.length - 1].ans !== q.ans)) out.push(q); } return out;
}
export class Pond {
  constructor(lv, { players = 1, seed = 1 } = {}) {
    this.lv = lv; this.n = players; this.set = makeSet(lv.id, rng(seed)); this.k = 0; this.t = 0; this.done = false; this.good = 0; this.winner = -1; this.log = [];
    this.p = Array.from({ length: players }, (_, i) => ({ i, at: this.q.from, x: this.q.from, face: 1, hop: null, buf: 0, arcs: [], wet: 0, wrong: 0, help: false, score: 0, first: 0, hops: 0 }));
  }
  get q() { return this.set[this.k]; }
  /** acts[i] = { hop: -1|0|1 (maju/mundur) atau true (ke arah hadap), dir, ok } */
  step(dt, acts) {
    const ev = []; if (this.done) return ev; this.t += dt;
    if (this.good > 0) { this.p.forEach((p) => this.move(p, dt, ev)); if ((this.good -= dt) <= 0) this.next(ev); return ev; }
    for (const p of this.p) {
      const a = acts[p.i] || {};
      if (p.wet > 0) { if ((p.wet -= dt) <= 0) { p.wet = 0; p.at = p.x = this.q.from; p.arcs = []; p.face = 1; p.help = true; ev.push({ type: 'back', p }); } continue; }
      if (a.dir && a.dir !== p.face) { p.face = a.dir; ev.push({ type: 'turn', p }); }
      if (a.hop) p.buf = a.hop === true ? p.face : a.hop;
      this.move(p, dt, ev);
      if (p.buf && !p.hop) { const d = p.buf, to = p.at + d * this.q.step; p.buf = 0; p.face = d; if (to < 0 || to > this.lv.max) ev.push({ type: 'edge', p }); else { p.hop = { a: p.at, b: to, t: 0, d: HOP }; p.hops++; ev.push({ type: 'hop', p, n: p.arcs.length + 1 }); } }
      if (a.ok && !p.hop && p.at !== this.q.from && this.good <= 0) {
        if (p.at === this.q.ans) { p.score++; if (!p.help) p.first++; this.winner = p.i; this.good = GOOD; ev.push({ type: 'right', p, q: this.q }); }
        else { p.wrong++; p.wet = SPLASH; p.buf = 0; ev.push({ type: 'wrong', p, at: p.at, q: this.q }); }
      }
    }
    return ev;
  }
  move(p, dt, ev) {
    const h = p.hop; if (!h) return; h.t += dt; const k = Math.min(1, h.t / h.d); p.x = h.a + (h.b - h.a) * k; if (k < 1) return;
    p.at = p.x = h.b; p.hop = null; if (h.leap) return; const L = p.arcs[p.arcs.length - 1]; if (L && L.a === h.b && L.b === h.a) p.arcs.pop(); else p.arcs.push({ a: h.a, b: h.b }); ev.push({ type: 'land', p });
  }
  next(ev) {
    this.good = 0; this.winner = -1; if (this.k + 1 >= this.set.length) { this.done = true; ev.push({ type: 'end' }); return; } this.k++;
    for (const p of this.p) { p.arcs = []; p.wet = 0; p.help = false; p.buf = 0; p.face = 1; p.hop = p.at === this.q.from ? null : { a: p.at, b: this.q.from, t: 0, d: LEAP, leap: true }; } ev.push({ type: 'ask', q: this.q });
  }
  stars() { const f = this.p[0].first; return f >= ROUNDS - 1 ? 3 : f >= ROUNDS - 3 ? 2 : 1; }
}
/** Membaca tiga gerakan: melompat di tempat, merentangkan satu tangan ke samping (arah), mengangkat dua tangan (jawab). */
export class HopReader {
  constructor() { this.reset(); }
  reset() { this.base = null; this.sw = 0; this.air = false; this.side = 0; this.sideT = 0; this.up = 0; this.sent = false; }
  update(lm, asp, dt, still = false) {
    const none = { hop: false, dir: 0, ok: false, hold: 0 }; if (!lm) { this.up = this.sideT = 0; return none; }
    const w = Math.hypot((lm[11].x - lm[12].x) * asp, lm[11].y - lm[12].y); this.sw = this.sw ? this.sw + (w - this.sw) * Math.min(1, dt * (w > this.sw ? 3 : 0.8)) : w;
    const u = Math.max(0.04, this.sw), sy = (lm[11].y + lm[12].y) / 2, cx = (lm[11].x + lm[12].x) / 2, hipOk = Math.min(lm[23]?.visibility ?? 0, lm[24]?.visibility ?? 0) > 0.5, hy = hipOk ? (lm[23].y + lm[24].y) / 2 : null;
    if (!this.base) this.base = { s: sy, h: hy }; const B = this.base; if (hy !== null && B.h === null) B.h = hy;
    // bahu ikut naik saat tangan diangkat, jadi pinggul harus naik juga bila terlihat
    const rs = (B.s - sy) / u, rh = hy === null ? rs : (B.h - hy) / u, rise = Math.min(rs, rh); let hop = false;
    if (!this.air && rise > 0.26 && !still) { this.air = true; hop = true; } else if (this.air && rise < 0.12) this.air = false;
    const tau = still ? 0.15 : this.air ? 1.6 : 0.7, k = 1 - Math.exp(-dt / tau); B.s += (sy - B.s) * k; if (hy !== null) B.h += (hy - B.h) * k;
    const q = (i) => ({ x: (-(lm[i].x - cx) * asp) / u, y: (sy - lm[i].y) / u, v: (lm[i].visibility ?? 1) > 0.4 }), L = q(15), R = q(16), both = L.v && R.v && L.y > 0.45 && R.y > 0.45;
    const outL = L.v && L.x < -1.35 && Math.abs(L.y) < 0.75, outR = R.v && R.x > 1.35 && Math.abs(R.y) < 0.75, s = both || outL === outR ? 0 : outL ? -1 : 1; if (s && s === this.side) this.sideT += dt; else { this.side = s; this.sideT = 0; }
    if (both && !this.air && !still) this.up += dt; else if (!both) { this.up = 0; this.sent = false; } const ok = this.up > 0.6 && !this.sent; if (ok) this.sent = true;
    return { hop, dir: this.sideT > 0.2 ? this.side : 0, ok, hold: this.sent ? 0 : Math.min(1, this.up / 0.6) };
  }
}
/** Anak simulasi: pace = jeda antarlompatan, slip = peluang salah hitung satu lompatan. */
export class Bot {
  constructor({ pace = 0.75, slip = 0.1, seed = 5 } = {}) { this.R = rng(seed); this.pace = pace; this.slip = slip; this.k = -1; this.w = 0; this.tries = 0; }
  step(dt, s, i = 0) {
    const p = s.p[i], q = s.q; if (s.done || s.good > 0 || p.wet > 0 || p.hop) { if (p.wet > 0) this.k = -1; this.w = this.pace; return {}; }
    if (this.k !== s.k) { this.k = s.k; const off = !p.help && this.R() < this.slip ? (this.R() < 0.5 ? -1 : 1) * q.step : 0; let g = q.ans + off; if (g < 0 || g > s.lv.max || g === q.from) g = q.ans; this.goal = g; this.w = this.pace * 1.6; }
    if ((this.w -= dt) > 0) return {}; this.w = this.pace * (0.8 + this.R() * 0.4); return p.at === this.goal ? { ok: true } : { hop: Math.sign(this.goal - p.at) };
  }
}
