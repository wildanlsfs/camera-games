// scene.js - gambar laboratorium uji tabrak, boneka uji (tanpa wajah), dan palang X. Satuan = tinggi layar kecuali disebut lain.
import { toGame, VIS_MIN } from './dodge-logic.js';
import { synthLandmarks, DEFAULT, norm, poseById } from './pose-lib.js';

export const INK = '#17262f', YEL = '#ffc72c';
const TAU = Math.PI * 2, clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));

let lab = null, labKey = '';
/** Ruang lab memenuhi seluruh kanvas (piksel), digambar sekali lalu disimpan. floor = tinggi garis lantai 0..1. */
export function drawLab(c, W, H, floor = 0.86) {
  const key = `${W}x${H}x${floor}`;
  if (key !== labKey) {
    labKey = key; lab = lab || document.createElement('canvas'); lab.width = W; lab.height = H;
    const g = lab.getContext('2d'), fy = H * floor, u = H;
    g.fillStyle = '#c3dde0'; g.fillRect(0, 0, W, H);
    // panel dinding
    const pw = u * 0.36, ph = u * 0.285;
    for (let y = fy - ph, r = 0; y > -ph; y -= ph, r++) for (let x = W / 2 - pw * 12.5; x < W; x += pw) {
      g.fillStyle = (Math.round((x - W / 2) / pw) + r) % 2 ? '#cce4e6' : '#bfdadd'; g.fillRect(x, y, pw + 1, ph + 1);
      g.strokeStyle = '#a5c6ca'; g.lineWidth = u * 0.003; g.strokeRect(x, y, pw, ph);
      g.fillStyle = '#9dbfc4'; for (const [a, b] of [[0.07, 0.09], [0.93, 0.09], [0.07, 0.91], [0.93, 0.91]]) { g.beginPath(); g.arc(x + pw * a, y + ph * b, u * 0.005, 0, TAU); g.fill(); }
    }
    // penggaris tinggi di kedua sisi
    for (const [x, d] of [[0, 1], [W, -1]]) for (let i = 0; i < 40; i++) { const y = fy - i * u * 0.0245; if (y < 0) break; g.fillStyle = '#7ea6ad'; g.fillRect(x, y, d * u * (i % 4 ? 0.02 : 0.045), u * 0.005); }
    // tanda uji di dinding
    for (const [x, y, r] of [[W * 0.5 - u * 0.72, fy - u * 0.57, 0.05], [W * 0.5 + u * 0.72, fy - u * 0.57, 0.05]]) target(g, x, y, r * u, '#8fb4ba', '#d9ecee');
    // garis bahaya di kaki dinding, lalu lantai
    const hh = u * 0.034; g.save(); g.beginPath(); g.rect(0, fy - hh, W, hh); g.clip(); g.fillStyle = YEL; g.fillRect(0, fy - hh, W, hh); g.fillStyle = INK;
    for (let x = -hh * 2; x < W + hh; x += hh * 2.4) { g.beginPath(); g.moveTo(x, fy); g.lineTo(x + hh * 1.2, fy); g.lineTo(x + hh * 2.2, fy - hh); g.lineTo(x + hh, fy - hh); g.fill(); } g.restore();
    g.fillStyle = '#7fa5ac'; g.fillRect(0, fy, W, H - fy); g.fillStyle = '#719aa2';
    for (let i = -9; i < 9; i += 2) { g.beginPath(); g.moveTo(W / 2 + i * u * 0.2, fy); g.lineTo(W / 2 + (i + 1) * u * 0.2, fy); g.lineTo(W / 2 + (i + 1) * u * 0.32, H); g.lineTo(W / 2 + i * u * 0.32, H); g.fill(); }
    g.fillStyle = 'rgba(23,38,47,.22)'; g.fillRect(0, fy, W, u * 0.008);
  }
  c.drawImage(lab, 0, 0);
}
/** Tanda uji tabrak: lingkaran empat bagian. */
function target(c, x, y, r, a = INK, b = YEL) {
  c.fillStyle = b; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); c.fillStyle = a;
  for (const s of [0, Math.PI]) { c.beginPath(); c.moveTo(x, y); c.arc(x, y, r, s, s + Math.PI / 2); c.fill(); }
  c.lineWidth = r * 0.2; c.strokeStyle = a; c.beginPath(); c.arc(x, y, r, 0, TAU); c.stroke();
}

/** Boneka uji dari 33 titik tubuh. Kepala satu bentuk polos. */
export function drawDummy(c, lm, color = '#f4a62a', scale = 0.9) {
  if (!lm) return;
  const P = (i) => (lm[i] && (lm[i].visibility ?? 1) >= VIS_MIN ? toGame(lm[i]) : null), k = scale, e = 0.007;
  const [ls, rs, lh, rh, hd] = [11, 12, 23, 24, 0].map(P); if (!ls || !rs || !lh || !rh) return;
  const dark = '#33454f', mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }), sm = mid(ls, rs), hm = mid(lh, rh);
  c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
  const path = (pts) => { c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y))); };
  const limb = (a, j, b, w, foot) => {
    if (!a || !j) return; const end = b || j;
    c.strokeStyle = INK; c.lineWidth = w + e * 2; path([a, j, end]); c.stroke();
    c.strokeStyle = color; c.lineWidth = w; path([a, j, end]); c.stroke();
    if (b) { // sarung tangan / sepatu
      c.fillStyle = dark; c.strokeStyle = INK; c.lineWidth = e; c.beginPath();
      if (foot) c.roundRect(b.x + (foot < 0 ? -0.062 : -0.03) * k, b.y - 0.022 * k, 0.092 * k, 0.05 * k, 0.022 * k); else c.arc(b.x, b.y, w * 0.62, 0, TAU);
      c.fill(); c.stroke();
    }
    c.fillStyle = dark; c.beginPath(); c.arc(j.x, j.y, w * 0.4, 0, TAU); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(j.x, j.y, w * 0.15, 0, TAU); c.fill();
  };
  limb(lh, P(25), P(27), 0.06 * k, -1); limb(rh, P(26), P(28), 0.06 * k, 1);
  // leher + badan
  const up = { x: sm.x - hm.x, y: sm.y - hm.y }, L = Math.hypot(up.x, up.y) || 1; up.x /= L; up.y /= L;
  const hc = { x: sm.x + up.x * 0.135 * k, y: sm.y + up.y * 0.135 * k };
  c.strokeStyle = dark; c.lineWidth = 0.042 * k; path([sm, hc]); c.stroke();
  const body = [ls, rs, rh, lh]; path(body); c.closePath(); c.fillStyle = INK; c.strokeStyle = INK; c.lineWidth = 0.06 * k + e * 2; c.stroke(); c.fillStyle = color; c.strokeStyle = color; c.lineWidth = 0.06 * k; c.fill(); c.stroke();
  c.strokeStyle = dark; c.lineWidth = 0.05 * k; path([lh, rh]); c.stroke();
  target(c, sm.x - up.x * 0.1 * k, sm.y - up.y * 0.1 * k, 0.042 * k);
  // kepala polos
  c.save(); c.translate(hc.x, hc.y); c.rotate(Math.atan2(up.x, -up.y)); c.beginPath(); c.roundRect(-0.058 * k, -0.075 * k, 0.116 * k, 0.142 * k, 0.055 * k); c.fillStyle = color; c.fill(); c.strokeStyle = INK; c.lineWidth = e; c.stroke(); c.restore();
  limb(ls, P(13), P(15), 0.05 * k, 0); limb(rs, P(14), P(16), 0.05 * k, 0);
  c.restore(); void hd;
}

/** Palang X berbantalan dengan baut. a = setengah panjang lengan, w = tebal. */
export function drawBar(c, a, w, col, dark, bolts = true) {
  c.lineCap = 'round';
  const line = (s, lw, dx = 0, dy = 0) => { c.strokeStyle = s; c.lineWidth = lw; c.beginPath(); c.moveTo(-a + dx, -a + dy); c.lineTo(a + dx, a + dy); c.moveTo(a + dx, -a + dy); c.lineTo(-a + dx, a + dy); c.stroke(); };
  line('rgba(23,38,47,.25)', w * 1.12, w * 0.12, w * 0.22); line(INK, w * 1.2); line(dark, w); line(col, w * 0.8, -w * 0.03, -w * 0.07);
  c.strokeStyle = 'rgba(255,255,255,.45)'; c.lineWidth = w * 0.1; c.beginPath(); c.moveTo(-a * 0.98, -a * 0.98 - w * 0.2); c.lineTo(-a * 0.36, -a * 0.36 - w * 0.2); c.moveTo(a * 0.36, -a * 0.36 - w * 0.2); c.lineTo(a * 0.98, -a * 0.98 - w * 0.2); c.stroke();
  if (!bolts) return;
  for (const [x, y] of [[-a, -a], [a, -a], [-a, a], [a, a]]) { c.fillStyle = INK; c.beginPath(); c.arc(x, y, w * 0.19, 0, TAU); c.fill(); c.fillStyle = '#e8f1f2'; c.beginPath(); c.arc(x, y, w * 0.12, 0, TAU); c.fill(); }
  c.fillStyle = INK; c.beginPath(); c.arc(0, 0, w * 0.4, 0, TAU); c.fill(); c.fillStyle = YEL; c.beginPath(); c.arc(0, 0, w * 0.29, 0, TAU); c.fill();
}

// adegan menu: palang muncul, boneka mencari celah
const SHOTS = [
  { pose: 'berdiri', x: 0.34, xs: [[-0.42, 0.34, 0.14], [-0.1, 0.72, 0.13]] },
  { pose: 'jongkok', x: -0.02, xs: [[-0.02, 0.2, 0.16], [0.48, 0.62, 0.13]] },
  { pose: 'tangan-atas', x: -0.36, xs: [[0.06, 0.62, 0.14], [0.44, 0.3, 0.14]] },
];
const POSE = { cx: 0, a: { ...DEFAULT }, cy: 0.5, s: 0.86 };
export function drawAttract(c, W, H, t, dt) {
  t = Math.max(0, t); const por = W < H * 0.95, u = por ? H * 0.44 : H * 0.96, floor = por ? 0.43 : 0.86;
  drawLab(c, W, H, floor);
  const T = 3.6, n = SHOTS.length, i = Math.floor(t / T) % n, q = t % T, s = SHOTS[i], want = { ...DEFAULT, ...((poseById(s.pose) || {}).ang || {}) }, k = 1 - Math.exp(-dt * 7), crouch = s.pose === 'jongkok';
  if (q > 0.5) { POSE.cx += (s.x - POSE.cx) * k; for (const j in want) POSE.a[j] = norm(POSE.a[j] + norm(want[j] - POSE.a[j]) * k); POSE.cy += ((crouch ? 0.63 : 0.5) - POSE.cy) * k; POSE.s += ((crouch ? 0.72 : 0.86) - POSE.s) * k; }
  c.save(); c.translate(por ? W / 2 : W * 0.69, H * floor - u * 0.9); c.scale(u, u); c.fillStyle = 'rgba(23,38,47,.22)'; c.beginPath(); c.ellipse(POSE.cx, 0.905, 0.17, 0.022, 0, 0, TAU); c.fill();
  c.save(); c.translate(-16 / 18, 0); drawDummy(c, synthLandmarks({ ang: POSE.a }, { cx: POSE.cx + 16 / 18, cy: POSE.cy, scale: POSE.s }), '#f4a62a', 0.86); c.restore();
  s.xs.forEach(([x, y, r], j) => { const a = clamp((q - j * 0.12) / 0.3), z = clamp((T - q) / 0.25), b = a < 1 ? 1 + 1.6 * (a - 1) ** 3 + 0.6 * (a - 1) ** 2 : 1 + Math.sin(t * 4 + j) * 0.02; if (a <= 0) return; c.save(); c.translate(x, y); c.scale(b * z, b * z); drawBar(c, r * 0.72, r * 0.56, '#ff4a4a', '#b91f33'); c.restore(); });
  c.restore();
}
