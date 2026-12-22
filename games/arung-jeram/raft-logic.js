// raft-logic.js - sungai, fisika perahu, dan pembaca gerakan mendayung (murni, tanpa DOM; meter & detik).
// s = jarak ke hilir, x = posisi menyamping di dunia, h = arah perahu (positif = serong kanan).
export const RIVERS = [
  { id: 'sawah', name: 'Kali Sawah', len: 420, w: 13, flow: 3.6, bend: 9, gap: 27, drops: 1, par: 62, mix: { batu: 1 }, seed: 5 },
  { id: 'hutan', name: 'Jeram Hutan', len: 650, w: 12.5, flow: 4.3, bend: 12, gap: 25, drops: 3, par: 88, mix: { batu: 5, dahan: 2, batang: 2 }, seed: 17 },
  { id: 'ngarai', name: 'Ngarai Merah', len: 850, w: 13, flow: 4.7, bend: 13, gap: 29, drops: 5, par: 108, mix: { batu: 5, dahan: 2, batang: 2, pusaran: 2 }, seed: 29 },
  { id: 'hulu', name: 'Hulu Raksasa', len: 1300, w: 13, flow: 5.1, bend: 13, gap: 29, drops: 8, par: 158, mix: { batu: 5, dahan: 3, batang: 3, pusaran: 2 }, seed: 43 },
];
export const RAFT_R = 1, AIR = 5;
export function makeRng(a) { return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), smooth = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };

export function buildRiver(def) {
  const R = makeRng(def.seed), p1 = R() * 6, p2 = R() * 6, f1 = 0.017, f2 = 0.041;
  const cx = (s) => def.bend * smooth((s - 15) / 90) * (Math.sin(s * f1 + p1) + 0.3 * Math.sin(s * f2 + p2)), width = (s) => def.w + 1.6 * Math.sin(s * 0.031 + p2);
  const drops = Array.from({ length: def.drops }, (_, i) => ({ s: Math.round(((i + 0.6 + (R() - 0.5) * 0.3) / def.drops) * (def.len - 60) + 30), h: 0.9 + R() * 0.9 }));
  const level = (s) => { let y = -0.012 * s; for (const d of drops) y -= d.h * smooth((s - d.s) / 5); return y; };
  const rough = (s) => { let r = 0; for (const d of drops) r = Math.max(r, s < d.s ? 1 - (d.s - s) / 6 : 1 - (s - d.s - 5) / 14); return clamp(r, 0, 1); };
  const slope = (s) => (cx(s + 0.5) - cx(s - 0.5));
  const nPost = Math.max(1, Math.round(def.len / 190) - 1), posts = Array.from({ length: nPost }, (_, i) => Math.round((def.len * (i + 1)) / (nPost + 1)));
  const items = [], knots = [{ s: 0, l: 0 }], bag = []; for (const k in def.mix) for (let i = 0; i < def.mix[k]; i++) bag.push(k);
  let s = 44, l = 0, last = '';
  while (s < def.len - 22) {
    if (drops.some((d) => s > d.s - 9 && s < d.s + 15) || posts.some((p) => Math.abs(p - s) < 7)) { s += 5; continue; }
    const half = width(s) / 2, room = half - 2, shift = (def.gap * 0.72) / def.flow; let t = clamp(l + (R() * 2 - 1) * shift * 1.6, -room, room); if (Math.abs(t - l) < 1) t = clamp(l + (l > 0 ? -1 : 1) * shift, -room, room); l = clamp(t, l - shift, l + shift);
    let kind = bag[Math.floor(R() * bag.length)]; if (kind === last && kind !== 'batu') kind = 'batu'; last = kind; knots.push({ s, l });
    if (kind === 'dahan') items.push({ kind, s, l: 0, r: 0 });
    else if (kind === 'pusaran') { const side = l > 0 ? -1 : 1; items.push({ kind, s, l: clamp(l + side * 4.4, -half + 1, half - 1), r: 2.7, spin: side }); }
    else if (kind === 'batang') { const side = l > 0 ? -1 : 1; items.push({ kind, s, l: l + side * 4.2, r: 0.55, half: 1.5, ph: R() * 6, side }); }
    else { const n = 1 + Math.floor(R() * 2.6), ok = []; for (let i = 0; i < 14 && ok.length < n; i++) { const r = 0.7 + R() * 0.7, q = (R() * 2 - 1) * (half - 0.6), ds = (R() - 0.5) * 4; if (Math.abs(q - l) < r + RAFT_R + 0.95 || ok.some((o) => Math.abs(o.l - q) < o.r + r + 0.3)) continue; ok.push({ kind, s: s + ds, l: q, r }); } if (!ok.length) ok.push({ kind, s, l: clamp(l + (l > 0 ? -1 : 1) * 3.3, -half, half), r: 1 }); items.push(...ok); }
    s += def.gap * (0.85 + R() * 0.3);
  }
  knots.push({ s: def.len + 40, l: 0 });
  const safe = (q) => { let i = 0; while (i < knots.length - 2 && knots[i + 1].s < q) i++; const a = knots[i], b = knots[i + 1]; return a.l + (b.l - a.l) * smooth((q - a.s) / (b.s - a.s)); };
  const bebek = []; for (let i = 1; i < knots.length - 1; i++) { const a = knots[i], b = knots[i + 1]; if (b.s - a.s < 12) continue; for (const k of i % 2 ? [0.42, 0.58] : [0.5]) { const q = a.s + (b.s - a.s) * k; if (q < def.len - 6) bebek.push({ s: q, l: safe(q) }); } }
  items.sort((a, b) => a.s - b.s);
  return { def, cx, width, level, rough, slope, drops, posts, items, bebek, safe, len: def.len };
}
/** Batang hanyut bergoyang pelan menjauh-mendekat, tetapi tidak pernah menutup jalur aman. */
export const itemL = (o, t) => (o.kind === 'batang' ? o.l + o.side * (0.7 + 0.7 * Math.sin(t * 0.9 + o.ph)) : o.l);

export class Raft {
  constructor(def, { players = 1 } = {}) { this.river = buildRiver(def); this.def = def; this.n = players; this.t = 0; this.air = AIR; this.bebek = 0; this.hits = 0; this.got = new Set(); this.passed = new Set(); this.post = 0; this.done = false; this.dead = false; this.strokes = 0; this.streak = 0; this.revives = 0; this.crouch = Array(players).fill(false); this.lastStroke = { L: -9, R: -9, side: null, t: -9 }; this.place(2); }
  place(s) { this.s = s; this.x = this.river.cx(s) + this.river.safe(s); this.vx = 0; this.vs = 2; this.h = Math.atan(this.river.slope(s)); this.om = 0; this.y = this.river.level(s); this.vy = 0; this.airborne = false; this.inv = 1.5; this.stun = 0; this.stuck = 0; this.slip = 0; }
  get lat() { return this.x - this.river.cx(this.s); }
  get speed() { return Math.hypot(this.vx, this.vs); }
  get progress() { return clamp(this.s / this.def.len, 0, 1); }
  /** Dayung di kiri mendorong haluan ke kanan, dan sebaliknya. */
  stroke(side, power = 1) {
    const ev = []; if (this.done || this.dead) return ev; const L = this.lastStroke, o = side === 'L' ? 'R' : 'L', gap = this.t - L[o]; let p = clamp(power, 0.6, 1.4) * (this.stun > 0 ? 0.5 : 1);
    this.strokes++; if (this.n === 2) { if (gap < 0.32) { ev.push({ type: 'sync' }); p *= 1.35; L[o] = -9; this.streak++; } } else { this.streak = L.side === o && this.t - L.t < 1.3 ? this.streak + 1 : 0; if (this.streak >= 4) { p *= 1.18; if (this.streak === 4) ev.push({ type: 'rhythm' }); } }
    const sync = ev.some((e) => e.type === 'sync'), dir = side === 'L' ? 1 : -1; this.vx += Math.sin(this.h) * 1.3 * p + dir * (sync ? -0.55 : 0.75); this.vs += Math.cos(this.h) * 1.3 * p; this.om += dir * (sync ? -0.3 : 0.8) * clamp(p, 0.8, 1.2);
    L[side] = sync ? -9 : this.t; L.side = side; L.t = this.t; ev.push({ type: 'stroke', side, power: p }); return ev;
  }
  hurt(ev, why, n = 1) { if (this.inv > 0) return; this.inv = 1.6; this.hits++; this.air -= n; this.streak = 0; ev.push({ type: 'hit', why }); if (this.air <= 0) { this.air = 0; this.dead = true; ev.push({ type: 'dead' }); } }
  revive() { this.dead = false; this.air = 3; this.t += 15; this.revives++; this.place(this.post ? this.river.posts[this.post - 1] : 2); }
  /** input.crouch[i] = pemain i sedang jongkok. */
  step(dt, { crouch = [] } = {}) {
    const ev = []; if (this.done || this.dead || !(dt > 0)) return ev; const V = this.river; this.t += dt; this.inv = Math.max(0, this.inv - dt); this.stun = Math.max(0, this.stun - dt); this.crouch = Array.from({ length: this.n }, (_, i) => !!crouch[i]);
    const sl = V.slope(this.s), m = Math.hypot(1, sl), half = V.width(this.s) / 2, lat = this.lat, rough = V.rough(this.s), edge = Math.abs(lat) / half, f = this.def.flow * (1 + rough * 0.75) * (1 - 0.35 * edge * edge), tang = Math.atan(sl);
    const fx = (sl / m) * f - Math.sign(lat) * Math.max(0, edge - 0.55) * 2.6, fs = f / m; // arus melambat dan menjauhkan perahu dari tepi
    const ch = Math.cos(this.h), sh = Math.sin(this.h), rx = fx - this.vx, rs = fs - this.vs, al = rx * sh + rs * ch, sd = rx * ch - rs * sh, ka = 1 - Math.exp(-0.62 * dt), kb = 1 - Math.exp(-1.7 * dt), g = this.airborne ? 0.2 : 1;
    this.vx += (sh * al * ka + ch * sd * kb) * g; this.vs += (ch * al * ka - sh * sd * kb) * g;
    let dh = tang - this.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); this.om += dh * 0.85 * dt; this.om *= Math.exp(-2.1 * dt); this.h += this.om * dt; if (Math.abs(this.h - tang) > 1.25) { this.h = tang + Math.sign(this.h - tang) * 1.25; this.om *= 0.5; } // perahu tidak pernah terbalik arah
    const s0 = this.s; this.x += this.vx * dt; this.s += this.vs * dt; if (this.s < 1) { this.s = 1; this.vs = Math.max(0, this.vs); }
    // tinggi: mengikuti air, melayang sebentar saat jeram turun
    const wy = V.level(this.s); this.vy -= 13 * dt; const y1 = this.y + this.vy * dt; if (y1 <= wy + 0.02) { if (this.airborne && this.vy < -1.5) ev.push({ type: 'splash', v: -this.vy }); this.airborne = false; this.vy = Math.max(-3, (wy - this.y) / dt); this.y = wy; } else { this.y = y1; this.airborne = y1 > wy + 0.12; }
    for (const d of V.drops) if (s0 < d.s && this.s >= d.s) ev.push({ type: 'drop', h: d.h });
    // tepi sungai
    const H = V.width(this.s) / 2 - 0.7, l2 = this.lat; if (Math.abs(l2) > H) { const q = Math.sign(l2), c2 = V.slope(this.s); this.x = V.cx(this.s) + q * H; const out = (this.vx - c2 * this.vs) * q; if (out > 0) { this.vx -= q * out * 1.35; this.vs *= 0.93; if (out > 1.6) ev.push({ type: 'bank', side: q }); } }
    // tersangkut: arus menyeret perahu ke jalur bebas, tidak pernah macet
    this.stuck = this.vs < 1.2 ? this.stuck + dt : Math.max(0, this.stuck - dt * 2); if (this.stuck > 1) { this.slip = 1.4; this.stuck = 0; } if (this.slip > 0) { this.slip -= dt; const to = V.cx(this.s) + V.safe(this.s) - this.x; this.vx += (clamp(to * 3, -4, 4) - this.vx) * Math.min(1, dt * 6); }
    for (let i = 0; i < V.items.length; i++) {
      const o = V.items[i]; if (o.s < this.s - 8) continue; if (o.s > this.s + 8) break;
      if (o.kind === 'dahan') { if (s0 < o.s && this.s >= o.s) { const who = this.crouch.map((c, k) => (c ? -1 : k)).filter((k) => k >= 0); if (who.length) { this.vs *= 0.55; this.vx *= 0.6; this.hurt(ev, 'dahan'); ev.push({ type: 'bonk', who }); } else ev.push({ type: 'under' }); } continue; }
      const ox = V.cx(o.s) + itemL(o, this.t); let dx = this.x - ox; const ds = this.s - o.s;
      if (o.kind === 'pusaran') { const d = Math.hypot(dx, ds); if (d < o.r) { const k = 1 - d / o.r; this.om += o.spin * (1.2 + 3 * k) * dt; this.vx -= (dx / (d || 1)) * 2.4 * dt; this.vs *= Math.exp(-0.5 * dt); if (!this.passed.has(i)) { this.passed.add(i); ev.push({ type: 'whirl' }); } } continue; }
      if (o.half) dx -= clamp(dx, -o.half, o.half); // batang = kapsul melintang
      const d = Math.hypot(dx, ds), min = o.r + RAFT_R * 0.92; if (d >= min || this.slip > 0) continue;
      let nx = d > 1e-3 ? dx / d : 1, ns = d > 1e-3 ? ds / d : 0; const vn = this.vx * nx + this.vs * ns; this.x += nx * (min - d); this.s += ns * (min - d);
      const free = Math.sign(V.cx(this.s) + V.safe(o.s) - ox) || 1; if (vn < 0) { this.vx -= nx * vn * 1.5; this.vs -= ns * vn * 1.5; this.om += free * 0.5; this.stun = 0.3; if (vn < -2.2) this.hurt(ev, o.kind); else ev.push({ type: 'bump' }); }
      this.vx += free * 5 * dt; // jangan sampai tersangkut di depan batu
      if (this.dead) return ev;
    }
    V.bebek.forEach((b, i) => { if (!this.got.has(i) && Math.abs(b.s - this.s) < 1.7 && Math.abs(V.cx(b.s) + b.l - this.x) < 1.75) { this.got.add(i); this.bebek++; ev.push({ type: 'bebek', i }); } });
    while (this.post < V.posts.length && this.s >= V.posts[this.post]) { this.post++; const add = this.air < AIR; this.air = Math.min(AIR, this.air + 1); ev.push({ type: 'post', n: this.post, add }); }
    if (this.s >= this.def.len) { this.done = true; ev.push({ type: 'finish' }); }
    return ev;
  }
  /** Dahan rendah berikutnya: detik sampai lewat, atau null. */
  branchIn() { for (const o of this.river.items) if (o.kind === 'dahan' && o.s > this.s) { const T = (o.s - this.s) / Math.max(2, this.vs); return T < 3 ? T : null; } return null; }
  /** Saran sisi dayung bila jalur sekarang akan menabrak: 'L' | 'R' | null. */
  advice() {
    const V = this.river, T = 2.6; for (const o of V.items) { if (o.s < this.s + 1 || o.kind === 'dahan') continue; const tt = (o.s - this.s) / Math.max(2, this.vs); if (tt > T) break; const drift = this.vx - V.slope(this.s) * this.vs, l = this.lat + drift * Math.min(tt, 1.2), d = l - itemL(o, this.t); if (Math.abs(d) < o.r + (o.half || 0) + 1.25) return V.safe(o.s) > l ? 'L' : 'R'; } return null;
  }
}
/** Pendayung otomatis (menu dan tes): mengikuti jalur aman. */
export class Pilot {
  constructor({ every = 0.55, power = 1, look = 0.8 } = {}) { Object.assign(this, { every, power, look, wait: 0.4, next: 'L' }); }
  step(dt, r) {
    const V = r.river, q = r.s + Math.max(6, r.vs * this.look), tx = V.cx(q) + V.safe(q), want = Math.atan2(tx - r.x, q - r.s), dir = Math.atan2(r.vx, Math.max(0.5, r.vs)), err = want - r.h * 0.6 - dir * 0.4 - r.om * 0.35; let side = null;
    if ((this.wait -= dt) <= 0) { side = err > 0.09 ? 'L' : err < -0.09 ? 'R' : this.next; this.next = side === 'L' ? 'R' : 'L'; this.wait = this.every; }
    const b = r.branchIn(); return { side, power: this.power, crouch: b !== null && b < 0.5 };
  }
}
export const starsFor = (r) => (r.done ? 1 + (r.t <= r.def.par ? 1 : 0) + (r.bebek >= r.river.bebek.length * 0.7 ? 1 : 0) : 0);

// ---------------------------------------------------------------- kamera
export const shoulderW = (lm, aspect) => Math.hypot((lm[11].x - lm[12].x) * aspect, lm[11].y - lm[12].y);
export function readyCheck(lm, aspect) {
  if (!lm) return { ok: false, hint: 'Berdiri di depan kamera' }; if ((lm[11].visibility ?? 1) < 0.5 || (lm[12].visibility ?? 1) < 0.5) return { ok: false, hint: 'Bahumu belum terlihat' };
  const sw = shoulderW(lm, aspect); if (sw > 0.4) return { ok: false, hint: 'Mundur sedikit' }; if (sw < 0.06) return { ok: false, hint: 'Maju sedikit' };
  const y = (lm[11].y + lm[12].y) / 2; if (y > 0.72) return { ok: false, hint: 'Bahumu terlalu rendah di gambar' }; if (![15, 16].every((w) => lm[w].y < y - sw * 0.4)) return { ok: false, hint: 'Angkat kedua tangan ke atas' };
  return { ok: true, hint: 'Pas! Tahan…' };
}
/** Satu tangan: turun cepat sejauh `need` lebar bahu = satu dayungan; harus naik lagi dulu sebelum dayungan berikutnya. */
export function createStroke({ need = 0.65, rise = 0.35, maxT = 0.75 } = {}) {
  let top = null, t = 0, low = 0, armed = true;
  return { reset() { top = null; armed = true; }, update(y, dt) {
    if (top === null) { top = y; t = 0; low = y; return 0; } t += dt;
    if (!armed) { low = Math.min(low, y); if (y - low > rise) { armed = true; top = y; t = 0; } return 0; }
    if (y >= top - 0.04) { top = Math.max(top, y); if (y > top - 0.04) t = 0; if (y >= top) t = 0; return 0; }
    if (t > maxT) { top += (y - top) * Math.min(1, dt * 6); if (top - y < 0.1) { top = y; t = 0; } } // turun pelan bukan dayungan
    if (top - y >= need && t <= maxT) { armed = false; low = y; return clamp(0.24 / Math.max(0.08, t) + 0.35, 0.7, 1.35); } return 0;
  } };
}
/** Membaca satu pemain dari landmark: dayungan kiri/kanan dan jongkok. fixed = sisi tetap (mode berdua). */
export function createReader(fixed = null) {
  const st = { L: createStroke(), R: createStroke() }; let sw = 0, base = null, low = false, cool = { L: 0, R: 0 };
  return {
    get crouch() { return low; }, reset() { st.L.reset(); st.R.reset(); sw = 0; base = null; low = false; },
    update(lm, aspect, dt) {
      const out = []; cool.L -= dt; cool.R -= dt; if (!lm) return out; const w = shoulderW(lm, aspect); sw = sw ? sw + (w - sw) * Math.min(1, dt * (w > sw ? 3 : 0.6)) : w; const u = Math.max(0.04, sw), cy = (lm[11].y + lm[12].y) / 2, cx = (lm[11].x + lm[12].x) / 2;
      if (base === null) base = cy; const d = (cy - base) / u; low = d > (low ? 0.32 : 0.5); if (!low) base += (cy - base) * (1 - Math.exp(-dt / (cy < base ? 0.5 : 5)));
      for (const [s, i] of [['L', 15], ['R', 16]]) { const q = lm[i]; if (!q || (q.visibility ?? 1) < 0.15) continue; const p = st[s].update((cy - q.y) / u, dt); if (!p) continue; const x = (-(q.x - cx) * aspect) / u, side = fixed || (x < -0.25 ? 'L' : x > 0.25 ? 'R' : s); if (cool[side] > 0) continue; cool[side] = 0.26; out.push({ side, power: p }); }
      return out;
    },
  };
}
