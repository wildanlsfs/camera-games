// golem-anim.js - animasi golem sebagai fungsi murni dari waktu (tanpa THREE, bisa dites).
// Setiap aksi = deretan POSE KUNCI bertahap (antisipasi → penumpukan → lepas cepat → dampak → follow-through → pulih),
// mengikuti prinsip animasi sihir/serangan: tarikan lambat + lepas sangat cepat = terasa kuat.
// Konvensi sudut (rad), model menghadap +z:
//   lean/head/alx/arx: putar sumbu X; NEGATIF = maju/naik (lengan terangkat ke depan-atas), POSITIF = ke belakang.
//   lean (torso) kebalikannya: POSITIF = membungkuk ke depan. ale/are (siku): negatif = menekuk ke depan.
//   llh/lrh (pinggul kaki): negatif = kaki maju. llk/lrk (lutut): positif = menekuk ke belakang.
//   alz/arz: lengan membuka ke samping (positif = keluar untuk kedua sisi). sink: turun ke tanah (m). fall: rebah ke depan (rad).
export const FIELDS = ['drop', 'sink', 'fall', 'lean', 'twist', 'sway', 'head', 'alx', 'alz', 'ale', 'arx', 'arz', 'are', 'llh', 'llk', 'lrh', 'lrk'];
export const IDLE = { drop: 0, sink: 0, fall: 0, lean: 0.14, twist: 0, sway: 0, head: 0.06, alx: -0.06, alz: 0.2, ale: -0.3, arx: -0.06, arz: 0.2, are: -0.3, llh: 0, llk: 0.06, lrh: 0, lrk: 0.06 };

const clamp01 = (v) => Math.max(0, Math.min(1, v));
export const EASE = { lin: (k) => k, in: (k) => k * k * k, out: (k) => 1 - Math.pow(1 - k, 3), inout: (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2) };
export const full = (p = {}) => ({ ...IDLE, ...p });
export const mix = (a, b, k) => { const o = {}; for (const f of FIELDS) o[f] = a[f] + (b[f] - a[f]) * k; return o; };
/** Tambah selisih (delta = pose − IDLE) dengan bobot w ke pose dasar. */
export function addDelta(base, pose, w) { const o = { ...base }; for (const f of FIELDS) o[f] += (pose[f] - IDLE[f]) * w; return o; }

/** keys: [{t, p, e}] urut waktu; e = easing menuju kunci ini. Di luar rentang = kunci pertama/terakhir. */
export function sample(keys, t) {
  const ks = keys.map((k) => ({ t: k.t, p: full(k.p), e: k.e || 'inout' }));
  if (t <= ks[0].t) return ks[0].p;
  for (let i = 1; i < ks.length; i++) if (t <= ks[i].t) { const a = ks[i - 1], b = ks[i], k = EASE[b.e]((t - a.t) / (b.t - a.t || 1)); return mix(a.p, b.p, clamp01(k)); }
  return ks[ks.length - 1].p;
}

// ---------------------------------------------------------------- serangan: banting dua kepalan
// Tahap: 1 antisipasi (menarik lengan ke belakang, jongkok) → 2 angkat & tahan (gemetar, bercahaya) → 3 BANTING cepat → 4 dampak (menekan) → 5 follow-through (memantul) → 6 pulih.
export const ATTACK = { anticT: 0.35, topT: 1.4, impactT: 1.5, total: 2.7 };
const UP = { drop: 0.05, lean: -0.42, head: -0.34, alx: -2.9, arx: -2.9, ale: -0.3, are: -0.3, alz: 0.3, arz: 0.3, llk: 0.08, lrk: 0.08 };
const HIT = { drop: -0.3, lean: 0.62, head: 0.38, alx: -0.5, arx: -0.5, ale: -0.2, are: -0.2, alz: 0.15, arz: 0.15, llh: -0.35, lrh: -0.35, llk: 0.6, lrk: 0.6 };
export const ATTACK_KEYS = [
  { t: 0, p: {} },
  // 1. antisipasi: lengan ditarik ke belakang, badan menunduk/jongkok
  { t: ATTACK.anticT, e: 'out', p: { drop: -0.16, lean: -0.05, head: -0.05, alx: 0.55, arx: 0.55, ale: -0.5, are: -0.5, alz: 0.45, arz: 0.45, llk: 0.35, lrk: 0.35, llh: -0.15, lrh: -0.15 } },
  // 2. penumpukan LAMBAT: lengan terangkat tinggi, tubuh melengkung ke belakang, cahaya inti naik
  { t: 1.25, e: 'inout', p: UP },
  { t: ATTACK.topT, e: 'lin', p: { ...UP, drop: 0.06, alx: -3.0, arx: -3.0 } },
  // 3. BANTING sangat cepat + 4. dampak (tubuh menekan ke bawah)
  { t: ATTACK.impactT, e: 'out', p: HIT },
  { t: 1.62, e: 'lin', p: { ...HIT, drop: -0.32 } },
  // 5. follow-through: lengan memantul sedikit, badan perlahan tegak
  { t: 1.95, e: 'out', p: { drop: -0.12, lean: 0.34, head: 0.1, alx: -0.95, arx: -0.95, ale: -0.4, are: -0.4, alz: 0.25, arz: 0.25, llh: -0.15, lrh: -0.15, llk: 0.3, lrk: 0.3 } },
  // 6. pulih
  { t: ATTACK.total, e: 'inout', p: {} },
];
/** Cahaya inti 0..1: naik saat menumpuk, kilat di dampak, lalu padam. */
export function attackGlow(t) { if (t < ATTACK.anticT) return 0.25; if (t < ATTACK.topT) return 0.25 + 0.75 * ((t - ATTACK.anticT) / (ATTACK.topT - ATTACK.anticT)); if (t < ATTACK.impactT + 0.3) return 1; return Math.max(0.2, 1 - (t - ATTACK.impactT - 0.3) / 0.8); }
export function attackPose(t) {
  const p = sample(ATTACK_KEYS, t);
  if (t > 1.25 && t < ATTACK.topT) { const tr = Math.sin(t * 70) * 0.025; p.alx += tr; p.arx -= tr; } // gemetar menahan tenaga
  return p;
}

// ---------------------------------------------------------------- jalan berat
/** phase = siklus langkah (1.0 = sepasang langkah). Badan paling rendah saat kaki membuka, condong & memutar mengikuti langkah. */
export function walkPose(phase) {
  const a = phase * Math.PI * 2, s = Math.sin(a), c = Math.cos(a), c2 = Math.cos(a + Math.PI);
  return full({
    drop: -0.08 * Math.abs(s), lean: 0.2 + 0.03 * Math.cos(2 * a), twist: 0.2 * s, sway: 0.06 * s, head: 0.06 - 0.04 * Math.cos(2 * a),
    llh: -0.55 * s, lrh: 0.55 * s, llk: 0.12 + 0.55 * Math.max(0, c), lrk: 0.12 + 0.55 * Math.max(0, c2),
    alx: -0.1 + 0.42 * s, arx: -0.1 - 0.42 * s, ale: -0.4, are: -0.4, alz: 0.22 + 0.04 * Math.abs(s), arz: 0.22 + 0.04 * Math.abs(s),
  });
}
export function idlePose(t) { const b = Math.sin(t * 2.2), p = full(); p.lean += 0.025 * b; p.alz += 0.03 * b; p.arz += 0.03 * b; p.head += 0.02 * Math.sin(t * 1.3); p.drop = -0.01 * (1 - b) * 0.5; return p; }

// ---------------------------------------------------------------- kena pukulan (dipakai sebagai selisih di atas pose lain)
export const HURT_KEYS = [
  { t: 0, p: {} },
  { t: 0.07, e: 'out', p: { lean: -0.5, head: -0.4, alx: 0.35, arx: 0.35, drop: -0.05, twist: 0.2 } },
  { t: 0.38, e: 'out', p: {} },
];
export const HURT_T = 0.38;
export const hurtPose = (t) => sample(HURT_KEYS, t);

// ---------------------------------------------------------------- mati: terhuyung → lutut menekuk → rebah → tenggelam jadi puing
export const DEATH_KEYS = [
  { t: 0, p: {} },
  { t: 0.18, e: 'out', p: { lean: -0.55, head: -0.45, alx: 0.7, arx: 0.7, ale: -0.2, are: -0.2, drop: -0.06 } },
  { t: 0.65, e: 'in', p: { drop: -0.8, lean: 0.55, head: 0.6, alx: 0.1, arx: 0.1, alz: 0.35, arz: 0.35, llh: -1.0, lrh: -0.8, llk: 1.5, lrk: 1.4 } },
  { t: 1.05, e: 'in', p: { drop: -0.95, fall: 1.2, lean: 0.8, head: 0.7, alx: 0.4, arx: 0.4, alz: 0.5, arz: 0.5, llh: -1.0, lrh: -0.8, llk: 1.5, lrk: 1.4 } },
  { t: 1.7, e: 'inout', p: { drop: -0.95, fall: 1.2, sink: 1.7, lean: 0.8, head: 0.7, alx: 0.4, arx: 0.4, alz: 0.5, arz: 0.5, llh: -1.0, lrh: -0.8, llk: 1.5, lrk: 1.4 } },
];
export const DEATH_T = 1.7;
export const deathPose = (t) => sample(DEATH_KEYS, t);

// ---------------------------------------------------------------- muncul dari tanah
export const SPAWN_KEYS = [
  { t: 0, p: { sink: 2.4, lean: 0.55, head: 0.5, alx: 0.5, arx: 0.5, alz: 0.4, arz: 0.4 } },
  { t: 0.75, e: 'out', p: { sink: 0, lean: 0.35, head: 0.3, alx: 0.25, arx: 0.25, alz: 0.35, arz: 0.35 } },
  { t: 1.15, e: 'inout', p: {} },
];
export const SPAWN_T = 1.15;
export const spawnPose = (t) => sample(SPAWN_KEYS, t);
