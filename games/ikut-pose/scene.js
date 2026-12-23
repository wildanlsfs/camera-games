// scene.js - panggung acara kuis: ruang berperspektif, dinding busa tebal berlubang, dan adegan menu.
import { POSES, DEFAULT, norm } from './pose-lib.js';
import { figureAt, drawFigure, drawSilhouette } from './figure.js';

export const INK = '#2b1026';
const TAU = Math.PI * 2, clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), mix = (a, b, k) => a + (b - a) * k;
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export const shade = (h, k) => `rgb(${rgb(h).map((v) => Math.round(k < 0 ? v * (1 + k) : mix(v, 255, k))).join(',')})`;

const S0 = 0.16; // skala dinding belakang
let room = null, roomKey = '';
/** Ruang panggung. (vx,vy) = titik hilang, fw x fh = ukuran bukaan depan panggung. Digambar sekali, lalu disimpan. */
export function drawRoom(c, W, H, vx = W / 2, vy = H / 2, fw = W, fh = H) {
  const key = [W, H, vx, vy, fw, fh].map(Math.round).join();
  if (key !== roomKey) {
    roomKey = key; room = room || document.createElement('canvas'); room.width = W; room.height = H;
    const g = room.getContext('2d'), P = (x, y, s) => [vx + x * fw * s, vy + y * fh * s], far = 4;
    const quad = (col, ...p) => { g.fillStyle = col; g.beginPath(); p.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); g.closePath(); g.fill(); };
    // langit-langit dan lantai papan
    quad('#3a1230', P(-0.5, -0.5, S0), P(0.5, -0.5, S0), P(0.5, -0.5, far), P(-0.5, -0.5, far));
    for (let i = 0; i < 12; i++) quad(i % 2 ? '#e9a96a' : '#f0b87c', P(-0.5 + i / 12, 0.5, S0), P(-0.5 + (i + 1) / 12, 0.5, S0), P(-0.5 + (i + 1) / 12, 0.5, far), P(-0.5 + i / 12, 0.5, far));
    for (const x of [-0.41, 0.41]) quad('#fff3dc', P(x - 0.012, 0.5, S0), P(x + 0.012, 0.5, S0), P(x + 0.012, 0.5, far), P(x - 0.012, 0.5, far)); // rel dinding
    // tirai samping berlipit: lipatan makin lebar mendekati penonton
    for (const sd of [-0.5, 0.5]) { let s = S0; for (let i = 0; s < far; i++) { const n = s * 1.13; quad(['#a81c39', '#c9284a', '#dd3f5c', '#c02443'][i % 4], P(sd, -0.5, s), P(sd, -0.5, n), P(sd, 0.5, n), P(sd, 0.5, s)); s = n; } }
    // dinding belakang bergaris pancar
    const [bx, by] = P(-0.5, -0.5, S0), bw = fw * S0, bh = fh * S0; g.save(); g.beginPath(); g.rect(bx, by, bw, bh); g.clip(); g.fillStyle = '#ffc93c'; g.fillRect(bx, by, bw, bh); g.fillStyle = '#ffb01f';
    for (let i = 0; i < 16; i += 2) { g.beginPath(); g.moveTo(vx, vy); g.arc(vx, vy, bw + bh, (i / 16) * TAU, ((i + 1) / 16) * TAU); g.fill(); } g.restore();
    // bayangan sudut + lampu di sepanjang langit-langit
    const sh = g.createLinearGradient(0, vy + fh * 0.5 * S0, 0, vy + fh * 0.5); sh.addColorStop(0, 'rgba(43,16,38,.42)'); sh.addColorStop(0.5, 'rgba(43,16,38,0)'); quad(sh, P(-0.5, 0.5, S0), P(0.5, 0.5, S0), P(0.5, 0.5, far), P(-0.5, 0.5, far));
    for (const x of [-0.5, 0.5]) for (let s = S0 * 1.1; s < 3; s *= 1.22) { const [a, b] = P(x, -0.5, s), r = fh * 0.017 * s; g.fillStyle = 'rgba(255,201,60,.35)'; g.beginPath(); g.arc(a, b, r * 2.1, 0, TAU); g.fill(); g.fillStyle = '#fff3c4'; g.beginPath(); g.arc(a, b, r, 0, TAU); g.fill(); }
  }
  c.drawImage(room, 0, 0);
}

/** Dinding busa: sisi depan bertekstur + salinan gelap untuk ketebalan lubang. Ps = titik pose, rims = '1' cocok / '0' belum. */
export function paintWall(w, W, H, Ps, k, rims, col) {
  w.cv = w.cv || document.createElement('canvas'); w.back = w.back || document.createElement('canvas');
  for (const [cv, front] of [[w.back, 0], [w.cv, 1]]) {
    if (!front && w.backKey === w.shape) continue;
    cv.width = W; cv.height = H; const g = cv.getContext('2d'), u = H;
    g.fillStyle = front ? w.color : shade(w.color, -0.42); g.fillRect(0, 0, W, H);
    if (front) {
      const bw = u * 0.3, bh = u * 0.167; // balok busa
      for (let y = 0, r = 0; y < H; y += bh, r++) for (let x = W / 2 - bw * 8 - (r % 2) * bw * 0.5, i = 0; x < W; x += bw, i++) {
        if (x < -bw) continue; const q = ((i * 7 + r * 5) % 5) / 5 - 0.4; g.fillStyle = shade(w.color, q * 0.13); g.beginPath(); g.roundRect(x + u * 0.004, y + u * 0.004, bw - u * 0.008, bh - u * 0.008, u * 0.016); g.fill();
        g.fillStyle = 'rgba(255,255,255,.2)'; g.fillRect(x + u * 0.02, y + u * 0.01, bw - u * 0.04, u * 0.005); g.fillStyle = 'rgba(43,16,38,.13)'; g.fillRect(x + u * 0.02, y + bh - u * 0.014, bw - u * 0.04, u * 0.006);
      }
      const b = u * 0.026; g.strokeStyle = '#fff3dc'; g.lineWidth = b * 2; g.strokeRect(0, 0, W, H); g.strokeStyle = 'rgba(43,16,38,.28)'; g.lineWidth = u * 0.006; g.strokeRect(b, b, W - 2 * b, H - 2 * b);
      Ps.forEach((P, i) => { drawSilhouette(g, P, k, 0.08 * k, 'rgba(43,16,38,.25)'); drawSilhouette(g, P, k, 0.062 * k, '#fff3dc'); drawSilhouette(g, P, k, 0.036 * k, rims[i] === '1' ? col.ok : col.no); });
    } else w.backKey = w.shape;
    g.globalCompositeOperation = 'destination-out'; Ps.forEach((P) => drawSilhouette(g, P, k, 0.012 * k, '#000')); g.globalCompositeOperation = 'source-over';
  }
}
/** Taruh dinding pada skala s; salinan gelap di belakang memberi kesan tebal di dalam lubang. */
export function placeWall(c, w, W, H, s, alpha, vx, vy) {
  for (const [cv, z] of [[w.back, 0.93], [w.back, 0.965], [w.cv, 1]]) { c.save(); c.globalAlpha = alpha; c.translate(vx, vy); c.scale(s * z, s * z); c.drawImage(cv, -W / 2, -H / 2, W, H); c.restore(); }
}

/** Tokoh yang berpindah pose dengan halus. */
export class Actor {
  constructor() { this.a = { ...DEFAULT }; this.in = 0; }
  step(want, dt, rate = 12) { const k = 1 - Math.exp(-dt * rate), t = { ...DEFAULT, ...want }; for (const n in t) this.a[n] = norm(this.a[n] + norm(t[n] - this.a[n]) * k); }
  /** Menunggu kecil di samping (sx, sy, sk), lalu melompat ke tempat lubang (x, y, k) saat on. */
  move(on, dt, rate = 9) { this.in = clamp(this.in + (on ? dt : -dt * 0.7) * rate); }
  place(c, [sx, sy, sk], [x, y, k], t, pal) { const e = this.in * this.in * (3 - 2 * this.in); this.draw(c, mix(sx, x, e), mix(sy, y, e) - Math.sin(e * Math.PI) * k * 0.12, mix(sk, k, e), t, pal); }
  draw(c, x, y, k, t, pal) {
    c.fillStyle = 'rgba(43,16,38,.28)'; c.beginPath(); c.ellipse(x, y + 0.475 * k, 0.24 * k, 0.035 * k, 0, 0, TAU); c.fill();
    drawFigure(c, figureAt(this.a, x, y + Math.sin(t * 4) * 0.006 * k, k), { k, edge: '#fff', cues: false, pal });
  }
}

const M = { w: null, i: -1, actor: new Actor() }, COLS = ['#ff6b4a', '#12a594', '#3d7bf0', '#d6457f'], EASY = POSES.filter((p) => p.level === 1);
/** Menu: dinding datang satu per satu dan tokoh menembusnya. */
export function drawAttract(c, W, H, t, dt, col) {
  t = Math.max(0, t); const por = W < H * 0.95, vx = por ? W / 2 : W * 0.7, vy = por ? H * 0.23 : H * 0.5, fh = por ? H * 0.44 : H * 0.94, fw = por ? Math.min(W * 0.92, fh * 1.1) : Math.min(W * 0.56, fh * 1.15);
  drawRoom(c, W, H, vx, vy, fw, fh);
  const T = 3.4, i = Math.floor(t / T), q = (t % T) / T, pose = EASY[(i * 5 + 2) % EASY.length], k = fh * 0.58, py = fh * 0.17, key = `${i}|${Math.round(fw)}`;
  if (M.i !== key) { M.i = key; M.w = M.w || {}; M.w.color = COLS[i % COLS.length]; M.w.shape = key; M.rim = ''; }
  const rim = q > 0.5 ? '1' : '0'; if (M.rim !== rim) { M.rim = rim; paintWall(M.w, Math.round(fw), Math.round(fh), [figureAt({ ...DEFAULT, ...pose.ang }, fw / 2, fh / 2 + py, k)], k, rim, col); }
  const on = q > 0.5 && q < 0.93; M.actor.step(on ? pose.ang : {}, dt, 9); M.actor.move(on, dt, 3.4);
  const p = q / 0.78, s = p < 1 ? 1 / (6 - 5 * Math.max(0, p)) : 1 + ((q - 0.78) / 0.22) * 0.9, a = p < 1 ? clamp(q / 0.06) : 1 - (q - 0.78) / 0.22;
  if (p < 1) placeWall(c, M.w, fw, fh, s, a, vx, vy);
  M.actor.place(c, [vx + fw * (por ? 0.38 : 0.52), vy + fh * 0.3, k * 0.6], [vx, vy + py, k], t);
  if (p >= 1) placeWall(c, M.w, fw, fh, s, a, vx, vy);
}
