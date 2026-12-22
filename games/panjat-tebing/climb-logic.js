// climb-logic.js - aturan memanjat (murni, tanpa DOM; satuan meter, y = tinggi bahu dari tanah).
// Tangan yang terakhir menggenggam = jangkar. Menarik jangkar ke bawah mengangkat badan; tangan lain bebas meraih.
export const REACH = 1.1, SH = 0.2, STAND = 1.25, LEDGE = 10;
export const PEAKS = [
  { id: 'kapur', name: 'Bukit Kapur', h: 25, par: [60, 100], crumble: 0, ice: 0, rock: 0, wind: 0, seed: 11 },
  { id: 'merah', name: 'Tebing Merah', h: 40, par: [105, 165], crumble: 0.2, ice: 0, rock: 9, wind: 0, seed: 23 },
  { id: 'salju', name: 'Puncak Salju', h: 60, par: [165, 260], crumble: 0.14, ice: 0.16, rock: 9, wind: 15, seed: 37 },
  { id: 'raksasa', name: 'Dinding Raksasa', h: 150, par: [420, 660], crumble: 0.2, ice: 0.18, rock: 7, wind: 13, seed: 51 },
];
export function makeRng(a) { return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), dist = (a, b, c, d) => Math.hypot(a - c, b - d);

/** Jalur utama yang pasti terjangkau (kiri-kanan bergantian) + pegangan tambahan. Urut dari bawah. */
export function buildRoute(peak) {
  const R = makeRng(peak.seed), main = [], extra = []; let y = 2, cx = 0, side = 1, risky = false;
  while (y < peak.h - 0.55) {
    const near = y % LEDGE < 3, r = R(); let kind = 'batu';
    if (!risky && !near) kind = r < peak.crumble ? 'rapuh' : r < peak.crumble + peak.ice ? 'es' : 'batu';
    risky = kind !== 'batu';
    main.push({ x: cx + side * (0.24 + R() * 0.26), y, kind, main: true });
    cx = clamp(cx + (R() - 0.5) * 0.8, -1.3, 1.3); side = -side; y += 0.72 + R() * 0.28;
  }
  for (const h of main) if (R() < 0.6) { const e = { x: clamp(h.x + (R() < 0.5 ? -1 : 1) * (0.7 + R() * 0.7), -2.3, 2.3), y: h.y + (R() - 0.5) * 0.7, kind: 'batu', main: false }; if (e.y > 1.7 && e.y < peak.h - 0.6 && [...main, ...extra].every((o) => dist(o.x, o.y, e.x, e.y) > 0.55)) extra.push(e); }
  const last = main[main.length - 1], top = { x: last.x * 0.5, y: Math.min(peak.h, last.y + 0.95), kind: 'puncak', main: true };
  return [...main, ...extra, top].sort((a, b) => a.y - b.y).map((h, id) => ({ ...h, id }));
}

const SIDES = ['L', 'R'], sg = (s) => (s === 'L' ? -1 : 1), other = (s) => (s === 'L' ? 'R' : 'L');
export class Climber {
  constructor(peak, { ropes = 3, snap = 0.42 } = {}) {
    this.peak = peak; this.holds = buildRoute(peak); this.snap = snap; this.ropes = ropes; this.rng = makeRng(peak.seed * 7 + 1);
    this.t = 0; this.cp = 0; this.stamina = 100; this.grabs = 0; this.falls = 0; this.done = false; this.dead = false; this.fall = null; this.stun = 0; this.best = 0;
    this.off = { L: { x: -0.1, y: 0.1 }, R: { x: 0.1, y: 0.1 } }; this.v = { L: 0, R: 0 }; this.low = { L: 1, R: 1 }; this.worn = new Map(); this.broken = new Map();
    this.rocks = []; this.rockT = peak.rock || 1e9; this.windT = peak.wind || 1e9; this.wind = null; this.place();
  }
  place() { const y = this.cp * LEDGE, h = this.holds.find((q) => q.main && q.y > y + 1.3); this.x = h ? clamp(h.x, -1.4, 1.4) : 0; this.standX = this.x; this.y = y + STAND; this.grip = { L: null, R: null }; this.anchor = null; this.last = { L: null, R: null }; this.lastT = { L: -9, R: -9 }; this.dwell = { L: 0, R: 0 }; this.grabT = -9; }
  hold(id) { return id == null ? null : this.holds[id]; }
  shoulder(s) { return { x: this.x + sg(s) * SH, y: this.y }; }
  /** Posisi tangan di dunia: di pegangan bila menggenggam, kalau tidak mengikuti tangan pemain. */
  hand(s) { const g = this.hold(this.grip[s]); if (g) return { x: g.x, y: g.y }; const a = this.shoulder(s); return { x: a.x + this.off[s].x * REACH, y: a.y + this.off[s].y * REACH }; }
  get height() { return Math.max(0, this.y - STAND); }
  get onLedge() { return this.done || !this.fall && this.y - STAND < this.cp * LEDGE + 0.03; }
  usable(h) { return !this.broken.has(h.id); }
  /** Pegangan terdekat dari tangan bebas (maks 1,2 m), untuk sorotan dan genggaman. */
  candidate(s) {
    const w = this.hand(s), A = this.hold(this.anchor && this.grip[this.anchor]), min = A ? A.y - 0.3 : this.cp * LEDGE + 1.25; let best = null, bd = 1.2;
    for (const h of this.holds) {
      if (h.y < min) continue; if (h.y > this.y + 2.4) break;
      if (h.id === this.grip[other(s)] || !this.usable(h) || (h.id === this.last[s] && this.t - this.lastT[s] < 0.6)) continue;
      const d = dist(w.x, w.y, h.x, h.y); if (d < bd) { bd = d; best = h; }
    }
    return best ? { h: best, d: bd } : null;
  }
  release(s) { this.last[s] = this.grip[s]; this.lastT[s] = this.t; this.grip[s] = null; this.dwell[s] = 0; if (this.anchor === s) this.anchor = this.grip[other(s)] != null ? other(s) : null; }
  drop(ev, why) {
    this.falls++; this.ropes--; this.fall = { t: 0, from: this.y, x: this.x, why }; this.grip = { L: null, R: null }; this.anchor = null; ev.push({ type: 'fall', why });
  }
  hazards(dt, ev) {
    const P = this.peak;
    if (this.height > 5 && !this.onLedge) {
      if ((this.rockT -= dt) <= 0) { this.rockT = P.rock * (0.75 + this.rng() * 0.5); this.rocks.push({ x: this.x, y: 0, warn: 1.4, hit: false }); ev.push({ type: 'rockWarn', x: this.x }); }
      if (!this.wind && (this.windT -= dt) <= 0) { this.windT = P.wind * (0.8 + this.rng() * 0.4); this.wind = { warn: 1.6, t: 2.4, dir: this.rng() < 0.5 ? -1 : 1 }; ev.push({ type: 'windWarn' }); }
    }
    for (const r of this.rocks) {
      if (r.warn > 0) { r.warn -= dt; r.y = this.y + 6.5; continue; }
      const y0 = r.y; r.y -= 8.5 * dt;
      if (!r.hit && y0 > this.y - 0.4 && r.y < this.y + 0.35 && Math.abs(r.x - this.x) < 0.5) { r.hit = true; this.stamina -= 32; this.stun = 0.35; ev.push({ type: 'rockHit', x: r.x, y: this.y }); }
      else if (!r.hit && !r.passed && r.y < this.y - 0.4) { r.passed = true; ev.push({ type: 'rockMiss' }); }
    }
    this.rocks = this.rocks.filter((r) => !r.hit && r.y > this.y - 8);
    if (this.wind) { const w = this.wind; if (w.warn > 0) { if ((w.warn -= dt) <= 0) ev.push({ type: 'wind' }); } else if ((w.t -= dt) <= 0) this.wind = null; }
  }
  /** input: { L: {x,y}|null, R: ... } posisi tangan dari bahu, 1 = lengan lurus, y ke atas. null = tangan tak terlihat (tetap menggenggam). */
  step(dt, input = {}) {
    const ev = []; if (this.done || this.dead) return ev; this.t += dt; this.stun = Math.max(0, this.stun - dt);
    for (const [id, t] of this.broken) if (this.t > t) this.broken.delete(id); // tumbuh lagi supaya jalur tidak pernah buntu
    if (this.fall) {
      const f = this.fall, y1 = this.cp * LEDGE + STAND, D = Math.min(1.5, 0.7 + (f.from - y1) * 0.06); f.t += dt; const u = Math.min(1, f.t / D); this.y = f.from + (y1 - f.from) * u * u;
      if (u >= 1) { this.fall = null; if (this.ropes <= 0) { this.dead = true; ev.push({ type: 'dead' }); return ev; } this.stamina = 100; this.place(); this.rocks = []; this.wind = null; ev.push({ type: 'land' }); }
      return ev;
    }
    for (const s of SIDES) { const o = input[s]; if (!o || this.stun > 0) { this.v[s] *= 0.8; continue; } const n = Math.max(1, Math.hypot(o.x, o.y)), nx = o.x / n, ny = o.y / n; this.v[s] += ((ny - this.off[s].y) / Math.max(dt, 1e-3) - this.v[s]) * Math.min(1, dt * 14); this.off[s] = { x: nx, y: ny }; }
    // jangkar diangkat padahal tangan lain juga menggenggam: pemain ingin meraih lagi, jadi tangan lain mengambil alih
    for (const s of SIDES) this.low[s] = Math.min(this.low[s], this.off[s].y);
    const A0 = this.anchor, B0 = A0 && other(A0), up = A0 ? this.off[A0].y - this.low[A0] : 0; // cepat ATAU pelan tapi jelas naik
    if (A0 && this.grip[B0] != null && this.t - this.grabT > 0.35 && ((this.v[A0] > 1.4 && this.v[B0] < 0.5) || (up > 0.3 && up > this.off[B0].y - this.low[B0] + 0.15))) { this.release(A0); this.anchor = B0; this.low[B0] = this.off[B0].y; }
    const base = this.cp * LEDGE + STAND, A = this.hold(this.anchor && this.grip[this.anchor]);
    let tx = this.standX, ty = base; if (A) { const o = this.off[this.anchor]; tx = A.x - sg(this.anchor) * SH - o.x * REACH; ty = Math.max(base, A.y - o.y * REACH); }
    const k = 1 - Math.exp(-dt * 9), lim = 5 * dt; this.x += clamp((tx - this.x) * k, -lim, lim); this.y += clamp((ty - this.y) * k, -lim, lim);
    for (const s of SIDES) {
      const g = this.hold(this.grip[s]);
      if (g) { if (s !== this.anchor) { const a = this.shoulder(s), wx = a.x + this.off[s].x * REACH, wy = a.y + this.off[s].y * REACH; if (dist(wx, wy, g.x, g.y) > 0.62) this.release(s); } continue; }
      const c = this.candidate(s);
      if (c && c.d < this.snap && this.stun <= 0) { this.dwell[s] += dt; if (this.dwell[s] > 0.07 && (Math.abs(this.v[s]) < 0.9 || c.d < 0.14 || this.dwell[s] > 0.4)) { // tangan yang masih melaju tidak menyambar pegangan yang cuma dilewati
          this.grip[s] = c.h.id; this.anchor = s; this.grabT = this.t; this.low[s] = this.off[s].y; this.low[other(s)] = this.off[other(s)].y; this.grabs++; this.dwell[s] = 0; ev.push({ type: 'grab', side: s, hold: c.h }); if (c.h.kind === 'puncak') { this.done = true; ev.push({ type: 'top' }); return ev; } } } else this.dwell[s] = 0;
    }
    for (const s of SIDES) {
      const g = this.hold(this.grip[s]); if (!g || g.kind !== 'rapuh') continue;
      const w = (this.worn.get(g.id) || 0) + dt; this.worn.set(g.id, w); if (w > 0.9 && w - dt <= 0.9) ev.push({ type: 'crack', hold: g });
      if (w > 2.6) { this.worn.delete(g.id); this.broken.set(g.id, this.t + 5); ev.push({ type: 'break', hold: g }); this.release(s); if (!this.anchor && !this.onLedge) { this.drop(ev, 'rapuh'); return ev; } }
    }
    const cp = Math.floor(this.height / LEDGE + 1e-6); if (cp > this.cp && cp * LEDGE < this.peak.h - 2) { this.cp = cp; this.stamina = 100; const rope = cp % 5 === 0; if (rope) this.ropes++; ev.push({ type: 'ledge', n: cp, rope }); }
    this.best = Math.max(this.best, this.height); this.hazards(dt, ev);
    const n = SIDES.filter((s) => this.grip[s] != null).length, icy = SIDES.some((s) => (this.hold(this.grip[s]) || {}).kind === 'es'), gust = this.wind && this.wind.warn <= 0;
    let d = this.onLedge ? 60 : n >= 2 ? 7 : -8; if (icy && !this.onLedge) d -= 12; if (gust && n < 2 && !this.onLedge) d -= 20;
    this.stamina = clamp(this.stamina + d * dt, 0, 100); if (this.stamina <= 0) this.drop(ev, 'lelah');
    return ev;
  }
}

/** Penggerak tanpa kamera: reach(sisi) = tangan itu meraih pegangan terbaik; memakai mesin yang sama dengan kamera. */
export class Puppet {
  constructor() { this.off = { L: { x: -0.1, y: 0 }, R: { x: 0.1, y: 0 } }; this.goal = null; this.lean = 0; }
  pick(c, s) {
    const A = c.hold(c.anchor === s ? c.grip[other(s)] : c.anchor && c.grip[c.anchor]); let best = null, bs = -1e9;
    const by = A ? A.y + 0.4 : c.cp * LEDGE + STAND;
    for (const h of c.holds) { if (h.y < (A ? A.y + 0.15 : by + 0.02) || !c.usable(h) || h.id === c.grip.L || h.id === c.grip.R) continue; if (h.y > by + REACH * 0.93) break;
      const bx = A ? clamp(h.x - sg(s) * SH, A.x - 0.95, A.x + 0.95) : c.x, d = dist(bx + sg(s) * SH, by, h.x, h.y); if (d > REACH * 0.93 + c.snap * 0.5) continue; const q = h.y - Math.abs(h.x - c.x - sg(s) * 0.3) * 0.35 - (h.kind === 'es' ? 0.3 : 0); if (q > bs) { bs = q; best = h; } }
    return best;
  }
  /** false = tangan itu satu-satunya penahan, atau tak ada pegangan. */
  reach(c, s, id = null, release = true) { if (c.fall || c.done || c.dead) return false; if (c.anchor === s) { if (c.grip[other(s)] == null) return false; } const h = id == null ? this.pick(c, s) : c.hold(id); if (!h) return false; if (release && c.grip[s] != null) c.release(s); this.goal = { s, id: h.id, t: 0 }; return true; }
  step(dt, c) {
    const G = this.goal, want = {}; if (G) { G.t += dt; if (c.grip[G.s] === G.id || G.t > 1.4 || c.fall) this.goal = null; }
    const T = this.goal && c.hold(this.goal.id);
    for (const s of SIDES) {
      const a = c.shoulder(s), g = c.hold(c.grip[s]);
      if (T && this.goal.s === s) want[s] = { x: (T.x - a.x) / REACH, y: (T.y - a.y) / REACH };
      else if (g && s === c.anchor) want[s] = T ? { x: clamp((g.x - sg(s) * SH - (T.x - sg(this.goal.s) * SH)) / REACH, -0.8, 0.8), y: -0.36 } : { x: clamp(sg(s) * 0.12 - this.lean * 0.7, -0.8, 0.8), y: 0.25 };
      else if (g) want[s] = { x: (g.x - a.x) / REACH, y: (g.y - a.y) / REACH };
      else want[s] = { x: sg(s) * 0.15, y: -0.3 };
      const o = this.off[s], dx = want[s].x - o.x, dy = want[s].y - o.y, d = Math.hypot(dx, dy), m = Math.min(1, (3 * dt) / (d || 1)); this.off[s] = { x: o.x + dx * m, y: o.y + dy * m };
    }
    return this.off;
  }
}

// ---------------------------------------------------------------- kamera
/** Landmark pose -> posisi tangan dari bahu (x layar bercermin). arm = panjang lengan dalam satuan tinggi gambar. */
export function handsFromPose(lm, aspect, arm) {
  const out = { L: null, R: null }; if (!lm || !arm) return out;
  // kamera tidak dicermin: tangan kiri pemain = landmark 15, tampil di kiri layar setelah dicermin
  for (const [s, w, h] of [['L', 15, 11], ['R', 16, 12]]) { const a = lm[w], b = lm[h]; if (!a || !b) continue; if ((a.visibility ?? 1) < 0.35 && a.y > 0.05) continue; out[s] = { x: (-(a.x - b.x) * aspect) / arm, y: (b.y - a.y) / arm }; }
  return out;
}
export const shoulderW = (lm, aspect) => Math.hypot((lm[11].x - lm[12].x) * aspect, lm[11].y - lm[12].y);
/** Kalibrasi: bahu terlihat dan kedua tangan terangkat di dalam gambar. */
export function readyCheck(lm, aspect) {
  if (!lm) return { ok: false, hint: 'Berdiri di depan kamera' };
  if ((lm[11].visibility ?? 1) < 0.5 || (lm[12].visibility ?? 1) < 0.5) return { ok: false, hint: 'Bahumu belum terlihat' };
  const sw = shoulderW(lm, aspect); if (sw > 0.42) return { ok: false, hint: 'Mundur sedikit' }; if (sw < 0.07) return { ok: false, hint: 'Maju sedikit' };
  const up = [[15, 11], [16, 12]].every(([w, s]) => lm[w].y < lm[s].y - sw * 0.7);
  if (!up) return { ok: false, hint: 'Angkat kedua tangan ke atas' };
  if (lm[15].y < 0.01 || lm[16].y < 0.01) return { ok: false, hint: 'Tanganmu keluar gambar, mundur sedikit' };
  const arm = Math.max(...[[15, 11], [16, 12]].map(([w, s]) => Math.hypot((lm[w].x - lm[s].x) * aspect, lm[w].y - lm[s].y)));
  return { ok: true, hint: 'Pas! Tahan…', k: clamp((arm / sw) * 0.92, 1.1, 2.1) };
}
export const starsFor = (peak, sec) => (sec <= peak.par[0] ? 3 : sec <= peak.par[1] ? 2 : 1);
