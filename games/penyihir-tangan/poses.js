// poses.js - pengenalan pose tangan murni (tanpa DOM/three). Memakai landmark dunia (meter) untuk bentuk jari
// dan landmark gambar (0..1, kamera MENTAH, tidak dicermin) untuk posisi & arah telapak.
export const dist3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0));
const FING = { index: [6, 8], middle: [10, 12], ring: [14, 16], pinky: [18, 20] }; // [PIP, ujung]
/** Jari dianggap lurus bila ujungnya lebih jauh dari pergelangan daripada sendi PIP-nya. */
export function fingerExt(w) { const r = {}; for (const k in FING) { const [pip, tip] = FING[k]; r[k] = dist3(w[tip], w[0]) > dist3(w[pip], w[0]) * 1.12; } return r; }
export const handSize = (w) => Math.max(1e-4, dist3(w[0], w[9]));
export const extCount = (e) => [e.index, e.middle, e.ring, e.pinky].filter(Boolean).length;

/**
 * Pose tangan KANAN (sihir):
 *  'wind'  : jempol menyentuh ujung telunjuk (jari tengah lurus)
 *  'sun'   : jempol menyentuh jari tengah + jari manis (telunjuk lurus)
 *  'frost' : jempol menyentuh kelingking (telunjuk, tengah, manis lurus)
 *  'spear' : menggenggam (seperti memegang tombak)
 *  'open'  : telapak terbuka (netral)   |  'none': lainnya
 * prev dipakai untuk histeresis: pose yang sedang aktif lebih longgar dipertahankan.
 */
export function classifyRight(w, prev = null) {
  if (!w || w.length < 21) return 'none';
  const e = fingerExt(w), s = handSize(w);
  const near = (i, pose) => dist3(w[4], w[i]) < s * (prev === pose ? 0.62 : 0.42);
  const nI = near(8, 'wind');
  if (nI && e.middle) return 'wind';
  if (near(12, 'sun') && near(16, 'sun') && e.index && !nI) return 'sun';
  if (near(20, 'frost') && e.index && e.middle && e.ring) return 'frost';
  const n = extCount(e);
  if (n === 0) return 'spear';
  if (n === 4) return 'open';
  if (n === 1 && e.index && !nI) return 'point';
  return 'none';
}
/** Pinch jempol–telunjuk (untuk Cleave) tanpa melihat jari lain; histeresis lewat prev. */
export function isPinch(w, prev = false) { return !!w && w.length >= 21 && dist3(w[4], w[8]) < handSize(w) * (prev ? 0.62 : 0.42); }
/** Normal telapak (landmark dunia: x kanan gambar, y bawah, z menjauhi kamera), ternormalisasi; dibuat menunjuk ke SISI TELAPAK. */
export function palmNormal(w) {
  const a = { x: w[5].x - w[0].x, y: w[5].y - w[0].y, z: w[5].z - w[0].z }, b = { x: w[17].x - w[0].x, y: w[17].y - w[0].y, z: w[17].z - w[0].z };
  const n = { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x }, m = Math.hypot(n.x, n.y, n.z) || 1;
  return { x: n.x / m, y: n.y / m, z: n.z / m };
}
/** Skor telapak menghadap atas: -1..1 (1 = telapak tepat ke atas). 0 bila jari tidak terbuka (≥3 jari). */
export function palmUpScore(w) {
  if (!w || w.length < 21 || extCount(fingerExt(w)) < 3) return 0;
  return -palmNormal(w).y * PALM_SIGN;
}
/** Telapak KANAN terbuka menghadap ke atas: skor ≥ 0.6 untuk masuk, ≥ 0.45 untuk bertahan (histeresis). */
export function isPalmUp(w, prev = false) { return palmUpScore(w) > (prev ? 0.45 : 0.6); }
const PALM_SIGN = 1;

/** Arah telapak terhadap kamera dari landmark gambar: +1 menghadap kamera, -1 punggung tangan menghadap kamera, 0 menyamping/ragu. */
export function palmFacing(img, side = 'left') {
  const a = { x: img[5].x - img[0].x, y: img[5].y - img[0].y }, b = { x: img[17].x - img[0].x, y: img[17].y - img[0].y };
  const na = Math.hypot(a.x, a.y), nb = Math.hypot(b.x, b.y); if (na < 1e-4 || nb < 1e-4) return 0;
  const sin = (a.x * b.y - a.y * b.x) / (na * nb) * (side === 'left' ? 1 : -1);
  return Math.abs(sin) < 0.3 ? 0 : sin > 0 ? 1 : -1;
}
/**
 * Gerak dari tangan KIRI: telapak terbuka menghadap ke depan (ke kamera) = maju (+1);
 * punggung tangan menghadap kamera = mundur (-0.6); kepalan / menyamping = berhenti (0).
 */
export function leftMove(img, w) {
  if (!img || !w) return { move: 0, facing: 0, open: false };
  const open = extCount(fingerExt(w)) >= 3, facing = palmFacing(img, 'left');
  return { move: !open ? 0 : facing > 0 ? 1 : facing < 0 ? -0.6 : 0, facing, open };
}

/**
 * Buang deteksi ganda ("tangan hantu"): dua deteksi yang pusat telapaknya terlalu dekat dianggap satu tangan; yang skornya lebih tinggi dipertahankan.
 * Mengembalikan indeks yang dipakai. Dua tangan asli yang saling berjauhan tidak terpengaruh.
 */
export function dedupeHands(landmarks, scores = []) {
  const lm = landmarks || [], keep = [];
  const order = lm.map((_, i) => i).sort((a, b) => (scores[b] ?? 0) - (scores[a] ?? 0));
  for (const i of order) {
    const a = lm[i]; if (!a || a.length < 21) continue;
    const pa = palmCenter(a), sa = Math.hypot(a[0].x - a[9].x, a[0].y - a[9].y) || 0.05;
    if (keep.every((j) => { const b = lm[j], pb = palmCenter(b), sb = Math.hypot(b[0].x - b[9].x, b[0].y - b[9].y) || 0.05; return Math.hypot(pa.x - pb.x, pa.y - pb.y) > 1.6 * Math.max(sa, sb); })) keep.push(i);
  }
  return keep.sort((x, y) => x - y);
}
/** Titik tengah telapak, sudah dicermin (0..1; kiri layar = kecil). */
export function palmCenter(img) { let x = 0, y = 0; for (const i of [0, 5, 9, 13, 17]) { x += img[i].x; y += img[i].y; } return { x: 1 - x / 5, y: y / 5 }; }
/**
 * Bagi tangan menurut posisi di layar (dicermin): kiri layar = tangan KIRI pemain, kanan layar = tangan KANAN.
 * Mengembalikan indeks {left,right} (-1 bila tidak ada). Tidak memakai label handedness MediaPipe.
 */
export function assignIdx(landmarks, prev = null, hint = null) {
  const hs = (landmarks || []).map((lm, i) => ({ i, ...(lm && lm.length >= 21 ? palmCenter(lm) : { x: null, y: null }) })).filter((h) => h.x !== null).slice(0, 2).sort((a, b) => a.x - b.x);
  if (hs.length === 2) return { left: hs[0].i, right: hs[1].i };
  if (hs.length === 1) {
    const h = hs[0], pl = prev && prev.left, pr = prev && prev.right;
    // satu tangan saja: ikuti slot terdekat dari posisi terakhir (tangan kanan yang melewati tengah layar tidak jadi "tangan kiri")
    if (pl || pr) {
      const dl = pl ? Math.hypot(h.x - pl.x, h.y - pl.y) : 9, dr = pr ? Math.hypot(h.x - pr.x, h.y - pr.y) : 9;
      if (Math.min(dl, dr) < 0.45) return dl <= dr ? { left: h.i, right: -1 } : { left: -1, right: h.i };
    }
    // satu tangan, tanpa riwayat: di sisi jelas → ikut sisi; di tengah → pakai petunjuk handedness; masih ragu → anggap KANAN (tangan kiri hanya untuk gerak, jangan menyentak)
    const side = h.x < 0.3 ? 'left' : h.x > 0.7 ? 'right' : hint || 'right';
    return side === 'left' ? { left: h.i, right: -1 } : { left: -1, right: h.i };
  }
  return { left: -1, right: -1 };
}
