// players.js - penugasan pemain kiri/kanan yang stabil untuk mode 2 pemain (murni, bisa dites di Node).
import { calibCheck, smoothLandmarks } from './pose-lib.js';

/** Posisi x pusat badan di LAYAR (0 kiri .. 1 kanan; kamera dicermin) dari landmark mentah. */
export const centerX = (lm) => 1 - (lm[11].x + lm[12].x + lm[23].x + lm[24].x) / 4;

/**
 * Tetapkan orang ke slot [kiri, kanan]. prev = [x0|null, x1|null] posisi terakhir tiap slot; centers = x tiap orang terdeteksi.
 * Mengembalikan [indeksOrangUntukSlot0, indeksOrangUntukSlot1] (-1 = kosong). Memilih penugasan dengan total jarak
 * terkecil dari posisi terakhir, jadi tidak tertukar saat orang bergerak.
 */
export function assignSlots(prev, centers) {
  const n = Math.min(2, centers.length);
  if (n === 0) return [-1, -1];
  const e = [prev[0] ?? 0.3, prev[1] ?? 0.7];
  if (n === 1) {
    const c = centers[0];
    if (prev[0] == null && prev[1] == null) return c < 0.5 ? [0, -1] : [-1, 0];
    return Math.abs(c - e[0]) <= Math.abs(c - e[1]) ? [0, -1] : [-1, 0];
  }
  if (prev[0] == null && prev[1] == null) return centers[0] <= centers[1] ? [0, 1] : [1, 0];
  const keep = Math.abs(centers[0] - e[0]) + Math.abs(centers[1] - e[1]);
  const swap = Math.abs(centers[1] - e[0]) + Math.abs(centers[0] - e[1]);
  return swap < keep - 1e-9 ? [1, 0] : [0, 1];
}

/** Pelacak slot: menyimpan penugasan, memperhalus landmark, dan menahan slot sebentar bila orang hilang sesaat. */
/** Warna rata-rata (r,g,b 0..255) dari area badan (bahu-pinggul) di kanvas pose; null bila tak terbaca. */
export function torsoColor(ctx, lm, w, h) {
  try {
    const xs = [lm[11], lm[12], lm[23], lm[24]];
    if (xs.some((q) => !q || (q.visibility ?? 1) < 0.3)) return null;
    const x0 = Math.min(...xs.map((q) => q.x)), x1 = Math.max(...xs.map((q) => q.x)), y0 = Math.min(...xs.map((q) => q.y)), y1 = Math.max(...xs.map((q) => q.y));
    const mx = (x1 - x0) * 0.25, my = (y1 - y0) * 0.2;
    const px = Math.max(0, Math.floor((x0 + mx) * w)), py = Math.max(0, Math.floor((y0 + my) * h));
    const pw = Math.min(w - px, Math.floor((x1 - x0 - 2 * mx) * w)), ph = Math.min(h - py, Math.floor((y1 - y0 - 2 * my) * h));
    if (pw < 3 || ph < 3) return null;
    const d = ctx.getImageData(px, py, pw, ph).data; let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < d.length; i += 16) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
    return n ? [r / n, g / n, b / n] : null;
  } catch (_) { return null; }
}
const chroma = (c) => { const s = c[0] + c[1] + c[2] + 1e-6; return [c[0] / s, c[1] / s, c[2] / s, s / 765]; };
/** Beda warna 0..~1: kromatik (jenis warna) + sedikit kecerahan. */
export function colorDist(a, b) {
  if (!a || !b) return 0;
  const A = chroma(a), B = chroma(b);
  return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]) * 2.2 + Math.abs(A[3] - B[3]) * 0.4;
}
/** Biaya mencocokkan orang ke slot: posisi (diprediksi dari kecepatan), lebar bahu, dan warna baju. Makin kecil makin cocok. */
export function matchCost(slot, person, dt = 0) {
  const px = slot.x + (slot.vx || 0) * Math.min(dt, 0.4);
  let c = Math.abs(person.x - px);
  if (slot.sw && person.sw) c += 2 * Math.abs(person.sw - slot.sw);
  c += 0.9 * colorDist(slot.col, person.col);
  return c;
}
/**
 * Penugasan 2 slot dengan identitas stabil (tanpa zona layar). slots[s] = {x,vx,sw,col,dt} | null (belum pernah terlihat).
 * people = [{x,sw,col}]. Mengembalikan [indeksOrangUntukSlot0, indeksOrangUntukSlot1]. Orang yang bertukar posisi tetap di slotnya.
 */
export function assignIdentity(slots, people) {
  const n = Math.min(2, people.length);
  if (n === 0) return [-1, -1];
  const known = [slots[0], slots[1]];
  if (!known[0] && !known[1]) return n === 1 ? (people[0].x < 0.5 ? [0, -1] : [-1, 0]) : (people[0].x <= people[1].x ? [0, 1] : [1, 0]);
  const cost = (s, i) => (known[s] ? matchCost(known[s], people[i], known[s].dt) : 0.35);
  if (n === 1) return cost(0, 0) <= cost(1, 0) ? [0, -1] : [-1, 0];
  return cost(0, 0) + cost(1, 1) <= cost(0, 1) + cost(1, 0) + 1e-9 ? [0, 1] : [1, 0];
}

export class SlotTracker {
  constructor(n = 1, hold = 0.35) { this.n = n; this.hold = hold; this.reset(); }
  reset() { this.x = [null, null]; this.lm = [null, null]; this.seen = [-Infinity, -Infinity]; this.vx = [0, 0]; this.sw = [null, null]; this.col = [null, null]; }
  setPlayers(n) { this.n = n; this.reset(); }
  /** people = daftar landmark (satu per orang terdeteksi). Mengembalikan landmark per slot (null bila tak terlihat). */
  update(people, now, smooth = 0.6, feats = null) {
    const raw = (people || []).map((p, i) => ({ p, f: feats ? feats[i] : null })).filter((o) => o.p && o.p.length >= 29).slice(0, 2);
    const ppl = raw.map((o) => o.p), pf = raw.map((o) => o.f);
    let idx;
    if (this.n === 1) {
      let best = ppl.length ? 0 : -1;
      if (ppl.length > 1 && this.x[0] != null) best = Math.abs(centerX(ppl[1]) - this.x[0]) < Math.abs(centerX(ppl[0]) - this.x[0]) ? 1 : 0;
      idx = [best, -1];
    } else {
      const slots = [0, 1].map((s) => (this.x[s] == null ? null : { x: this.x[s], vx: this.vx[s], sw: this.sw[s], col: this.col[s], dt: Math.min(1, now - this.seen[s]) }));
      idx = assignIdentity(slots, ppl.map((lm, i) => ({ x: centerX(lm), sw: Math.hypot(lm[11].x - lm[12].x, lm[11].y - lm[12].y), col: pf[i] })));
    }
    for (let s = 0; s < this.n; s++) {
      if (idx[s] >= 0) {
        const lm = ppl[idx[s]];
        this.lm[s] = smoothLandmarks(this.lm[s], lm, smooth);
        const nx = centerX(lm), dt = now - this.seen[s];
        if (this.x[s] != null && dt > 0 && dt < 0.5) this.vx[s] = this.vx[s] * 0.6 + ((nx - this.x[s]) / dt) * 0.4; else this.vx[s] = 0;
        const nsw = Math.hypot(lm[11].x - lm[12].x, lm[11].y - lm[12].y); this.sw[s] = this.sw[s] == null ? nsw : this.sw[s] * 0.9 + nsw * 0.1;
        const f = pf[idx[s]]; if (f) this.col[s] = this.col[s] ? this.col[s].map((v, k) => v * 0.9 + f[k] * 0.1) : f.slice();
        this.x[s] = nx; this.seen[s] = now;
      } else if (now - this.seen[s] > this.hold) this.lm[s] = null; // x dipertahankan supaya orang yang kembali masuk ke slot yang sama
    }
    return this.lm.slice(0, this.n);
  }
  /** Hapus slot yang sudah lama tidak terlihat (dipanggil tiap frame tanpa deteksi baru). */
  expire(now) { for (let s = 0; s < this.n; s++) if (this.lm[s] && now - this.seen[s] > this.hold) this.lm[s] = null; }
  visible(s, now) { return !!this.lm[s] && now - this.seen[s] <= this.hold; }
  count(now) { let c = 0; for (let s = 0; s < this.n; s++) if (this.visible(s, now)) c++; return c; }
}

/** Kalibrasi 2 orang: keduanya terlihat seluruh badan, dengan jarak cukup. lms = [kiri, kanan]. */
export function calibCheck2(lms) {
  const [a, b] = lms || [];
  if (!a || !b) return { ok: false, code: 'need2', hint: 'Butuh 2 orang: berdiri berdampingan.' };
  const names = ['di kiri', 'di kanan'];
  for (let i = 0; i < 2; i++) {
    const c = calibCheck([a, b][i]);
    if (!c.ok && c.code !== 'center') return { ok: false, code: c.code, hint: `Orang ${names[i]}: ${c.hint.charAt(0).toLowerCase() + c.hint.slice(1)}` };
  }
  if (Math.abs(centerX(b) - centerX(a)) < 0.2) return { ok: false, code: 'close', hint: 'Geser menjauh sedikit, beri jarak antar kalian.' };
  return { ok: true, code: 'ok', hint: 'Pas! Tahan sebentar...' };
}
