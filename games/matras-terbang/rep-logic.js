// rep-logic.js - penghitung push up / sit up / pull up dari landmark pose, dan jalannya sesi latihan (murni, tanpa DOM).
// p = seberapa jauh gerakan: 0 = posisi awal (lengan lurus / rebahan / menggantung), 1 = gerakan penuh.
export const EX = {
  push: { name: 'Push up', targets: [5, 10, 20], full: 0.74, good: 0.94, atReturn: true, gain: 1, pose: 'Ambil posisi push up, lengan lurus', half: 'Turun lebih rendah' },
  sit: { name: 'Sit up', targets: [8, 12, 20], full: 0.78, good: 0.94, atReturn: false, gain: 1, pose: 'Rebahan menyamping dari kamera', half: 'Bangun lebih tinggi' },
  pull: { name: 'Pull up', targets: [2, 5, 8], full: 0.9, good: 0.98, atReturn: false, gain: 2, pose: 'Gantung di palang, lengan lurus', half: 'Dagu sampai ke palang' },
};
export const LEVELS = ['Ringan', 'Sedang', 'Berat'], ROUNDS = 3, REST = 30, SWAP = 12, CLOCK = 45, AWAY = 15;
export const ZONES = [[0, 'Taman kota'], [6, 'Di atas gedung'], [13, 'Di atas awan'], [23, 'Di atas gunung'], [35, 'Tepi angkasa'], [50, 'Dekat bulan'], [70, 'Antarplanet']];
export const zoneOf = (h) => { let i = 0; while (i < ZONES.length - 1 && h >= ZONES[i + 1][0]) i++; return i; };
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const SIDE = { L: { sh: 11, el: 13, wr: 15, hip: 23, kn: 25 }, R: { sh: 12, el: 14, wr: 16, hip: 24, kn: 26 } }, NEED = { push: ['sh', 'el', 'wr'], sit: ['sh', 'hip'], pull: ['sh', 'el', 'wr'] };
const vis = (q) => q.visibility ?? 1;
/** Ukuran mentah satu bingkai; semua jarak dalam satuan tinggi gambar. */
export function measure(kind, lm, aspect, side) {
  const P = {}, S = SIDE[side]; for (const k in S) P[k] = { x: lm[S[k]].x * aspect, y: lm[S[k]].y, v: vis(lm[S[k]]) };
  const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), seen = Math.min(...NEED[kind].map((k) => P[k].v));
  if (kind === 'sit') { // rata-rata sisi kiri dan kanan: pada rekaman orang asli keduanya bisa berbeda 15 derajat
    let len = 0, deg = 0, legs = 0, ax = 0, ay = 0; for (const k of ['L', 'R']) { const T = SIDE[k], a = lm[T.sh], h = lm[T.hip], dx = (a.x - h.x) * aspect, dy = h.y - a.y; len += Math.hypot(dx, dy) / 2; deg += (Math.atan2(dy, Math.abs(dx)) * 57.3) / 2; legs += (lm[T.kn].y - h.y) / 2; ax += (h.x * aspect) / 2; ay += h.y / 2; } return { seen, len, raw: deg, legs, anchor: { x: ax, y: ay } }; }
  const arm = d(P.sh, P.el) + d(P.el, P.wr), straight = d(P.sh, P.wr) / (arm || 1);
  if (kind === 'push') return { seen, len: arm, raw: P.wr.y - P.sh.y, straight, anchor: P.wr, drop: P.hip.y - P.sh.y };
  const mouth = (lm[9].y + lm[10].y) / 2, o = SIDE[side === 'L' ? 'R' : 'L']; return { seen, len: arm, raw: P.sh.y - P.wr.y, straight, anchor: P.wr, chin: mouth - P.wr.y, other: lm[o.sh].y - lm[o.wr].y };
}
/** Apakah badan sudah di posisi awal? */
export function startCheck(kind, m) {
  if (!m) return { ok: false, hint: 'Badanmu belum terlihat kamera' }; if (m.seen < 0.45) return { ok: false, hint: kind === 'sit' ? 'Bahu dan pinggang harus terlihat' : 'Bahu dan tangan harus terlihat' };
  if (m.len < 0.07) return { ok: false, hint: 'Terlalu jauh, dekatkan kamera' };
  if (kind === 'push') { if (m.drop > 0.6 * m.len || m.raw < 0.45 * m.len) return { ok: false, hint: EX.push.pose }; if (m.straight < 0.88 || m.raw < 0.75 * m.len) return { ok: false, hint: 'Luruskan lenganmu' }; }
  if (kind === 'sit') { if (m.legs > 0.6 * m.len) return { ok: false, hint: EX.sit.pose }; if (m.raw > 34) return { ok: false, hint: 'Rebahkan punggungmu' }; }
  if (kind === 'pull') { if (m.raw < 0.4 * m.len || m.other < 0.2 * m.len) return { ok: false, hint: EX.pull.pose }; if (m.straight < 0.85 || m.raw < 0.72 * m.len) return { ok: false, hint: 'Luruskan lenganmu' }; }
  return { ok: true, hint: 'Pas! Tahan sebentar' };
}
export class RepCounter {
  constructor(kind) { this.kind = kind; this.reset(); }
  reset() { this.on = false; this.p = 0; this.hold = 0; this.bad = 0; this.hint = EX[this.kind].pose; this.side = null; this.peak = 0; this.armed = true; this.moveT = 0; this.ref = 0; this.sig = null; }
  pick(lm) { const sc = (s) => NEED[this.kind].reduce((a, k) => a + vis(lm[SIDE[s][k]]), 0), l = sc('L'), r = sc('R'); if (!this.side || (this.p < 0.2 && Math.abs(l - r) > 0.5)) this.side = l >= r ? 'L' : 'R'; return this.side; }
  /** lm = landmark atau null. Kembali: daftar kejadian on | off | rep | half. */
  update(lm, aspect, dt) {
    const ev = [], E = EX[this.kind], old = this.side, m = lm ? measure(this.kind, lm, aspect, this.pick(lm)) : null;
    if (!this.on) {
      this.p += (0 - this.p) * Math.min(1, dt * 6); const c = startCheck(this.kind, m); this.hint = c.hint; if (!c.ok) { this.hold = Math.max(0, this.hold - dt * 2); return ev; }
      this.hold += dt; const r = this.kind === 'sit' ? m.len : m.raw; this.ref = this.hold > dt * 1.5 ? Math.max(this.ref, r) : r; if (this.hold < 0.3) return ev; // singkat: orang sering langsung bergerak tanpa menahan posisi awal
      this.rest = m.raw; Object.assign(this, { on: true, hold: 0, bad: 0, p: 0, peak: 0, armed: true, moveT: 0, sig: null, ax: m.anchor.x, ay: m.anchor.y }); return [{ type: 'on' }];
    }
    // tumpuan (tangan di lantai/palang, pinggang di matras) harus diam; kalau pindah berarti badan bukan sedang latihan
    if (m && old && old !== this.side) { this.ax = m.anchor.x; this.ay = m.anchor.y; }
    const far = m ? Math.hypot(m.anchor.x - this.ax, m.anchor.y - this.ay) / this.ref : 9, out = !m || m.seen < 0.3 || far > (this.kind === 'sit' ? 0.7 : 0.45) || (this.kind === 'push' && m.drop > 0.95 * this.ref) || (this.kind === 'sit' && m.legs > 0.75 * this.ref);
    if (out) { this.bad += dt; if (this.bad > 1.3) { this.on = false; this.hold = 0; this.side = null; this.ref = 0; ev.push({ type: 'off' }); } return ev; }
    this.bad = 0; const q = Math.min(1, dt * 0.7); this.ax += (m.anchor.x - this.ax) * q; this.ay += (m.anchor.y - this.ay) * q;
    const s = this.kind === 'sit' ? m.raw : m.raw / this.ref; this.sig = this.sig === null ? s : this.sig + (s - this.sig) * (1 - Math.exp(-dt / 0.055));
    if (this.kind !== 'sit' && this.sig > 1) this.ref += (m.raw - this.ref) * Math.min(1, dt * 2);
    if (this.kind === 'sit') this.rest = clamp(this.sig < this.rest ? this.sig : this.rest + (this.sig < this.rest + 14 ? (this.sig - this.rest) * Math.min(1, dt * 0.8) : 0), 0, 34); // sudut rebahan orang ini
    let p = this.kind === 'push' ? (1 - this.sig) / 0.55 : this.kind === 'sit' ? (this.sig - this.rest) / (66 - this.rest) : (1 - this.sig) / 0.68; if (this.kind === 'pull' && m.chin < 0.06 * this.ref && this.sig < 0.6) p = Math.max(p, 0.95);
    this.p = p = clamp(p, 0, 1.1); if (p > 0.2) this.moveT += dt; this.peak = Math.max(this.peak, p); const back = p < (this.kind === 'sit' ? 0.28 : 0.2);
    const rep = () => { const good = this.peak >= E.good && this.moveT >= (E.atReturn ? 0.9 : 0.35); ev.push({ type: 'rep', good, time: this.moveT }); };
    if (E.atReturn) { if (back && this.peak >= 0.35) { if (this.peak >= E.full && this.moveT > 0.3) rep(); else ev.push({ type: 'half' }); } }
    else if (this.armed && p >= E.full && this.moveT > 0.15) { this.armed = false; this.peak = p; this.wait = 0.12; }
    if (this.wait > 0 && (this.wait -= dt) <= 0) rep(); // tunggu sesaat supaya puncak gerakannya terbaca
    if (back) { if (!E.atReturn && this.armed && this.peak >= 0.4) ev.push({ type: 'half' }); this.armed = true; this.peak = 0; this.moveT = 0; }
    this.hint = ''; return ev;
  }
}

/** Sesi: daftar babak (jenis latihan × pemain × ronde). fase: pos (ambil posisi) | go | rest | done. */
export class Session {
  constructor({ ex = ['push'], mode = 'set', level = 0, players = 1 } = {}) {
    Object.assign(this, { ex, mode, level, players }); this.stages = []; for (let r = 0; r < (mode === 'set' ? ROUNDS : 1); r++) for (const e of ex) for (let i = 0; i < players; i++) this.stages.push({ ex: e, round: r, player: i, target: mode === 'set' ? EX[e].targets[level] : 0, reps: 0, good: 0 });
    this.i = 0; this.phase = 'pos'; this.h = Array(players).fill(0); this.streak = 0; this.left = 0; this.away = 0; this.zone = Array(players).fill(0); this.time = 0;
  }
  get cur() { return this.stages[this.i]; } get next() { return this.stages[this.i + 1] || null; }
  total(player, ex = null, key = 'reps') { return this.stages.reduce((a, s) => a + (s.player === player && (!ex || s.ex === ex) ? s[key] : 0), 0); }
  begin() { if (this.phase !== 'pos') return []; this.phase = 'go'; this.left = CLOCK; this.away = 0; this.streak = 0; return [{ type: 'start' }]; }
  rep(good) {
    if (this.phase !== 'go') return []; const s = this.cur, p = s.player; s.reps++; if (good) s.good++; this.streak = good ? this.streak + 1 : 0; this.h[p] += EX[s.ex].gain * (good ? 1.5 : 1); const ev = [{ type: 'rep', n: s.reps, good, left: s.target ? s.target - s.reps : null }], z = zoneOf(this.h[p]);
    if (z > this.zone[p]) { this.zone[p] = z; ev.push({ type: 'zone', z }); } if (s.target && s.reps >= s.target) ev.push(...this.endStage(true)); return ev;
  }
  endStage(full = false) { const n = this.next; if (!n) { this.phase = 'done'; return [{ type: 'done' }]; } this.phase = 'rest'; this.left = n.player !== this.cur.player ? SWAP : REST; return [{ type: 'rest', full, next: n }]; }
  skipRest() { if (this.phase !== 'rest') return []; this.i++; this.phase = 'pos'; this.away = 0; return [{ type: 'pos' }]; }
  /** on = badan sedang di posisi latihan. */
  step(dt, on) {
    if (this.phase === 'rest') { this.left -= dt; return this.left <= 0 ? this.skipRest() : []; } if (this.phase !== 'go') return []; this.time += dt;
    if (this.mode === 'waktu') { const a = Math.ceil(this.left); this.left -= dt; if (this.left <= 0) return this.endStage(true); const b = Math.ceil(this.left); return b !== a && (b === 10 || b <= 3) ? [{ type: 'clock', left: b }] : []; }
    this.away = on ? 0 : this.away + dt; return this.away >= AWAY ? this.endStage(false) : [];
  }
  stars() { if (this.mode === 'waktu') return 0; const want = this.stages.reduce((a, s) => a + s.target, 0), got = this.stages.reduce((a, s) => a + s.reps, 0), k = got / want; return k >= 1 ? 3 : k >= 0.6 ? 2 : k > 0 ? 1 : 0; }
}

// ---------------------------------------------------------------- catatan harian
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export function addLog(log, ex, n, d = new Date()) { if (!n) return log; const k = dayKey(d), o = { ...log, [k]: { ...(log[k] || {}) } }; o[k][ex] = (o[k][ex] || 0) + n; return Object.fromEntries(Object.entries(o).sort().slice(-60)); }
export function week(log, now = new Date()) { return Array.from({ length: 7 }, (_, i) => { const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6 + i), v = log[dayKey(d)] || {}; return { day: 'MSSRKJS'[d.getDay()], n: Object.values(v).reduce((a, b) => a + b, 0), today: i === 6, v }; }); }

// ---------------------------------------------------------------- badan tiruan (tes, demo): landmark dari gerakan 0..1
export function fakeBody(kind, p, { view = 'side', j = () => 0, flip = false, cx = 0.5, size = 1, aspect = 4 / 3 } = {}) {
  const U = 0.36 * size, lm = Array.from({ length: 33 }, () => ({ x: cx, y: 0.5, visibility: 0.9 })), fl = 0.86, put = (i, x, y, v = 0.95) => { lm[i] = { x: cx + ((flip ? -x : x) * U + j()) / aspect, y: fl - y * U + j(), visibility: v }; }, both = (a, b, x, y, dx = 0.02, vb = 0.6) => { put(a, x, y); put(b, x + dx, y, vb); };
  if (kind === 'push') { const sy = 0.56 - 0.36 * p; if (view === 'side') { both(11, 12, 0.6, sy); both(15, 16, 0.62, 0); both(13, 14, 0.6 - 0.24 * p, sy * 0.5 + 0.09 * p); both(23, 24, 0.1, sy * 0.72); both(25, 26, -0.35, sy * 0.4); both(27, 28, -0.75, 0.05); put(9, 0.75, sy + 0.05); put(10, 0.75, sy + 0.05); } else for (const [s, a] of [[-1, 0], [1, 1]]) { put(11 + a, s * 0.2, sy); put(15 + a, s * 0.3, 0); put(13 + a, s * (0.27 + 0.25 * p), sy * 0.5 + 0.02); put(23 + a, s * 0.12, sy * 0.8 + 0.05, 0.4); put(25 + a, s * 0.1, 0.2, 0.3); } }
  if (kind === 'sit') { const a = (6 + 76 * p) * Math.PI / 180, sx = -0.52 * Math.cos(a), sy = 0.1 + 0.52 * Math.sin(a); both(23, 24, 0, 0.1); both(11, 12, sx, sy); both(13, 14, sx + 0.12, sy + 0.12); both(15, 16, sx - 0.02, sy + 0.16); both(25, 26, 0.32, 0.42); both(27, 28, 0.6, 0.04); put(9, sx * 1.35, sy * 1.3); put(10, sx * 1.35, sy * 1.3); }
  if (kind === 'pull') { const sy = 0.95 + 0.4 * p; for (const [s, a] of [[-1, 0], [1, 1]]) { put(15 + a, s * 0.3, 1.52); put(11 + a, s * 0.19, sy); put(13 + a, s * (0.25 + 0.15 * p), (sy + 1.52) / 2 - 0.12 * p); put(23 + a, s * 0.12, sy - 0.5); put(25 + a, s * 0.12, sy - 0.85); put(9 + a, s * 0.03, sy + 0.17); } }
  if (kind === 'stand' || kind === 'raise') { for (const [s, a] of [[-1, 0], [1, 1]]) { put(11 + a, s * 0.2, 1.35); put(13 + a, s * 0.24, kind === 'raise' ? 1.6 : 1.08); put(15 + a, s * 0.24, kind === 'raise' ? 1.88 : 0.82); put(23 + a, s * 0.13, 0.85); put(25 + a, s * 0.13, 0.45); put(9 + a, s * 0.03, 1.52); } }
  return lm;
}
