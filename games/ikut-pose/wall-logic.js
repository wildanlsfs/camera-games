// wall-logic.js - logika murni game "Tembus Dinding" (tanpa DOM, bisa dites di Node):
// penilaian saat dinding sampai, aturan co-op, level/gelombang, perspektif dinding, bintang.
import { POSES } from './pose-lib.js';

export const WAVE_SIZE = 10, MAX_LIVES = 3, MAX_COMBO = 5;
export const WINDOW_SEC = 0.25;                       // jendela penilaian: skor terbaik di 0,25 dtk terakhir sebelum dinding sampai
export const MATCH = { klasik: 68, senam: 58 };       // ambang cocok
export const PERFECT = 88;                            // ambang "Sempurna"
export const Z_FAR = 9;                               // jarak awal dinding (1 = sampai di layar)

/** Skala dinding 0..1 menurut progres waktu p (perspektif: lambat di jauh, cepat saat dekat). */
export const wallScale = (p) => 1 / (Z_FAR - Math.min(1, Math.max(0, p)) * (Z_FAR - 1));

/** Simpan skor kemiripan berstempel waktu; buang yang lebih tua dari `keep` detik. */
export function pushHist(hist, t, score, keep = 1.2) {
  hist.push({ t, s: score });
  while (hist.length && hist[0].t < t - keep) hist.shift();
  return hist;
}
/** Skor terbaik dalam jendela [tArrive-win, tArrive]. */
export function bestInWindow(hist, tArrive, win = WINDOW_SEC) {
  let b = 0;
  for (const h of hist) if (h.t >= tArrive - win && h.t <= tArrive + 1e-6 && h.s > b) b = h.s;
  return b;
}
export const judge = (best, variant = 'klasik') => (best >= PERFECT ? 'perfect' : best >= (MATCH[variant] ?? MATCH.klasik) ? 'ok' : 'miss');
/** Bonus cepat: pose sudah cocok terus-menerus sejak jauh sebelum dinding sampai. */
export const isEarly = (streakStart, tArrive, travel) => streakStart !== null && streakStart !== undefined && tArrive - streakStart >= Math.max(0.9, travel * 0.45);

/**
 * Aturan skor/nyawa untuk satu dinding. results = [{kind:'perfect'|'ok'|'miss', early}] (satu per pemain).
 * Semua cocok = 'full' (combo naik, skor x combo, 2P: bonus kompak). Sebagian cocok (2P) = 'half': yang cocok dapat skor dasar,
 * combo reset, 1 nyawa hilang. Tidak ada yang cocok = 'none'. Satu nyawa hilang jika ada yang gagal (tidak berlaku di Senam).
 */
export function resolveWall(results, st) {
  const n = results.length, ok = results.map((r) => r.kind !== 'miss'), nOk = ok.filter(Boolean).length;
  const outcome = nOk === n ? 'full' : nOk > 0 ? 'half' : 'none';
  let combo = st.combo, mult = 1, team = 0;
  if (outcome === 'full') { combo++; mult = Math.min(MAX_COMBO, combo); if (n > 1) team = 40 * mult; } else combo = 0;
  const base = (r) => 100 + (r.kind === 'perfect' ? 50 : 0) + (r.early ? 30 : 0);
  const gains = results.map((r, i) => (ok[i] ? Math.round(base(r) * mult) + team : 0));
  const lifeLost = st.variant !== 'senam' && outcome !== 'full';
  const lives = lifeLost ? Math.max(0, st.lives - 1) : st.lives;
  return { outcome, combo, mult, team, gains, total: gains.reduce((a, b) => a + b, 0), lives, lifeLost, perfectAll: results.every((r) => r.kind === 'perfect') };
}

export const starsFor = (cleared, total = WAVE_SIZE) => { const r = total ? cleared / total : 0; return r >= 0.9 ? 3 : r >= 0.7 ? 2 : r >= 0.5 ? 1 : 0; };

// ---------------------------------------------------------------- level & gelombang
export function levelConfig(level, variant = 'klasik') {
  if (variant === 'senam') return { travel: 6.5, rest: 1.4, poseLevel: Math.min(3, level), doubleChance: 0, tolScale: 1.35 };
  return {
    travel: Math.max(1.7, 4 - 0.4 * (level - 1)),     // detik dinding terbang
    rest: Math.max(0.5, 1 - 0.07 * (level - 1)),      // jeda setelah dinding pecah sebelum dinding berikutnya muncul
    poseLevel: Math.min(3, level),                    // 1 lengan, 2 + badan miring, 3 + kaki
    doubleChance: level < 3 ? 0 : Math.min(0.4, 0.15 * (level - 2)),
    tolScale: 1,
  };
}
export function pickPose(poseLevel, avoidIds = [], rng = Math.random) {
  const pool = POSES.filter((p) => p.level <= poseLevel && !avoidIds.includes(p.id));
  const top = pool.filter((p) => p.level === poseLevel);
  const use = top.length && rng() < 0.55 ? top : pool;
  return use[Math.floor(rng() * use.length) % use.length];
}
/** Gelombang 10 dinding. Tiap dinding {poses:[pose per pemain], chain:bool}. chain = dinding kedua dari pasangan "dinding ganda". */
export function buildWave(level, variant = 'klasik', nPlayers = 1, rng = Math.random) {
  const cfg = levelConfig(level, variant), walls = [];
  let avoid = [];
  for (let i = 0; i < WAVE_SIZE; i++) {
    const chain = i > 0 && !walls[i - 1].chain && rng() < cfg.doubleChance;
    const poses = [pickPose(cfg.poseLevel, avoid, rng)];
    if (nPlayers === 2) poses.push(rng() < 0.5 ? poses[0] : pickPose(cfg.poseLevel, [poses[0].id, ...avoid], rng));
    avoid = poses.map((p) => p.id);
    walls.push({ poses, chain });
  }
  return walls;
}
/** Jadwal muncul/sampai tiap dinding (detik sejak awal ronde). Dinding ganda muncul di tengah perjalanan dinding pertama. */
export function planSpawns(walls, cfg) {
  let prevSpawn = 0, prevArrive = 0;
  return walls.map((w, i) => {
    const spawnAt = i === 0 ? 0 : w.chain ? prevSpawn + Math.max(1.1, cfg.travel * 0.45) : prevArrive + cfg.rest;
    const arriveAt = spawnAt + cfg.travel;
    prevSpawn = spawnAt; prevArrive = arriveAt;
    return { ...w, spawnAt, arriveAt };
  });
}
