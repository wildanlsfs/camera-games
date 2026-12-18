// handrig.js - dari landmark tangan ke sendi 3D di ruang kamera orang pertama (murni, bisa dites).
// Konvensi: ruang kamera game = x kanan, y atas, z ke arah penonton (depan = -z). Kamera sungguhan: x kanan gambar, y bawah,
// z menjauhi kamera. Pemain menghadap kamera, jadi (x,y,z)_game = (-x,-y,z)_kamera: rotasi 180° pada sumbu z (BUKAN cermin),
// sehingga tangan kanan tetap terlihat sebagai tangan kanan.
export const RIG = { spanX: 1.5, spanY: 0.85, yOff: -0.12, zBase: 0.62, zGain: 3.4, s0: 0.11, zMin: 0.42, zMax: 1.45, handScale: 1.7, aimGainX: 1.3, aimGainY: 1.7, aimSide: 0.45, aimDown: 0.9, aimUp: 0.12 };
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
/**
 * Arah bidik = "kursor": garis pandang dari mata lewat tangan yang tampil (tangan lebih rendah di layar = membidik lebih ke bawah),
 * ditambah arah jari: jari menunjuk ke bawah/samping membelokkan bidikan. Jari tegak (pose biasa) hanya menambah sedikit ke atas,
 * jadi tangan yang diarahkan ke bawah benar-benar membidik ke bawah.
 */
export function aimFromJoints(J, cfg = RIG) {
  const pc = [5, 9, 13, 17].reduce((q, i) => ({ x: q.x + J[i].x / 4, y: q.y + J[i].y / 4, z: q.z + J[i].z / 4 }), { x: 0, y: 0, z: 0 });
  const nz = (v) => { const n = Math.hypot(v.x, v.y, v.z) || 1; return { x: v.x / n, y: v.y / n, z: v.z / n }; };
  const d = nz({ x: pc.x - J[0].x, y: pc.y - J[0].y, z: pc.z - J[0].z });
  const e = nz({ x: pc.x * cfg.aimGainX, y: pc.y * cfg.aimGainY, z: pc.z });
  return { origin: pc, dir: nz({ x: e.x + d.x * cfg.aimSide, y: e.y + (d.y < 0 ? d.y * cfg.aimDown : d.y * cfg.aimUp), z: e.z }) };
}
/**
 * Tombak yang digenggam. Dasarnya = bidikan kursor (garis pandang mata → tangan, selalu masuk ke dalam layar, ikut posisi tangan).
 * Poros genggaman (kelingking 17 → telunjuk 5, ujung di sisi telunjuk/jempol) hanya memiringkan bidikan; tandanya SELALU dipilih
 * yang menjauhi pemain, dan hasil akhirnya dijaga tetap menuju ke depan (tidak pernah mengarah ke pemain).
 */
export function aimSpear(J, cfg = RIG) {
  const base = aimFromJoints(J, cfg);
  let v = { x: J[5].x - J[17].x, y: J[5].y - J[17].y, z: J[5].z - J[17].z };
  const n = Math.hypot(v.x, v.y, v.z) || 1; v = { x: v.x / n, y: v.y / n, z: v.z / n };
  if (v.z > 0) v = { x: -v.x, y: -v.y, z: -v.z };
  let d = { x: base.dir.x + v.x * 0.7, y: base.dir.y + v.y * 0.7, z: base.dir.z + v.z * 0.7 };
  const m = Math.hypot(d.x, d.y, d.z) || 1; d = { x: d.x / m, y: d.y / m, z: d.z / m };
  if (d.z > -0.35) { const h = Math.hypot(d.x, d.y) || 1, k = Math.sqrt(1 - 0.35 * 0.35); d = { x: d.x / h * k, y: d.y / h * k, z: -0.35 }; }
  return { origin: base.origin, dir: d };
}
export function aimLocal(w, img, cfg = RIG) { return aimFromJoints(rigJoints(img, w, cfg), cfg).dir; }
