// pose-lib.js - pustaka pose + pencocokan berbasis sudut segmen (tanpa DOM, bisa dites di Node).
// Koordinat landmark = format MediaPipe mentah (x,y 0..1, kamera TIDAK dicermin). Di sini dicerminkan dulu
// supaya "kiri" = kiri layar seperti cermin (landmark 15/11/23 = tangan/bahu/pinggul kiri pemain = kiri layar).
// Sudut: derajat di ruang layar, 0 = ke kanan, 90 = ke bawah, -90 = ke atas. Pose TIDAK memakai piksel,
// hanya arah segmen, jadi tidak tergantung jarak/tinggi pemain.

export const ASPECT = 16 / 9;
export const SEGS = ['lua', 'lla', 'rua', 'rla', 'lth', 'lsh', 'rth', 'rsh', 'torso'];
export const SEG_LM = { lua: [11, 13], lla: [13, 15], rua: [12, 14], rla: [14, 16], lth: [23, 25], lsh: [25, 27], rth: [24, 26], rsh: [26, 28] };
export const DEFAULT = { lua: 95, lla: 95, rua: 85, rla: 85, lth: 96, lsh: 96, rth: 84, rsh: 84, torso: 0 };
export const WEIGHT = { lua: 1, lla: 1, rua: 1, rla: 1, lth: 1, lsh: 1, rth: 1, rsh: 1, torso: 3 };
export const TOL = { limb: [18, 58], torso: [8, 26] }; // [penuh, nol] dalam derajat (ramah anak)
export const VIS_MIN = 0.5;
export const OK_SEG = 75, NEAR_SEG = 40;

export const norm = (a) => { a %= 360; if (a > 180) a -= 360; if (a <= -180) a += 360; return a; };
export const mir = (a) => norm(180 - a);
export const angDiff = (a, b) => Math.abs(norm(a - b));

// ---------------------------------------------------------------- pustaka pose
const poses = [];
function def(id, name, level, a, l, lean) {
  const spec = { id, name, level, ang: {} };
  if (a) Object.assign(spec.ang, { lua: a[0], lla: a[1], rua: a[2] ?? mir(a[0]), rla: a[3] ?? mir(a[1]) });
  if (l) Object.assign(spec.ang, { lth: l[0], lsh: l[1], rth: l[2] ?? mir(l[0]), rsh: l[3] ?? mir(l[1]) });
  if (lean !== undefined) spec.ang.torso = lean;
  poses.push(spec);
}
// Level 1: lengan saja
def('tangan-atas', 'Tangan di atas!', 1, [-100, -100]);
def('huruf-t', 'Bentuk huruf T', 1, [180, 180]);
def('pinggang', 'Tangan di pinggang', 1, [140, 70]); // siku keluar, tangan di pinggul
def('kiri-naik', 'Angkat tangan kiri', 1, [-100, -100, 85, 85]);
def('kanan-naik', 'Angkat tangan kanan', 1, [95, 95, -80, -80]);
def('peluk', 'Peluk badanmu', 1, [100, 10]);
def('t-kiri', 'Rentangkan tangan kiri', 1, [180, 180, 85, 85]);
def('t-kanan', 'Rentangkan tangan kanan', 1, [95, 95, 0, 0]);
def('serong-turun', 'Tangan serong ke bawah', 1, [135, 135]);
// Level 2: lengan + badan miring
def('condong-kiri', 'Condong ke kiri', 2, [-112, -112, -112, -112], null, -22);
def('condong-kanan', 'Condong ke kanan', 2, [-68, -68, -68, -68], null, 22);
def('atas-bawah', 'Kiri atas, kanan bawah', 2, [-135, -135, 45, 45]);
def('bawah-atas', 'Kiri bawah, kanan atas', 2, [135, 135, -45, -45]);
def('huruf-y', 'Bentuk huruf Y', 2, [-135, -135, -45, -45]);
def('silang-x', 'Tangan di dada', 2, [105, -40]); // siku keluar, lengan bawah naik ke dada
def('tangan-kepala', 'Tangan di kepala', 2, [180, -80]);
def('siku-siku', 'Kiri atas, kanan lurus', 2, [-100, -100, 0, 0]);
// Level 3: kaki
def('bangau-kiri', 'Bangau: angkat kaki kiri', 3, [180, 180], [160, 100, 84, 84]);
def('bangau-kanan', 'Bangau: angkat kaki kanan', 3, [180, 180], [96, 96, 20, 80]);
def('kuda-kuda', 'Kuda-kuda lebar', 3, [140, 70], [125, 95]);
def('jongkok', 'Jongkok', 3, [145, 145], [155, 90]);
def('bintang', 'Bintang!', 3, [-135, -135, -45, -45], [120, 120]);
def('pesawat', 'Pesawat terbang', 3, [180, 180], [145, 145]);
def('pohon-kiri', 'Pohon: kaki kiri naik', 3, [-100, -100, -80, -80], [160, 100, 84, 84]);
def('pohon-kanan', 'Pohon: kaki kanan naik', 3, [-100, -100, -80, -80], [96, 96, 20, 80]);
export const POSES = poses;
export const poseById = (id) => poses.find((p) => p.id === id);

// ---------------------------------------------------------------- figur sintetis (juga dipakai untuk menggambar)
export const BODY = { sw: 0.11, hw: 0.07, torso: 0.3, ua: 0.15, fa: 0.14, th: 0.22, sh: 0.22, head: 0.13 };

/** Titik-titik tubuh (ruang layar, satuan = tinggi layar) dari sudut segmen. */
export function buildFigure(angles, o = {}) {
  const a = { ...DEFAULT, ...angles };
  const sc = o.scale ?? 1, cx = o.cx ?? ASPECT / 2, cy = o.cy ?? 0.55;
  const rad = (d) => (d * Math.PI) / 180;
  const lean = rad(a.torso);
  const up = [Math.sin(lean), -Math.cos(lean)], perp = [Math.cos(lean), Math.sin(lean)];
  const hip = [cx, cy];
  const add = (p, d, len) => [p[0] + Math.cos(rad(d)) * len * sc, p[1] + Math.sin(rad(d)) * len * sc];
  const sMid = [hip[0] + up[0] * BODY.torso * sc, hip[1] + up[1] * BODY.torso * sc];
  const P = {};
  P.lh = [hip[0] - BODY.hw * sc, hip[1]]; P.rh = [hip[0] + BODY.hw * sc, hip[1]];
  P.ls = [sMid[0] - perp[0] * BODY.sw * sc, sMid[1] - perp[1] * BODY.sw * sc];
  P.rs = [sMid[0] + perp[0] * BODY.sw * sc, sMid[1] + perp[1] * BODY.sw * sc];
  P.le = add(P.ls, a.lua, BODY.ua); P.lw = add(P.le, a.lla, BODY.fa);
  P.re = add(P.rs, a.rua, BODY.ua); P.rw = add(P.re, a.rla, BODY.fa);
  P.lk = add(P.lh, a.lth, BODY.th); P.la = add(P.lk, a.lsh, BODY.sh);
  P.rk = add(P.rh, a.rth, BODY.th); P.ra = add(P.rk, a.rsh, BODY.sh);
  P.head = [sMid[0] + up[0] * 0.13 * sc, sMid[1] + up[1] * 0.13 * sc];
  P.hip = hip; P.sMid = sMid;
  return P;
}

/** Landmark MediaPipe mentah (33 titik) dari sebuah pose. opts: scale, cx, cy (cx/cy dalam ruang layar), vis {idx:visibility}. */
export function synthLandmarks(pose, o = {}) {
  const angles = pose.ang ? pose.ang : pose;
  const P = buildFigure(angles, o);
  const pts = { 0: P.head, 11: P.ls, 12: P.rs, 13: P.le, 14: P.re, 15: P.lw, 16: P.rw, 23: P.lh, 24: P.rh, 25: P.lk, 26: P.rk, 27: P.la, 28: P.ra };
  const lm = [];
  for (let i = 0; i < 33; i++) {
    const p = pts[i] || P.sMid;
    lm.push({ x: 1 - p[0] / ASPECT, y: p[1], z: 0, visibility: o.vis && o.vis[i] !== undefined ? o.vis[i] : 1 });
  }
  return lm;
}

// ---------------------------------------------------------------- pengukuran + pencocokan
const vis = (p) => (p && p.visibility !== undefined ? p.visibility : 1);
const toScreen = (p, aspect) => ({ x: (1 - p.x) * aspect, y: p.y });

/** Sudut tiap segmen dari landmark mentah. Segmen dengan titik visibility rendah = null. */
export function measure(lm, aspect = ASPECT) {
  const out = {};
  if (!lm || lm.length < 29) { SEGS.forEach((s) => (out[s] = null)); return out; }
  for (const s of SEGS) {
    if (s === 'torso') {
      const ids = [11, 12, 23, 24];
      if (ids.some((i) => !lm[i] || vis(lm[i]) < VIS_MIN)) { out.torso = null; continue; }
      const sm = toScreen({ x: (lm[11].x + lm[12].x) / 2, y: (lm[11].y + lm[12].y) / 2 }, aspect);
      const hm = toScreen({ x: (lm[23].x + lm[24].x) / 2, y: (lm[23].y + lm[24].y) / 2 }, aspect);
      out.torso = (Math.atan2(sm.x - hm.x, hm.y - sm.y) * 180) / Math.PI; // 0 tegak, + miring ke kanan layar
      continue;
    }
    const [i, j] = SEG_LM[s];
    if (!lm[i] || !lm[j] || vis(lm[i]) < VIS_MIN || vis(lm[j]) < VIS_MIN) { out[s] = null; continue; }
    const p = toScreen(lm[i], aspect), q = toScreen(lm[j], aspect);
    out[s] = (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI;
  }
  return out;
}

export function segScore(err, kind, tolScale = 1) {
  const [t1, t2] = TOL[kind];
  const a = t1 * tolScale, b = t2 * tolScale;
  if (err <= a) return 100;
  if (err >= b) return 0;
  return (100 * (b - err)) / (b - a);
}

/**
 * Cocokkan landmark pemain dengan pose target.
 * Mengembalikan {score 0..100, unseen, visibleFrac, segs:{seg:{score,err,state,target,actual}}}.
 * Hanya segmen yang didefinisikan pose yang dihitung; segmen tak terlihat diabaikan (state 'hidden').
 * Bila < 45% bobot terlihat, score = 0 dan unseen = true.
 */
export function matchPose(pose, lm, opts = {}) {
  const aspect = opts.aspect ?? ASPECT, tolScale = opts.tolScale ?? 1;
  const actual = measure(lm, aspect);
  const segs = {};
  let wSum = 0, wAll = 0, sSum = 0, minS = 100;
  for (const s of SEGS) {
    const target = pose.ang[s];
    if (target === undefined) continue;
    const w = WEIGHT[s];
    wAll += w;
    if (actual[s] === null) { segs[s] = { score: 0, err: null, state: 'hidden', target, actual: null }; continue; }
    const err = angDiff(actual[s], target);
    const sc = segScore(err, s === 'torso' ? 'torso' : 'limb', tolScale);
    segs[s] = { score: sc, err, state: sc >= OK_SEG ? 'ok' : sc >= NEAR_SEG ? 'near' : 'bad', target, actual: actual[s] };
    wSum += w; sSum += w * sc; minS = Math.min(minS, sc);
  }
  const visibleFrac = wAll ? wSum / wAll : 0;
  const unseen = visibleFrac < 0.45;
  return { score: unseen ? 0 : 0.7 * (sSum / wSum) + 0.3 * minS, unseen, visibleFrac, segs, actual };
}

/** Cek kalibrasi: seluruh badan terlihat + jarak pas. */
export function calibCheck(lm) {
  if (!lm || lm.length < 29) return { ok: false, hint: 'Berdiri di depan kamera ya.', code: 'none' };
  const need = [11, 12, 23, 24, 25, 26, 27, 28];
  if (need.some((i) => !lm[i] || vis(lm[i]) < VIS_MIN)) return { ok: false, hint: 'Mundur sedikit sampai seluruh badan terlihat, dari bahu sampai kaki.', code: 'partial' };
  const top = Math.min(lm[0] ? lm[0].y : 1, lm[11].y, lm[12].y);
  const bottom = Math.max(lm[27].y, lm[28].y);
  const frac = bottom - top;
  const midX = (lm[11].x + lm[12].x + lm[23].x + lm[24].x) / 4;
  if (bottom > 0.985 || top < 0.005) return { ok: false, hint: 'Mundur sedikit, badanmu terpotong.', code: 'far', frac };
  if (frac < 0.45) return { ok: false, hint: 'Maju sedikit mendekat ke kamera.', code: 'near', frac };
  if (Math.abs(midX - 0.5) > 0.25) return { ok: false, hint: 'Geser ke tengah layar ya.', code: 'center', frac };
  return { ok: true, hint: 'Pas! Tahan sebentar...', code: 'ok', frac };
}

/** Rata-rata smoothing landmark (EMA) dengan menjaga visibility terbaru. */
export function smoothLandmarks(prev, next, a = 0.6) {
  if (!prev) return next;
  return next.map((p, i) => ({ x: prev[i].x + (p.x - prev[i].x) * a, y: prev[i].y + (p.y - prev[i].y) * a, z: p.z, visibility: p.visibility }));
}
