// pasar-logic.js - pesanan pembeli, keranjang, uang, dan tangan yang memindahkan barang. Tanpa DOM.
import { makeRng } from './kit.js'; import { shuffle } from './belajar.js';
export const FRUIT = { apel: 'apel', jeruk: 'jeruk', pisang: 'pisang' }, UANG = { r1: 1, r2: 2, r5: 5 }, rp = (n) => `Rp${n}.000`;
export const LEVELS = [
  { id: 'hitung', name: 'Hitung buah', note: 'Ambil sebanyak pesanan', trays: ['apel', 'jeruk'] }, { id: 'tambah', name: 'Kurang berapa?', note: 'Keranjang sudah berisi', trays: ['apel', 'jeruk'] },
  { id: 'kurang', name: 'Kelebihan', note: 'Keluarkan yang berlebih', trays: ['apel', 'jeruk'] }, { id: 'uang', name: 'Bayar pas', note: 'Uang Rp1.000 sampai Rp5.000', trays: ['r1', 'r2', 'r5'] },
];
export const ROUNDS = 6, CAP = 12, PEMBELI = ['Bu Sari', 'Pak Umar', 'Kak Nisa', 'Pak Hasan', 'Bu Aminah', 'Kak Yusuf', 'Bu Rina', 'Pak Salim'];
/** Tampilan tiap pembeli (nomor di LOOK scene.js), supaya cocok dengan namanya. */
const LOOK = { 'Bu Sari': 0, 'Kak Nisa': 2, 'Bu Aminah': 4, 'Bu Rina': 2, 'Pak Umar': 1, 'Pak Hasan': 3, 'Pak Salim': 1, 'Kak Yusuf': 5 };
const I = (R, a, b) => a + Math.floor(R() * (b - a + 1));
export function makeOrder(id, k, R) {
  const hard = k >= ROUNDS / 2, f = R() < 0.5 ? 'apel' : 'jeruk', o = f === 'apel' ? 'jeruk' : 'apel';
  if (id === 'hitung') { const want = hard ? { [f]: I(R, 2, 5), [o]: I(R, 1, 4) } : { [f]: I(R, 2 + k, 5 + k) }; return { want, start: [], text: Object.entries(want).map(([a, n]) => `${n} ${a}`).join(' dan '), sub: 'Ambil dari peti, masukkan ke keranjang' }; }
  if (id === 'tambah') { const n = hard ? I(R, 6, 10) : I(R, 3, 6), a = I(R, 1, n - (hard ? 2 : 1)); return { want: { [f]: n }, start: Array(a).fill(f), text: `${n} ${f}`, sub: `Keranjang sudah berisi ${a}`, eq: `${a} + ${n - a} = ${n}` }; }
  if (id === 'kurang') { const a = hard ? I(R, 7, 10) : I(R, 4, 7), n = I(R, 1, a - (hard ? 2 : 1)); return { want: { [f]: n }, start: Array(a).fill(f), text: `${n} ${f}`, sub: `Keranjang berisi ${a}, kelebihan`, eq: `${a} − ${a - n} = ${n}` }; }
  const each = I(R, 1, 3), c = I(R, 2, 4), sum = hard ? each * c : I(R, 3, 9); return { want: null, sum, start: [], text: hard ? `${c} ${f}, @ ${rp(each)}` : rp(sum), sub: hard ? 'Hitung harganya, lalu bayar pas' : 'Bayar dengan uang pas', eq: hard ? `${c} × ${rp(each)} = ${rp(sum)}` : '' };
}
export const total = (b) => b.reduce((a, q) => a + (UANG[q] || 0), 0), count = (b, k) => b.filter((q) => q === k).length;
/** Letak di bidang pemain 0..1 (y atas). */
/** Jari-jari tempat (bagian dari tinggi bidang); bidang tinggi memakai susunan bertingkat yang lebih besar. */
export const rad = (asp) => Math.min(0.17, asp * (asp < 1 ? 0.135 : 0.095));
export function spots(lv, asp) { const n = lv.trays.length, por = asp < 1, T = lv.trays.map((k, i) => ({ id: k, kind: 'tray', x: por ? (n === 3 ? 0.18 + i * 0.32 : 0.27 + i * 0.46) : n === 3 ? 0.1 + i * 0.195 : 0.12 + i * 0.2, y: por ? 0.17 : 0.2 })); return [...T, { id: 'keranjang', kind: 'basket', x: por ? 0.36 : n === 3 ? 0.74 : 0.66, y: por ? 0.58 : 0.24 }, { id: 'lonceng', kind: 'bell', x: por ? 0.83 : 0.9, y: por ? 0.6 : 0.68 }]; }
export class Stall {
  constructor(lv, { players = 1, seed = 1 } = {}) { this.lv = lv; this.n = players; const R = makeRng(seed), who = shuffle(PEMBELI, R); this.set = []; while (this.set.length < ROUNDS) { const o = makeOrder(lv.id, this.set.length, R); if (!this.set.some((q) => q.text === o.text && q.sub === o.sub)) { const w = who[this.set.length]; this.set.push({ ...o, who: w, look: LOOK[w] }); }; } this.k = 0; this.t = 0; this.done = false; this.good = 0; this.winner = -1; this.asp = [1.7, 1.7]; this.p = Array.from({ length: players }, (_, i) => ({ i, score: 0, first: 0, wrong: 0, help: false, basket: this.q.start.slice(), hand: [this.h(), this.h()] })); }
  h() { return { held: null, zone: '', t: 0, fresh: false }; } get q() { return this.set[this.k]; }
  ok(p) { const q = this.q; return q.want ? p.basket.length === Object.values(q.want).reduce((a, b) => a + b, 0) && Object.entries(q.want).every(([k, n]) => count(p.basket, k) === n) : total(p.basket) === q.sum; }
  need(z) { return z.kind === 'bell' ? 0.8 : z.kind === 'basket' ? 0.75 : 0.26; }
  put(p, k, ev) { if (p.basket.length >= CAP) { ev.push({ type: 'full', p }); return false; } p.basket.push(k); ev.push({ type: 'put', p, k }); return true; }
  submit(p, ev) { if (this.good > 0) return; if (this.ok(p)) { p.score++; if (!p.help) p.first++; this.winner = p.i; this.good = 2.4; ev.push({ type: 'right', p, q: this.q }); } else { p.wrong++; p.help = true; ev.push({ type: 'wrong', p, tip: this.tip(p) }); } }
  tip(p) { const q = this.q; if (!q.want) { const d = total(p.basket) - q.sum; return `Uangnya baru ${total(p.basket) ? rp(total(p.basket)) : 'Rp0'}`.replace('baru', d > 0 ? 'jadi' : 'baru') + (d > 0 ? ', kelebihan' : ', masih kurang'); } for (const k of this.lv.trays) { const a = count(p.basket, k), n = q.want[k] || 0; if (a !== n) return n ? `Ada ${a} ${k}, pesannya ${n}` : `Tidak pesan ${k}`; } return ''; }
  /** acts[i] = { pts: [{x,y,on}], tap: id tempat } */
  step(dt, acts) {
    const ev = []; if (this.done) return ev; this.t += dt; if (this.good > 0) { if ((this.good -= dt) <= 0) { this.good = 0; this.winner = -1; if (++this.k >= ROUNDS) { this.k--; this.done = true; ev.push({ type: 'end' }); } else { for (const p of this.p) { p.basket = this.q.start.slice(); p.help = false; p.hand = [this.h(), this.h()]; } ev.push({ type: 'ask', q: this.q }); } } return ev; }
    for (const p of this.p) {
      const a = acts[p.i] || {}, asp = this.asp[p.i], S = spots(this.lv, asp), R = rad(asp); if (a.tap) { const z = S.find((q) => q.id === a.tap); if (z) { if (z.kind === 'tray') this.put(p, z.id, ev); else if (z.kind === 'bell') this.submit(p, ev); else if (p.basket.length) ev.push({ type: 'take', p, k: p.basket.pop() }); } }
      (a.pts || []).forEach((h, j) => { const H = p.hand[j]; let z = null, bd = 1; if (h.on) for (const q of S) { const d = Math.hypot((q.x - h.x) * asp, q.y - h.y) / (q.kind === 'basket' ? R * 1.35 : R); if (d < bd) { bd = d; z = q; } } const id = z ? z.id : ''; if (id !== H.zone) { H.zone = id; H.t = 0; H.fresh = true; } else H.t += dt; H.k = 0; if (!z || !H.fresh || this.good > 0) return;
        if (z.kind === 'basket' && H.held) { if (this.put(p, H.held, ev)) H.held = null; H.fresh = false; return; } if ((z.kind === 'basket' && !p.basket.length) || (z.kind === 'bell' && H.held)) return; const n = this.need(z); H.k = H.t / n; if (H.t < n) return; H.fresh = false; H.k = 0;
        if (z.kind === 'bell') this.submit(p, ev); else if (z.kind === 'basket') { H.held = p.basket.pop(); ev.push({ type: 'take', p, k: H.held }); } else if (H.held) { ev.push({ type: 'back', p, k: H.held }); H.held = null; } else { H.held = z.id; ev.push({ type: 'grab', p, k: z.id }); } });
    } return ev;
  }
  stars() { const f = this.p[0].first; return f >= ROUNDS - 1 ? 3 : f >= ROUNDS - 3 ? 2 : 1; }
}
/** Langkah berikutnya menuju jawaban: id tempat yang perlu disentuh. */
export function plan(s, p) { const q = s.q; if (s.ok(p)) return 'lonceng'; if (!q.want) { const d = q.sum - total(p.basket); return d < 0 ? 'keranjang' : d >= 5 ? 'r5' : d >= 2 ? 'r2' : 'r1'; } const last = p.basket[p.basket.length - 1]; for (const k of s.lv.trays) if (count(p.basket, k) > (q.want[k] || 0)) return 'keranjang'; for (const k of s.lv.trays) if (count(p.basket, k) < (q.want[k] || 0)) return k; return last ? 'keranjang' : 'lonceng'; }
export class Bot { constructor({ pace = 0.7, slip = 0.05, seed = 4 } = {}) { this.R = makeRng(seed); this.pace = pace; this.slip = slip; this.w = 1.2; } step(dt, s, i = 0) { if (s.good > 0) { this.w = 1.3; return {}; } if ((this.w -= dt) > 0) return {}; this.w = this.pace * (0.7 + this.R() * 0.6); return { tap: this.R() < this.slip ? 'lonceng' : plan(s, s.p[i]) }; } }
