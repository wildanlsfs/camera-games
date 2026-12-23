// belajar.js - bagian bersama game belajar: suara baca, pembaca badan, kursor tangan, bidang layar, dan gambar anak.
import { HandAim } from './kit.js';
export const rnd = (i, s = 0) => { let h = Math.imul(i + 1, 374761393) ^ Math.imul(s + 7, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export function shuffle(a, R) { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; }
// ---- suara baca: hanya bila perangkat punya suara bahasa itu
const V = {}; const pick = () => { try { for (const v of speechSynthesis.getVoices()) { const l = v.lang.slice(0, 2).toLowerCase(); if (!V[l]) V[l] = v; } } catch (_) {} };
try { pick(); speechSynthesis.addEventListener('voiceschanged', pick); } catch (_) {}
export function speak(text, { lang = 'id', muted = false, cut = true } = {}) { if (!V[lang] || muted) return false; try { if (cut) speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.voice = V[lang]; u.lang = V[lang].lang; u.rate = 0.9; speechSynthesis.speak(u); return true; } catch (_) { return false; } }
/** Dua tangan → titik 0..1 (x kanan, y atas) di bidang pemain. */
export class HandPair {
  constructor() { this.a = [new HandAim('L'), new HandAim('R')]; } reset() { this.a.forEach((h) => h.reset()); }
  update(lm, asp, dt) { return this.a.map((h) => { h.update(lm, asp, dt); return { x: h.x, y: h.y, on: h.on && h.up }; }); }
}
/** Badan bergeser ke samping (lean -1..1), satu tangan diangkat (up, sekali per angkatan), kedua tangan (both). */
export class BodyReader {
  constructor() { this.reset(); } reset() { this.bx = null; this.sw = 0; this.lean = 0; this.hand = true; this.two = true; }
  update(lm, asp, dt, still = false) {
    if (!lm) { this.lean = 0; return { lean: 0, up: false, both: false }; } const w = Math.hypot((lm[11].x - lm[12].x) * asp, lm[11].y - lm[12].y); this.sw = this.sw ? this.sw + (w - this.sw) * Math.min(1, dt * (w > this.sw ? 3 : 0.6)) : w;
    const u = Math.max(0.04, this.sw), x = (-(lm[11].x + lm[12].x) / 2) * asp, y = (lm[11].y + lm[12].y) / 2; if (this.bx === null) this.bx = x; if (still) this.bx += (x - this.bx) * (1 - Math.exp(-dt * 6));
    const s = (x - this.bx) / u, a = Math.abs(s); if (!still && a < 0.12) this.bx += (x - this.bx) * Math.min(1, dt * 0.2); const L = a < 0.22 ? 0 : Math.sign(s) * clamp((a - 0.22) / 0.55, 0, 1); this.lean += (L - this.lean) * Math.min(1, dt * 14); if (!L && Math.abs(this.lean) < 0.03) this.lean = 0;
    const h = [15, 16].map((i) => ((lm[i].visibility ?? 1) > 0.4 ? (y - lm[i].y) / u : -9)), hi = Math.max(...h), lo = Math.min(...h), w1 = this.hand, w2 = this.two; this.hand = hi > (w1 ? 0.1 : 0.45); this.two = lo > (w2 ? 0.1 : 0.45); return { lean: this.lean, up: !still && this.hand && !w1, both: !still && this.two && !w2 };
  }
}
/** Pindah sorotan dengan tombol panah / remote: sasaran terdekat ke arah (dx, dy; y atas). */
export function nav(list, cur, dx, dy) { if (!list.length) return null; const c = list.find((q) => q.id === cur); if (!c) return list[0].id; let best = c.id, bd = 1e9; for (const q of list) { const x = q.x - c.x, y = q.y - c.y, al = x * dx + y * dy, of = Math.abs(x * dy) + Math.abs(y * dx), d = al + of * 1.6; if (q !== c && al > 0.03 && d < bd) { bd = d; best = q.id; } } return best; }
export const KEYS = { KeyA: [0, -1, 0], KeyD: [0, 1, 0], KeyW: [0, 0, 1], KeyS: [0, 0, -1], ArrowLeft: [1, -1, 0], ArrowRight: [1, 1, 0], ArrowUp: [1, 0, 1], ArrowDown: [1, 0, -1], Space: [0], Enter: [1] };
/** Bidang main tiap pemain di bawah papan soal. top = bagian layar untuk papan. */
export function panes(W, H, n, menu, top) {
  const por = W < H; if (menu) return Array.from({ length: n }, (_, i) => (por ? { x: (W / n) * i, y: H * 0.27, w: W / n, h: H * 0.2 } : { x: W * 0.4 + (W * 0.6 / n) * i, y: H * 0.2, w: (W * 0.6) / n, h: H * 0.5 }));
  const y = H * top, h = H - y; return Array.from({ length: n }, (_, i) => (por ? { x: 0, y: y + (h / n) * i, w: W, h: h / n } : { x: (W / n) * i, y, w: W / n, h }));
}
export function wrap(g, text, w) { const out = []; let l = ''; for (const k of text.split(' ')) { const t = l ? l + ' ' + k : k; if (l && g.measureText(t).width > w) { out.push(l); l = k; } else l = t; } if (l) out.push(l); return out; }
/** Tulis teks (rata tengah, textAlign center) sebesar mungkin sampai muat di kotak; kembalikan tinggi terpakai. */
export function fitText(g, text, x, y, w, h, size, font, { min = 0.4, lh = 1.18, mid = true } = {}) { let s = size, L; for (; ; s *= 0.93) { g.font = font(s); L = wrap(g, text, w); if ((L.length * s * lh <= h && L.every((q) => g.measureText(q).width <= w)) || s < size * min) break; } const H = L.length * s * lh, y0 = mid ? y + (h - H) / 2 : y; g.textBaseline = 'middle'; L.forEach((q, i) => g.fillText(q, x + w / 2, y0 + s * lh * (i + 0.5))); return H; }
/** Anak, wajah satu bidang polos. s = tinggi, y = telapak kaki. head: peci | kerudung | topi | rambut. */
export function kid(g, x, y, s, { top = '#e8513f', dark = '#b93a2c', leg = '#35566b', head = 'peci', hat = '#22304a', skin = '#d99a6c', lean = 0, up = 0, walk = 0, sarung = '', face = 0, one = 0 } = {}) {
  g.save(); g.translate(x, y); g.rotate(lean * 0.14); g.lineCap = g.lineJoin = 'round';
  for (const q of [-1, 1]) { const k = Math.sin(walk + (q > 0 ? 3.14 : 0)) * (walk ? 0.07 : 0); g.strokeStyle = leg; g.lineWidth = s * 0.1; g.beginPath(); g.moveTo(q * s * 0.075, -s * 0.3); g.lineTo(q * s * 0.085 + k * s, -s * 0.05); g.stroke(); g.fillStyle = '#5a3b2a'; g.beginPath(); g.ellipse(q * s * 0.09 + k * s, -s * 0.025, s * 0.075, s * 0.035, 0, 0, 7); g.fill(); }
  if (sarung) { g.fillStyle = sarung; g.beginPath(); g.moveTo(-s * 0.15, -s * 0.36); g.lineTo(s * 0.15, -s * 0.36); g.lineTo(s * 0.18, -s * 0.06); g.lineTo(-s * 0.18, -s * 0.06); g.fill(); g.strokeStyle = '#ffffff55'; g.lineWidth = s * 0.012; for (const q of [-0.1, 0, 0.1]) { g.beginPath(); g.moveTo(q * s, -s * 0.36); g.lineTo(q * s * 1.15, -s * 0.06); g.stroke(); } g.beginPath(); g.moveTo(-s * 0.16, -s * 0.2); g.lineTo(s * 0.16, -s * 0.2); g.stroke(); }
  const arm = (q) => { const u = one ? (q === one ? up : 0) : up, a = 1.2 - u * 2.45, L = s * 0.25, ax = q * (s * 0.13 + Math.cos(a) * L), ay = -s * 0.56 + Math.sin(a) * L; g.strokeStyle = dark; g.lineWidth = s * 0.095; g.beginPath(); g.moveTo(q * s * 0.13, -s * 0.56); g.lineTo(ax, ay); g.stroke(); g.fillStyle = skin; g.beginPath(); g.arc(ax + q * Math.cos(a) * s * 0.03, ay + Math.sin(a) * s * 0.03, s * 0.05, 0, 7); g.fill(); }; arm(-1); arm(1);
  g.fillStyle = top; g.beginPath(); g.roundRect(-s * 0.165, -s * 0.63, s * 0.33, s * 0.35, s * 0.09); g.fill(); g.fillStyle = dark; g.fillRect(-s * 0.012, -s * 0.6, s * 0.024, s * 0.14);
  const hx = face * s * 0.02, hy = -s * 0.77;
  if (head === 'kerudung') { g.fillStyle = hat; g.beginPath(); g.arc(hx, hy, s * 0.185, 0, 7); g.fill(); g.beginPath(); g.moveTo(-s * 0.18, hy); g.quadraticCurveTo(-s * 0.24, -s * 0.5, -s * 0.16, -s * 0.44); g.quadraticCurveTo(0, -s * 0.37, s * 0.16, -s * 0.44); g.quadraticCurveTo(s * 0.24, -s * 0.5, s * 0.18, hy); g.fill(); g.fillStyle = skin; g.beginPath(); g.ellipse(hx, hy + s * 0.01, s * 0.118, s * 0.128, 0, 0, 7); g.fill(); }
  else { g.fillStyle = skin; g.fillRect(-s * 0.04, -s * 0.67, s * 0.08, s * 0.06); g.beginPath(); g.arc(hx, hy, s * 0.155, 0, 7); g.fill(); g.fillStyle = '#2a1c1a'; g.beginPath(); g.arc(hx, hy - s * 0.015, s * 0.163, 3.3, 6.12); g.fill(); if (head === 'peci') { g.fillStyle = hat; g.beginPath(); g.moveTo(hx - s * 0.155, hy - s * 0.05); g.lineTo(hx - s * 0.135, hy - s * 0.19); g.quadraticCurveTo(hx, hy - s * 0.225, hx + s * 0.135, hy - s * 0.19); g.lineTo(hx + s * 0.155, hy - s * 0.05); g.quadraticCurveTo(hx, hy - s * 0.09, hx - s * 0.155, hy - s * 0.05); g.fill(); } if (head === 'topi') { g.fillStyle = hat; g.beginPath(); g.moveTo(hx - s * 0.3, hy - s * 0.05); g.quadraticCurveTo(hx, hy - s * 0.12, hx + s * 0.3, hy - s * 0.05); g.quadraticCurveTo(hx + s * 0.08, hy - s * 0.2, hx, hy - s * 0.29); g.quadraticCurveTo(hx - s * 0.08, hy - s * 0.2, hx - s * 0.3, hy - s * 0.05); g.fill(); } }
  g.restore();
}
/** Kursor tangan: lingkaran warna pemain, cincin = lama menahan 0..1. */
export function cursor(g, x, y, r, col, k = 0, ring = '#fff') { g.fillStyle = '#00000030'; g.beginPath(); g.arc(x, y + r * 0.18, r, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.fillStyle = col; g.beginPath(); g.arc(x, y, r * 0.76, 0, 7); g.fill(); if (k > 0) { g.strokeStyle = ring; g.lineWidth = r * 0.34; g.lineCap = 'round'; g.beginPath(); g.arc(x, y, r * 1.32, -1.57, -1.57 + Math.min(1, k) * 6.28); g.stroke(); } }
export class Bits { constructor() { this.a = []; } burst(x, y, u, n, cols, up = 1) { for (let i = 0; i < n; i++) this.a.push({ x, y, vx: (Math.random() - 0.5) * u * 9, vy: -(0.4 + Math.random()) * u * 6 * up, l: 0.8 + Math.random() * 0.6, c: cols[i % cols.length], r: u * (0.09 + Math.random() * 0.1), w: Math.random() * 6 }); } draw(g, dt, u) { this.a = this.a.filter((b) => (b.l -= dt) > 0); for (const b of this.a) { b.vy += u * 11 * dt; b.x += b.vx * dt; b.y += b.vy * dt; g.globalAlpha = Math.min(1, b.l * 2); g.fillStyle = b.c; g.beginPath(); g.ellipse(b.x, b.y, b.r, b.r * 0.6, b.w + b.l * 4, 0, 7); g.fill(); } g.globalAlpha = 1; } }
