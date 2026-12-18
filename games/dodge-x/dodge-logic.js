// dodge-logic.js - logika murni "Hindari X!" (tanpa DOM, bisa dites di Node).
// Ruang game: satuan tinggi layar. x 0..ASPECT (kiri layar, sudah dicermin), y 0..1 (atas ke bawah).
export const ASPECT = 16 / 9;
export const START_POINTS = 100, HIT_PENALTY = 10, PASS_BONUS = 5, MAX_ROUND = 10;
export const VIS_MIN = 0.5, TOLERANCE = 0.012, HIT_FRAC = 0.85;
export const ZONE_R_SCALE_2P = 0.8; // 2P: tiap pemain punya set X sendiri di SELURUH layar, jadi X sedikit lebih kecil
export const PHASES = { intro: 1.3, freeze: 1.0, result: 2.4 };

/** Template badan yang HARUS muat di ruang aman: berdiri tegak, atau jongkok. */
export const BODY_TEMPLATES = [
  { id: 'berdiri', w: 0.30, top: 0.12, bottom: 0.96 },
  { id: 'jongkok', w: 0.42, top: 0.42, bottom: 0.96 },
];
export const Y_MIN = 0.13, Y_MAX = 0.97;

const COUNT_1P = [2, 2, 3, 3, 4, 5, 6, 7, 8, 9];
const COUNT_2P = [2, 2, 2, 3, 3, 3, 4, 4, 5, 5];

/** Konfigurasi babak n (1..10). players 1 atau 2 (jumlah X per zona pemain). */
export function roundConfig(n, players = 1) {
  const i = Math.min(MAX_ROUND, Math.max(1, n)) - 1, t = i / (MAX_ROUND - 1);
  const counts = players === 2 ? COUNT_2P : COUNT_1P;
  const zoneW = ASPECT, k = players === 2 ? ZONE_R_SCALE_2P : 1;
  // 2P: tidak ada pembagian layar; tiap pemain punya set X sendiri (berwarna) di seluruh layar
  return { round: i + 1, count: counts[i], r: +((0.15 - 0.055 * t) * k).toFixed(4), time: +(7 - 3 * t).toFixed(3), zoneW };
}
export const hitRadius = (x) => x.r * HIT_FRAC - TOLERANCE;

/** PRNG deterministik (mulberry32) supaya penempatan bisa dites. */
export function makeRng(seed = 1) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function circleHitsRect(cx, cy, rad, x0, y0, x1, y1) {
  const nx = Math.max(x0, Math.min(cx, x1)), ny = Math.max(y0, Math.min(cy, y1));
  return (cx - nx) ** 2 + (cy - ny) ** 2 < rad * rad;
}
/** Cari posisi ruang aman. Mengembalikan daftar {tpl, cx} template yang muat di zona (kosong = tidak ada ruang aman). */
export function safeSpaces(xs, zone, step = 0.02, pad = 0) {
  const out = [];
  for (const tpl of BODY_TEMPLATES) {
    const tw = tpl.w + pad;
    for (let cx = zone.x0 + tw / 2; cx <= zone.x1 - tw / 2 + 1e-9; cx += step) {
      const x0 = cx - tw / 2, x1 = cx + tw / 2;
      if (!xs.some((x) => circleHitsRect(x.x, x.y, hitRadius(x), x0, tpl.top, x1, tpl.bottom))) { out.push({ tpl: tpl.id, cx }); }
    }
  }
  return out;
}
export const hasSafeSpace = (xs, zone, pad = 0) => safeSpaces(xs, zone, 0.02, pad).length > 0;
export const SAFE_PAD = 0.14; // ruang aman nyata: badan + 14% tinggi layar lega saat penempatan

/**
 * Tempatkan `count` buah X berjari-jari r di zona {x0,x1}. Tiap X ditolak bila menutup semua ruang aman,
 * bertumpuk dengan X lain, atau keluar layar. Mengembalikan array {x,y,r}; bisa kurang dari count bila sempit.
 */
export function placeXs({ count, r, zone, rng = Math.random, attempts = 600, avoid = [] }) {
  const xs = [];
  const minX = zone.x0 + r, maxX = zone.x1 - r, minY = Y_MIN + r * 0.6, maxY = Y_MAX - r * 0.6;
  if (maxX <= minX) return xs;
  for (let n = 0; n < count; n++) {
    for (let k = 0; k < attempts; k++) {
      const c = { x: minX + rng() * (maxX - minX), y: minY + rng() * (maxY - minY), r };
      if (xs.some((o) => Math.hypot(o.x - c.x, o.y - c.y) < (o.r + c.r) * 1.05)) continue;
      if (avoid.some((o) => Math.hypot(o.x - c.x, o.y - c.y) < (o.r + c.r) * 1.05)) continue; // set X pemain lain: jangan bertumpuk
      if (!hasSafeSpace([...xs, c], zone, SAFE_PAD)) continue;
      xs.push(c); break;
    }
  }
  return xs;
}

// ------------------------------------------------------------------ tubuh -> titik uji
const NAME = { 0: 'kepala', 11: 'bahu', 12: 'bahu', 13: 'siku', 14: 'siku', 15: 'tangan', 16: 'tangan', 23: 'pinggul', 24: 'pinggul', 25: 'lutut', 26: 'lutut', 27: 'kaki', 28: 'kaki' };
export const LANDMARKS = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];
export const BONES = [[11, 13, 'lengan'], [13, 15, 'lengan'], [12, 14, 'lengan'], [14, 16, 'lengan'], [23, 25, 'kaki'], [25, 27, 'kaki'], [24, 26, 'kaki'], [26, 28, 'kaki'], [11, 12, 'badan'], [23, 24, 'badan'], [11, 23, 'badan'], [12, 24, 'badan']];
const vis = (p) => (p && p.visibility !== undefined ? p.visibility : 1);
export const toGame = (p) => ({ x: (1 - p.x) * ASPECT, y: p.y });

/** Titik-titik tubuh dari 33 landmark MediaPipe mentah: tiap landmark, titik sepanjang tulang, dan cincin kepala. */
export function bodyPoints(lm, samples = 5) {
  const pts = [];
  if (!lm || lm.length < 29) return pts;
  for (const i of LANDMARKS) if (lm[i] && vis(lm[i]) >= VIS_MIN) pts.push({ ...toGame(lm[i]), part: NAME[i] });
  for (const [a, b, part] of BONES) {
    if (!lm[a] || !lm[b] || vis(lm[a]) < VIS_MIN || vis(lm[b]) < VIS_MIN) continue;
    const p = toGame(lm[a]), q = toGame(lm[b]);
    for (let s = 1; s < samples; s++) { const t = s / samples; pts.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, part }); }
  }
  if (lm[0] && vis(lm[0]) >= VIS_MIN) {
    const h = toGame(lm[0]);
    let hr = 0.05;
    if (lm[11] && lm[12] && vis(lm[11]) >= VIS_MIN && vis(lm[12]) >= VIS_MIN) { const a = toGame(lm[11]), b = toGame(lm[12]); hr = Math.max(0.04, Math.min(0.08, Math.hypot(a.x - b.x, a.y - b.y) * 0.4)); }
    for (let k = 0; k < 8; k++) pts.push({ x: h.x + Math.cos((k * Math.PI) / 4) * hr, y: h.y + Math.sin((k * Math.PI) / 4) * hr, part: 'kepala' });
  }
  return pts;
}

/** Uji sentuhan: returns [{hit, parts:[nama unik], points:[{x,y,part}]}] sejajar dengan xs. */
export function hitTest(points, xs) {
  return xs.map((x) => {
    const rad = hitRadius(x), hp = points.filter((p) => Math.hypot(p.x - x.x, p.y - x.y) <= rad);
    return { hit: hp.length > 0, parts: [...new Set(hp.map((p) => p.part))], points: hp };
  });
}

// ------------------------------------------------------------------ skor
/** Terapkan hasil scan ke pemain. touched = jumlah X unik yang kena. visible=false => dihitung 1 X (hilang dari kamera). */
export function scoreRound(player, touched, visible = true) {
  const t = visible ? touched : Math.max(1, touched);
  const penalty = t * HIT_PENALTY;
  const before = player.points;
  player.points = Math.max(0, player.points - penalty);
  let bonus = 0;
  if (t === 0) { bonus = PASS_BONUS; player.points += bonus; player.passed = (player.passed || 0) + 1; }
  player.alive = player.points > 0;
  return { touched: t, penalty: before - (player.points - bonus), bonus, points: player.points, passed: t === 0 };
}

export function winner(players) {
  if (players.length < 2) return -1;
  const [a, b] = players.map((p) => p.points);
  return a === b ? -1 : a > b ? 0 : 1;
}

// ------------------------------------------------------------------ mesin status fase
/** intro -> count -> freeze -> result -> (intro babak berikut | over). tick(dt) mengembalikan nama fase baru bila berganti. */
export class Machine {
  constructor(players = 1) { this.players = players; this.reset(); }
  reset() { this.phase = 'idle'; this.t = 0; this.round = 0; this.cfg = null; this.over = false; this.overReason = ''; }
  start() { this.round = 0; this.over = false; this.overReason = ''; return this.nextRound(); }
  nextRound() { this.round++; this.cfg = roundConfig(this.round, this.players); this.phase = 'intro'; this.t = 0; return 'intro'; }
  get duration() { return this.phase === 'count' ? this.cfg.time : PHASES[this.phase] || 0; }
  get left() { return Math.max(0, this.duration - this.t); }
  get progress() { return this.duration ? Math.min(1, this.t / this.duration) : 0; }
  tick(dt) {
    if (this.phase === 'idle' || this.phase === 'over') return null;
    this.t += dt;
    if (this.t < this.duration) return null;
    this.t = 0;
    if (this.phase === 'intro') return (this.phase = 'count');
    if (this.phase === 'count') return (this.phase = 'freeze');
    if (this.phase === 'freeze') return (this.phase = 'result');
    if (this.phase === 'result') return this.afterResult ? this.afterResult() : this.finishResult(false);
    return null;
  }
  /** Dipanggil saat fase result selesai. allDead = semua pemain 0 poin. */
  finishResult(allDead) {
    if (allDead) { this.over = true; this.overReason = 'habis'; return (this.phase = 'over'); }
    if (this.round >= MAX_ROUND) { this.over = true; this.overReason = 'selesai'; return (this.phase = 'over'); }
    return this.nextRound();
  }
}
