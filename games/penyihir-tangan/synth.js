// synth.js - tangan sintetis (landmark dunia + gambar) untuk tes & mode tanpa kamera. Geometri sederhana tapi konsisten
// dengan konvensi MediaPipe: x ke kanan gambar, y ke bawah, z menjauhi kamera (negatif = mendekat).
const K = 1.5; // meter -> satuan gambar
const FX = { index: 0.03, middle: 0.01, ring: -0.01, pinky: -0.03 }, FIN = { index: 5, middle: 9, ring: 13, pinky: 17 };
/**
 * @param side 'left'|'right' (tangan pemain)  palmToCamera: telapak menghadap kamera?
 * @param ext  jari mana yang lurus (default semua)  pinch: 'wind'|'sun'|'frost'|null
 * @param mx   posisi x TERCERMIN (0 kiri layar .. 1 kanan layar), cy posisi y, scale ukuran di gambar, tilt derajat (jari condong ke kamera)
 */
export function synthHand({ side = 'right', palmToCamera = true, ext = {}, pinch = null, mx = 0.5, cy = 0.55, scale = 1, tilt = 0 } = {}) {
  const e = { index: true, middle: true, ring: true, pinky: true, ...ext };
  const mirror = (side === 'left') === palmToCamera, zs = palmToCamera ? 1 : -1;
  const w = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }));
  const set = (i, x, y, z = 0) => { w[i] = { x, y, z: z * zs }; };
  const pinched = pinch === 'wind' ? ['index'] : pinch === 'sun' ? ['middle', 'ring'] : pinch === 'frost' ? ['pinky'] : [];
  for (const k of Object.keys(FIN)) {
    const b = FIN[k], x = FX[k];
    set(b, x, -0.09);
    if (pinched.includes(k)) { set(b + 1, x, -0.12, -0.015); set(b + 2, x, -0.13, -0.035); set(b + 3, x, -0.115, -0.06); }
    else if (e[k]) { set(b + 1, x, -0.13); set(b + 2, x, -0.155); set(b + 3, x, -0.175); }
    else { set(b + 1, x, -0.12, -0.02); set(b + 2, x, -0.1, -0.05); set(b + 3, x, -0.07, -0.045); }
  }
  set(1, 0.025, -0.02); set(2, 0.045, -0.04);
  if (pinched.length) {
    const t = pinched.reduce((a, k) => ({ x: a.x + w[FIN[k] + 3].x / pinched.length, y: a.y + w[FIN[k] + 3].y / pinched.length, z: a.z + w[FIN[k] + 3].z / pinched.length }), { x: 0, y: 0, z: 0 });
    w[4] = { ...t }; w[3] = { x: (w[2].x + t.x) / 2, y: (w[2].y + t.y) / 2, z: (w[2].z + t.z) / 2 };
  } else if (!e.index && !e.middle && !e.ring && !e.pinky) { set(3, 0.04, -0.06, -0.04); set(4, 0.03, -0.07, -0.06); }
  else { set(3, 0.06, -0.06); set(4, 0.075, -0.08); }
  const th = (tilt * Math.PI) / 180, c = Math.cos(th), s = Math.sin(th);
  for (const p of w) { const y = p.y * c - p.z * s, z = p.y * s + p.z * c; p.y = y; p.z = z; if (mirror) p.x = -p.x; }
  const cx = 1 - mx;
  const img = w.map((p) => ({ x: cx + p.x * K * scale, y: cy + p.y * K * scale, z: p.z }));
  return { img, w };
}
