// scene.js - menggambar tebing, pemanjat (dari belakang, tanpa wajah), dan suasana. Canvas 2D; dinding di-cache per potongan supaya ringan di TV.
import { LEDGE, STAND, buildRoute } from './climb-logic.js';
if (!CanvasRenderingContext2D.prototype.roundRect) CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); this.moveTo(x + r, y); this.arcTo(x + w, y, x + w, y + h, r); this.arcTo(x + w, y + h, x, y + h, r); this.arcTo(x, y + h, x, y, r); this.arcTo(x, y, x + w, y, r); this.closePath(); }; // browser TV lama
export const LOOK = {
  kapur: { sky: ['#4aa8d8', '#bfe6ea', '#fdf0cf'], far: '#8fc3c4', near: '#5fa08d', rock: [38, 34, 72], ledge: '#7fae4e', deco: 'rumput', hold: '#c65d3b' },
  merah: { sky: ['#3f4f9b', '#e98a6a', '#ffd9a0'], far: '#b06a72', near: '#7d4458', rock: [14, 48, 50], ledge: '#c9a04c', deco: 'kaktus', hold: '#f0c98f' },
  salju: { sky: ['#1f3f77', '#7fb0dc', '#e8f3fb'], far: '#9dbbd9', near: '#5c80ac', rock: [212, 18, 50], ledge: '#f4f9fd', deco: 'salju', hold: '#e8b04a' },
  raksasa: { sky: ['#141a3c', '#5b4a8a', '#f0a07c'], far: '#5a4f86', near: '#38305f', rock: [252, 14, 40], ledge: '#8a9a5e', deco: 'pinus', hold: '#e3a65a' },
};
export const KIT = [{ main: '#ff7a2f', dark: '#c4531a', pack: '#24506e' }, { main: '#25b6a6', dark: '#157a70', pack: '#7a2e52' }];
const hash = (a, b) => { let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const mix = (a, b, t) => a + (b - a) * t, cl = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const CH = 5, HALF = 3.1; // tinggi potongan dan setengah lebar tebing (meter)
const edge = (side, y) => side * (HALF + 0.35 * Math.sin(y * 0.9 + side) + 0.3 * hash(Math.round(y * 1.3), side + 9));

export class View {
  constructor(peak, slot) { this.peak = peak; this.L = LOOK[peak.id]; this.slot = slot; this.holds = buildRoute(peak); this.cy = 2.4; this.cx = 0; this.cache = new Map(); this.feet = null; this.parts = []; this.sh = 0; this.key = ''; this.flash = 0; }
  chunk(i, S) {
    const key = Math.round(S); if (key !== this.key) { this.cache.clear(); this.key = key; }
    let c = this.cache.get(i); if (c) return c; if (this.cache.size > 7) this.cache.delete(this.cache.keys().next().value);
    c = document.createElement('canvas'); const M = HALF + 1; c.width = Math.ceil(M * 2 * S); c.height = Math.ceil(CH * S) + 2; const g = c.getContext('2d'), Y0 = i * CH, seed = this.peak.seed;
    g.setTransform(S, 0, 0, -S, M * S, (Y0 + CH) * S + 1); const [H, Sa, Li] = this.L.rock, st = 0.86;
    // sisi gelap di belakang memberi tebal
    const shape = (dx) => { g.beginPath(); for (let y = Y0 - 0.5; y <= Y0 + CH + 0.5; y += 0.25) g.lineTo(edge(-1, y) + dx, y); for (let y = Y0 + CH + 0.5; y >= Y0 - 0.5; y -= 0.25) g.lineTo(edge(1, y) + dx, y); g.closePath(); };
    shape(0.3); g.fillStyle = `hsl(${H} ${Sa}% ${Li - 24}%)`; g.fill(); g.save(); shape(0); g.clip(); g.fillStyle = `hsl(${H} ${Sa}% ${Li}%)`; g.fillRect(-9, Y0 - 1, 18, CH + 2);
    const V = (a, b) => [(a + (hash(a + seed, b) - 0.5) * 0.75 + (b & 1) * 0.4) * st, (b + (hash(b, a + seed * 3) - 0.5) * 0.75) * st];
    for (let b = Math.floor(Y0 / st) - 2; b <= (Y0 + CH) / st + 1; b++) for (let a = -6; a <= 5; a++) {
      const q = [V(a, b), V(a + 1, b), V(a + 1, b + 1), V(a, b + 1)];
      for (const [k, t] of [[0, [q[0], q[1], q[2]]], [1, [q[0], q[2], q[3]]]]) { const n = hash(a * 2 + k, b * 5 + seed), l = Li + (n - 0.5) * 13 + (k ? 3 : -3) - Math.abs(a + 0.5) * 0.8; g.fillStyle = g.strokeStyle = `hsl(${H + (n - 0.5) * 9} ${Sa}% ${l}%)`; g.lineWidth = 0.015; g.beginPath(); t.forEach((p) => g.lineTo(p[0], p[1])); g.closePath(); g.fill(); g.stroke(); }
    }
    g.strokeStyle = `hsl(${H} ${Sa}% ${Li - 20}% / .5)`; g.lineWidth = 0.035; g.lineCap = 'round';
    for (let k = 0; k < 4; k++) { let x = (hash(i, k + seed) - 0.5) * 5, y = Y0 + hash(k, i + seed) * CH; g.beginPath(); g.moveTo(x, y); for (let j = 0; j < 4; j++) { x += (hash(i * 7 + j, k) - 0.5) * 0.5; y -= 0.16 + hash(j, k + i) * 0.2; g.lineTo(x, y); } g.stroke(); }
    if (this.peak.id === 'salju' || (this.peak.id === 'raksasa' && Y0 > 90)) for (let k = 0; k < 6; k++) { const x = (hash(i + 3, k * 5 + seed) - 0.5) * 5.6, y = Y0 + 0.3 + hash(k * 9, i) * (CH - 0.6), w = 0.3 + hash(k, i * 3) * 0.6; g.fillStyle = '#f2f8fd'; g.beginPath(); g.moveTo(x - w, y); g.quadraticCurveTo(x, y + 0.26, x + w, y); g.quadraticCurveTo(x + w * 0.4, y - 0.1, x, y - 0.04); g.quadraticCurveTo(x - w * 0.5, y - 0.12, x - w, y); g.fill(); }
    g.restore();
    for (let n = Math.ceil((Y0 - 1) / LEDGE); n * LEDGE < Y0 + CH + 1; n++) if (n >= 0 && n * LEDGE < this.peak.h - 1) this.ledge(g, n * LEDGE, n);
    this.cache.set(i, c); return c;
  }
  ledge(g, y, n) {
    const [H, Sa, Li] = this.L.rock, w = HALF + 0.25; g.fillStyle = `hsl(${H} ${Sa}% ${Li - 16}%)`; g.beginPath(); g.moveTo(-w, y); g.lineTo(w, y); g.lineTo(w - 0.5, y - 0.3); g.lineTo(0.8, y - 0.42); g.lineTo(-w + 0.4, y - 0.28); g.fill();
    g.fillStyle = this.L.ledge; g.beginPath(); g.moveTo(-w - 0.05, y - 0.06); for (let x = -w; x <= w; x += 0.35) g.lineTo(x, y + 0.03 + hash(x * 9, n) * 0.07); g.lineTo(w + 0.05, y - 0.08); for (let x = w; x >= -w; x -= 0.3) g.lineTo(x, y - 0.1 - hash(x * 7, n + 5) * 0.1); g.fill();
    if (n > 0) { g.save(); const free = (q) => Math.min(9, ...this.holds.map((h) => Math.hypot((h.x - q) * 0.8, h.y - y - 0.6))), sx = [-1.3, 1.2, -1.7, 1.6, -0.8, 0.7, -2.2].reduce((a, q) => (free(a) > 0.62 ? a : free(q) > free(a) ? q : a)); g.translate(sx, y); g.fillStyle = '#5b3d28'; g.fillRect(-0.04, 0, 0.08, 0.62); g.fillStyle = '#fff3d6'; g.fillRect(-0.36, 0.5, 0.72, 0.34); g.scale(1, -1); g.fillStyle = '#3a2a22'; g.font = '800 0.26px Figtree,system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(n * LEDGE + ' m', 0, -0.66); g.restore(); }
    const x = 2.2 + hash(n, 4) * 0.5; if (this.L.deco === 'pinus' || this.L.deco === 'salju') { g.fillStyle = '#4a3528'; g.fillRect(x - 0.04, y, 0.08, 0.25); for (let k = 0; k < 3; k++) { g.fillStyle = ['#2f6b57', '#3a7d63', '#468f6f'][k]; g.beginPath(); g.moveTo(x - 0.34 + k * 0.08, y + 0.2 + k * 0.24); g.lineTo(x + 0.34 - k * 0.08, y + 0.2 + k * 0.24); g.lineTo(x, y + 0.62 + k * 0.24); g.fill(); } } else if (this.L.deco === 'kaktus') { g.strokeStyle = '#4f8a52'; g.lineWidth = 0.15; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 0.75); g.moveTo(x, y + 0.3); g.lineTo(x + 0.25, y + 0.3); g.lineTo(x + 0.25, y + 0.55); g.stroke(); } else for (let k = 0; k < 9; k++) { const q = -2 + hash(k, n) * 4.6; g.strokeStyle = k % 3 ? '#5d9440' : '#8fc058'; g.lineWidth = 0.04; g.beginPath(); g.moveTo(q, y); g.lineTo(q + 0.06, y + 0.16 + hash(n, k) * 0.12); g.stroke(); }
  }
  sky(g, w, h, prog, t) {
    const s = this.L.sky, G = g.createLinearGradient(0, 0, 0, h); G.addColorStop(0, s[0]); G.addColorStop(cl(0.75 - prog * 0.3), s[1]); G.addColorStop(1, s[2]); g.fillStyle = G; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,248,220,.9)'; g.beginPath(); g.arc(w * 0.84, h * (0.2 + prog * 0.12), h * 0.05, 0, 7); g.fill();
    for (const [c, amp, base, par, sd] of [[this.L.far, 0.3, 0.62, 0.35, 3], [this.L.near, 0.24, 0.78, 0.7, 8]]) { const y0 = h * (base + prog * par); if (y0 - h * amp > h) continue; g.fillStyle = c; g.beginPath(); g.moveTo(0, h); for (let i = 0; i <= 12; i++) g.lineTo((i / 12) * w, y0 - h * amp * (i & 1 ? 0.25 + hash(i, sd) * 0.3 : 0.45 + hash(i, sd) * 0.55)); g.lineTo(w, h); g.fill(); }
    g.fillStyle = 'rgba(255,255,255,.55)'; for (let i = 0; i < 6; i++) { const z = 0.6 + hash(i, 2) * 0.9, x = ((hash(i, 7) * 1.4 + t * 0.006 * z) % 1.4 - 0.2) * w, y = ((hash(i, 5) + prog * z * 1.6) % 1.2 - 0.1) * h, r = h * 0.035 * z; g.beginPath(); g.ellipse(x, y, r * 2.4, r * 0.7, 0, 0, 7); g.ellipse(x - r * 0.6, y - r * 0.5, r, r * 0.8, 0, 0, 7); g.ellipse(x + r * 0.7, y - r * 0.4, r * 0.9, r * 0.6, 0, 0, 7); g.fill(); }
  }
  burst(x, y, n, colors, v = 2, life = 0.6, size = 0.06, up = 0) { for (let i = 0; i < n; i++) { const a = Math.random() * 7, s = v * (0.3 + Math.random()); this.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s + up, l: life * (0.6 + Math.random() * 0.6), t: 0, s: size * (0.5 + Math.random()), c: colors[(Math.random() * colors.length) | 0], g: up ? 6 : 2.4 }); } if (this.parts.length > 220) this.parts.splice(0, this.parts.length - 220); }
  hold(g, h, c, t, hot) {
    const [H, Sa, Li] = this.L.rock, held = c.grip.L === h.id || c.grip.R === h.id, r = h.kind === 'puncak' ? 0.24 : 0.17, wear = c.worn.get(h.id) || 0, j = held && wear > 0.9 ? Math.sin(t * 60) * 0.018 : 0; g.save(); g.translate(h.x + j, h.y);
    if (h.kind === 'puncak') { const f = Math.sin(t * 3) * 0.05; g.fillStyle = '#6b4a30'; g.fillRect(-0.03, 0, 0.06, 1); g.fillStyle = '#ff4f3a'; g.beginPath(); g.moveTo(0.03, 1); g.quadraticCurveTo(0.35, 0.95 + f, 0.65, 0.84 - f); g.lineTo(0.03, 0.62); g.fill(); }
    if (hot > 0) { g.fillStyle = `rgba(255,255,255,${0.18 + hot * 0.25})`; g.beginPath(); g.arc(0, 0, r * (1.7 + 0.12 * Math.sin(t * 8)), 0, 7); g.fill(); }
    g.fillStyle = `hsl(${H} ${Sa}% ${Li - 28}% / .5)`; g.beginPath(); g.ellipse(0.04, -0.08, r * 1.15, r * 0.8, 0, 0, 7); g.fill();
    const col = h.kind === 'rapuh' ? ['#8d6a4c', '#b98d62'] : h.kind === 'es' ? ['#6fb9e6', '#d3f1ff'] : h.kind === 'puncak' ? ['#e0a21c', '#ffd75a'] : [this.L.hold, this.L.hold], pts = 7;
    const poly = (k, dx, dy) => { g.beginPath(); for (let i = 0; i < pts; i++) { const a = (i / pts) * 6.283, q = r * k * (0.85 + hash(h.id, i) * 0.35); g.lineTo(Math.cos(a) * q * 1.15 + dx, Math.sin(a) * q * 0.85 + dy); } g.closePath(); };
    poly(1, 0, 0); g.fillStyle = col[0]; g.fill(); g.lineWidth = 0.03; g.strokeStyle = 'rgba(30,20,30,.55)'; g.stroke(); poly(0.66, -0.01, 0.04); g.fillStyle = h.kind === 'batu' ? 'rgba(255,255,255,.28)' : col[1]; g.fill();
    if (h.kind === 'rapuh') { g.strokeStyle = '#3c2818'; g.lineWidth = 0.022 + (wear > 0.9 ? 0.016 : 0); g.beginPath(); g.moveTo(-0.13, 0.06); g.lineTo(-0.03, 0); g.lineTo(-0.05, -0.1); g.moveTo(-0.03, 0); g.lineTo(0.07, 0.03); g.lineTo(0.14, -0.05); g.stroke(); }
    if (h.kind === 'es') { g.strokeStyle = '#fff'; g.lineWidth = 0.025; g.beginPath(); g.moveTo(-0.07, 0.08); g.lineTo(0.02, 0.1); g.stroke(); }
    g.restore();
  }
  climber(g, c, t, dt) {
    const K = KIT[this.slot], hipY = c.y - 0.62, sway = c.onLedge ? 0 : Math.sin(t * 2) * 0.02, hx = c.x + sway - (c.anchor ? (c.anchor === 'L' ? -1 : 1) * 0.05 : 0);
    if (!this.feet) this.feet = [{ x: c.x - 0.17, y: c.y - STAND, t: 1 }, { x: c.x + 0.17, y: c.y - STAND, t: 1 }];
    this.feet.forEach((f, i) => { // kaki mencari pijakan sendiri saat badan bergerak
      const s = i ? 1 : -1, ix = c.x + s * (c.onLedge ? 0.16 : 0.25), iy = c.onLedge ? c.y - STAND : c.y - 1.02 - (i ? 0 : 0.1);
      if (c.fall) { f.x = hx + s * 0.25 + Math.sin(t * 14 + i * 3) * 0.12; f.y = hipY - 0.45 + Math.cos(t * 13 + i * 2) * 0.12; f.t = 1; return; }
      if (f.t >= 1 && Math.hypot(f.x - ix, f.y - iy) > (c.onLedge ? 0.03 : 0.3) && this.feet[1 - i].t > 0.5) { f.t = 0; f.sx = f.x; f.sy = f.y; f.gx = ix; f.gy = iy + (c.onLedge ? 0 : 0.14); }
      if (f.t < 1) { f.t = Math.min(1, f.t + dt * 6); f.x = mix(f.sx, f.gx, f.t); f.y = mix(f.sy, f.gy, f.t) + Math.sin(f.t * 3.1) * 0.04; }
      const d = Math.hypot(f.x - hx, f.y - hipY); if (d > 0.72) { f.x = hx + ((f.x - hx) * 0.72) / d; f.y = hipY + ((f.y - hipY) * 0.72) / d; }
    });
    const limb = (x0, y0, x1, y1, l, bend, w, col, out = 1) => { let dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy) || 1e-3; const m = Math.min(d, l * 2 - 0.01), q = Math.sqrt(Math.max(0, l * l - (m * m) / 4)); if (!bend) bend = -out * Math.sign(dy || 1); const mx = x0 + dx / 2 - (dy / d) * q * bend, my = y0 + dy / 2 + (dx / d) * q * bend; for (const [ww, cc] of [[w + 0.05, '#2a1f2e'], [w, col]]) { g.strokeStyle = cc; g.lineWidth = ww; g.beginPath(); g.moveTo(x0, y0); g.lineTo(mx, my); g.lineTo(x1, y1); g.stroke(); } };
    g.lineCap = g.lineJoin = 'round';
    const py = c.cp * LEDGE; g.strokeStyle = '#ffe07a'; g.lineWidth = 0.035; g.beginPath(); g.moveTo(hx, hipY); const ry = Math.max(py + 0.15, this.cy - 5); g.quadraticCurveTo(hx + 0.3 + sway * 4, (hipY + ry) / 2, mix(hx, c.standX, 0.5), ry); g.stroke();
    this.feet.forEach((f, i) => { limb(hx + (i ? 0.1 : -0.1), hipY, f.x, f.y + 0.05, 0.36, i ? 1 : -1, 0.14, '#3d4660'); g.fillStyle = '#2a1f2e'; g.beginPath(); g.ellipse(f.x, f.y + 0.04, 0.1, 0.06, 0, 0, 7); g.fill(); });
    const L = c.hand('L'), R = c.hand('R'); if (c.fall) { L.x = c.x - 0.5; R.x = c.x + 0.5; L.y = c.y + 0.4 + Math.sin(t * 15) * 0.15; R.y = c.y + 0.4 + Math.cos(t * 15) * 0.15; }
    g.strokeStyle = '#2a1f2e'; g.lineWidth = 0.41; g.beginPath(); g.moveTo(c.x, c.y - 0.06); g.lineTo(hx, hipY + 0.06); g.stroke(); g.strokeStyle = K.main; g.lineWidth = 0.35; g.stroke();
    g.strokeStyle = K.dark; g.lineWidth = 0.06; g.beginPath(); g.moveTo(hx - 0.17, hipY + 0.02); g.lineTo(hx + 0.17, hipY + 0.02); g.stroke();
    for (const [s, h] of [[-1, L], [1, R]]) { limb(c.x + s * 0.2, c.y, h.x, h.y, 0.57, 0, 0.12, K.main, s); g.fillStyle = '#2a1f2e'; g.beginPath(); g.arc(h.x, h.y, 0.105, 0, 7); g.fill(); g.fillStyle = '#e9b48a'; g.beginPath(); g.arc(h.x, h.y, 0.078, 0, 7); g.fill(); }
    g.fillStyle = '#2a1f2e'; g.beginPath(); g.roundRect(c.x - 0.165, c.y - 0.5, 0.33, 0.44, 0.09); g.fill(); g.fillStyle = K.pack; g.beginPath(); g.roundRect(c.x - 0.14, c.y - 0.475, 0.28, 0.39, 0.07); g.fill(); g.fillStyle = 'rgba(255,255,255,.22)'; g.fillRect(c.x - 0.1, c.y - 0.3, 0.2, 0.05);
    const ky = c.y + 0.24; g.fillStyle = '#2a1f2e'; g.beginPath(); g.arc(c.x, ky, 0.175, 0, 7); g.fill(); g.fillStyle = '#e9b48a'; g.beginPath(); g.arc(c.x, ky, 0.145, 0, 7); g.fill(); g.fillStyle = '#fff6e4'; g.beginPath(); g.arc(c.x, ky + 0.015, 0.155, -0.25, Math.PI + 0.25); g.fill(); g.fillStyle = K.main; g.fillRect(c.x - 0.03, ky + 0.02, 0.06, 0.145);
  }
  /** Gambar satu pandangan di kotak (x,y,w,h) piksel. rival = pemanjat lain (penanda ketinggian). */
  draw(g, c, x, y, w, h, t, dt, { ghosts = true, label = '', portrait = false } = {}) {
    const S = Math.min(h / 6.3, w / 5.4), want = Math.max(c.y + (portrait ? 0.7 : 0.55), h / S / 2 - 0.7); this.cy += (want - this.cy) * (1 - Math.exp(-dt * (c.fall ? 9 : 5))); this.cx += (c.x * (w / S < 7 ? 0.45 : 0.15) - this.cx) * (1 - Math.exp(-dt * 3)); this.S = S; this.box = { x, y, w, h };
    const prog = cl(c.height / this.peak.h); g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); this.sky(g, w, h, prog, t); this.sh = Math.max(0, this.sh - dt * 2.4);
    const kx = Math.sin(t * 71) * this.sh * 0.1, ky = Math.cos(t * 63) * this.sh * 0.1, M = HALF + 1, X = (q) => w / 2 + (q - this.cx + kx) * S, Y = (q) => h / 2 - (q - this.cy + ky) * S, lo = this.cy - h / S / 2, hi = this.cy + h / S / 2;
    const topY = Y(this.peak.h + 0.25); g.save(); g.beginPath(); g.rect(0, topY, w, Math.max(0, h - topY)); g.clip();
    for (let i = Math.floor(lo / CH); i * CH < Math.min(hi, this.peak.h + 1); i++) { if (i < 0) continue; g.drawImage(this.chunk(i, S), X(-M), Y((i + 1) * CH) - 1, M * 2 * S, CH * S + 2); } g.restore();
    g.setTransform(1, 0, 0, 1, 0, 0); g.translate(x, y); g.transform(S, 0, 0, -S, X(0), Y(0));
    if (hi > this.peak.h - 1) { g.fillStyle = this.L.ledge; g.beginPath(); g.moveTo(-HALF - 0.3, this.peak.h + 0.1); for (let q = -HALF; q <= HALF; q += 0.4) g.lineTo(q, this.peak.h + 0.3 + hash(q * 5, 1) * 0.12); g.lineTo(HALF + 0.3, this.peak.h + 0.08); g.lineTo(-HALF, this.peak.h); g.fill(); }
    if (lo < 0) { g.fillStyle = this.L.near; g.fillRect(-40, lo - 1, 80, -lo + 1 - 0.3); g.fillStyle = this.L.ledge; g.fillRect(-40, -0.35, 80, 0.36); }
    const cand = {}; if (!c.fall && !c.done) for (const s of ['L', 'R']) if (c.grip[s] == null) { const q = c.candidate(s); if (q) cand[q.h.id] = Math.max(cand[q.h.id] || 0, 1 - q.d / 1.2); }
    for (const q of c.holds) if (q.y > lo - 1 && q.y < hi + 1 && c.usable(q)) this.hold(g, q, c, t, cand[q.id] || 0);
    this.climber(g, c, t, dt);
    if (ghosts && !c.fall && !c.done) for (const s of ['L', 'R']) if (c.grip[s] == null) { const q = c.hand(s); g.strokeStyle = '#fff'; g.lineWidth = 0.035; g.setLineDash([0.09, 0.07]); g.beginPath(); g.arc(q.x, q.y, 0.2, t * 2, t * 2 + 6.28); g.stroke(); g.setLineDash([]); }
    for (const r of c.rocks) { if (r.warn > 0) continue; g.save(); g.translate(r.x, r.y); g.rotate(t * 5); g.fillStyle = '#2a1f2e'; g.beginPath(); for (let i = 0; i < 8; i++) g.lineTo(Math.cos(i * 0.785) * (0.27 + hash(i, 3) * 0.07), Math.sin(i * 0.785) * (0.27 + hash(i, 3) * 0.07)); g.fill(); g.fillStyle = `hsl(${this.L.rock[0]} ${this.L.rock[1]}% ${this.L.rock[2] - 6}%)`; g.beginPath(); for (let i = 0; i < 8; i++) g.lineTo(Math.cos(i * 0.785) * (0.22 + hash(i, 3) * 0.07), Math.sin(i * 0.785) * (0.22 + hash(i, 3) * 0.07)); g.fill(); g.restore(); }
    for (const p of this.parts) { p.t += dt; p.vy -= p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; g.globalAlpha = cl(1 - p.t / p.l); g.fillStyle = p.c; g.beginPath(); g.arc(p.x, p.y, p.s, 0, 7); g.fill(); } g.globalAlpha = 1; this.parts = this.parts.filter((p) => p.t < p.l);
    g.setTransform(1, 0, 0, 1, 0, 0); g.translate(x, y);
    const snow = this.peak.id === 'salju' || (this.peak.id === 'raksasa' && c.height > 90), gust = c.wind && c.wind.warn <= 0, wd = c.wind ? c.wind.dir : 0;
    if (snow) { g.fillStyle = 'rgba(255,255,255,.85)'; for (let i = 0; i < 40; i++) { const z = 0.5 + hash(i, 1), px = (((hash(i, 2) + t * 0.03 * z + (gust ? wd * t * 0.9 : Math.sin(t + i) * 0.01)) % 1) + 1) % 1, q = (hash(i, 3) + t * 0.11 * z + this.cy * 0.12 * z) % 1; g.beginPath(); g.arc(px * w, q * h, h * 0.0035 * z + 1, 0, 7); g.fill(); } }
    if (gust) { g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = Math.max(2, h * 0.004); g.lineCap = 'round'; for (let i = 0; i < 9; i++) { const u = (hash(i, 8) + t * 1.5) % 1.3 - 0.15, q = hash(i, 9) * h, a = (wd > 0 ? u : 1 - u) * w; g.beginPath(); g.moveTo(a, q); g.quadraticCurveTo(a - wd * w * 0.08, q - h * 0.02, a - wd * w * 0.17, q); g.stroke(); } }
    for (const r of c.rocks) if (r.warn > 0) { const px = X(r.x), s = h * 0.05, b = 0.6 + 0.4 * Math.sin(t * 16); g.globalAlpha = 0.16 * b; g.fillStyle = '#ff3b2f'; g.fillRect(px - S * 0.5, 0, S, h); g.globalAlpha = b; g.fillStyle = '#ff3b2f'; g.beginPath(); g.moveTo(px, h * 0.24 + s); g.lineTo(px - s, h * 0.24 - s * 0.7); g.lineTo(px + s, h * 0.24 - s * 0.7); g.fill(); g.fillStyle = '#fff'; g.font = `800 ${s}px Figtree,system-ui,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('!', px, h * 0.24 - s * 0.12); g.globalAlpha = 1; }
    if (this.flash > 0) { this.flash -= dt * 2.5; g.fillStyle = `rgba(255,60,40,${cl(this.flash) * 0.35})`; g.fillRect(0, 0, w, h); }
    g.restore();
  }
  /** Piksel kanvas -> meter. */
  toWorld(px, py) { const b = this.box; return { x: (px - b.x - b.w / 2) / this.S + this.cx, y: this.cy - (py - b.y - b.h / 2) / this.S }; }
  toScreen(wx, wy) { const b = this.box; return { x: b.x + b.w / 2 + (wx - this.cx) * this.S, y: b.y + b.h / 2 - (wy - this.cy) * this.S }; }
}
