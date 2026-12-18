// handrig.js - dari landmark tangan ke sendi 3D di ruang kamera orang pertama (murni, bisa dites).
// Konvensi: ruang kamera game = x kanan, y atas, z ke arah penonton (depan = -z). Kamera sungguhan: x kanan gambar, y bawah,
// z menjauhi kamera. Pemain menghadap kamera, jadi (x,y,z)_game = (-x,-y,z)_kamera: rotasi 180° pada sumbu z (BUKAN cermin),
// sehingga tangan kanan tetap terlihat sebagai tangan kanan.
export const RIG = { spanX: 1.5, spanY: 0.85, yOff: -0.12, zBase: 0.62, zGain: 3.4, s0: 0.11, zMin: 0.42, zMax: 1.45, handScale: 1.7, aimForward: 0.5, aimPos: 0.45 };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mid = (img, ids) => { let x = 0, y = 0; for (const i of ids) { x += img[i].x; y += img[i].y; } return { x: x / ids.length, y: y / ids.length }; };
/** Posisi jangkar tangan di ruang kamera: x/y dari posisi di frame (dicermin), kedalaman dari ukuran tangan (makin besar = makin jauh ke depan). */
export function anchorOf(img, cfg = RIG) {
  const c = mid(img, [0, 5, 9, 13, 17]), s = Math.hypot(img[0].x - img[9].x, img[0].y - img[9].y);
  return { x: (0.5 - c.x) * cfg.spanX, y: (0.5 - c.y) * cfg.spanY + cfg.yOff, z: -clamp(cfg.zBase + (s - cfg.s0) * cfg.zGain, cfg.zMin, cfg.zMax) };
}
/** 21 sendi di ruang kamera: bentuk jari dari landmark dunia (meter, diskalakan), posisi dari jangkar. */
export function rigJoints(img, w, cfg = RIG) {
  const a = anchorOf(img, cfg), ids = [0, 5, 9, 13, 17];
  const c = ids.reduce((q, i) => ({ x: q.x + w[i].x / 5, y: q.y + w[i].y / 5, z: q.z + w[i].z / 5 }), { x: 0, y: 0, z: 0 });
  return w.map((p) => ({ x: a.x - (p.x - c.x) * cfg.handScale, y: a.y - (p.y - c.y) * cfg.handScale, z: a.z + (p.z - c.z) * cfg.handScale }));
}
/** Arah bidik di ruang kamera: arah tangan (pergelangan → pangkal jari tengah) + sedikit condong ke depan + sedikit dari posisi tangan. */
export function aimLocal(w, img, cfg = RIG) {
  const a = anchorOf(img, cfg);
  let x = -(w[12].x - w[0].x), y = -(w[12].y - w[0].y), z = w[12].z - w[0].z;
  const n = Math.hypot(x, y, z) || 1; x /= n; y /= n; z /= n;
  z -= cfg.aimForward; x += a.x * cfg.aimPos; y += (a.y - cfg.yOff) * cfg.aimPos;
  const m = Math.hypot(x, y, z) || 1; return { x: x / m, y: y / m, z: z / m };
}
