// look.js - gerak kepala -> arah pandang orang pertama (murni). Tujuan: pemain TIDAK perlu berpaling jauh dari layar.
//  - Menoleh kiri/kanan = KECEPATAN putar (joystick kepala): menoleh sedikit lalu tahan = terus berputar, kembali lurus = berhenti.
//  - Mendongak/menunduk = sudut mutlak dengan penguat, dibatasi.
export const LOOK = { dead: 0.035, full: 0.15, maxRate: 1.3, pitchGain: 4.5, pitchMax: 0.8, pitchDead: 0.012, tau: 0.08, yawFlip: false, pitchFlip: false };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** Dari 478 landmark wajah (gambar MENTAH): yaw = posisi hidung di antara tepi pipi (0 = lurus; positif = hidung ke kanan gambar = pemain menoleh ke KIRI); pitch = hidung di antara garis mata & mulut. */
export function faceRatios(f) {
  if (!f || f.length < 455) return null;
  const n = f[1], a = f[234], b = f[454], xl = Math.min(a.x, b.x), xr = Math.max(a.x, b.x), wd = xr - xl;
  const ey = (f[33].y + f[263].y) / 2, dy = f[13].y - ey;
  if (wd < 1e-3 || dy < 1e-3) return null;
  return { yaw: (n.x - xl) / wd - 0.5, pitch: (n.y - ey) / dy };
}
const curve = (d, dead, full) => { const a = Math.abs(d); if (a < dead) return 0; return Math.sign(d) * Math.min(1, Math.pow((a - dead) / (full - dead), 1.3)); };
export function createLook(cfg = {}) {
  const c = { ...LOOK, ...cfg }; let n = null, sy = 0, sp = 0, pitch = 0;
  return {
    cfg: c,
    get neutral() { return n; },
    calibrate(samples) { if (!samples.length) return false; n = { yaw: samples.reduce((s, r) => s + r.yaw, 0) / samples.length, pitch: samples.reduce((s, r) => s + r.pitch, 0) / samples.length }; sy = sp = 0; pitch = 0; return true; },
    setNeutral(r) { n = { ...r }; sy = sp = 0; },
    /** r = rasio wajah terbaru atau null. Mengembalikan {yawRate (rad/dtk, + = kiri), pitch (rad, + = atas), dy, dp}. */
    update(r, dt) {
      if (!n || !r) { sy *= 0.9; return { yawRate: 0, pitch, dy: sy, dp: sp }; }
      const k = 1 - Math.exp(-dt / c.tau);
      sy += ((r.yaw - n.yaw) * (c.yawFlip ? -1 : 1) - sy) * k; sp += ((r.pitch - n.pitch) * (c.pitchFlip ? -1 : 1) - sp) * k;
      const dp = Math.abs(sp) < c.pitchDead ? 0 : sp - Math.sign(sp) * c.pitchDead;
      pitch = clamp(-dp * c.pitchGain, -c.pitchMax, c.pitchMax);
      return { yawRate: curve(sy, c.dead, c.full) * c.maxRate, pitch, dy: sy, dp: sp };
    },
  };
}
