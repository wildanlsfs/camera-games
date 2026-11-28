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
export class SlotTracker {
  constructor(n = 1, hold = 0.35) { this.n = n; this.hold = hold; this.reset(); }
  reset() { this.x = [null, null]; this.lm = [null, null]; this.seen = [-Infinity, -Infinity]; }
  setPlayers(n) { this.n = n; this.reset(); }
  /** people = daftar landmark (satu per orang terdeteksi). Mengembalikan landmark per slot (null bila tak terlihat). */
  update(people, now, smooth = 0.6) {
    const ppl = (people || []).filter((p) => p && p.length >= 29).slice(0, 2);
    let idx;
    if (this.n === 1) {
      let best = ppl.length ? 0 : -1;
      if (ppl.length > 1 && this.x[0] != null) best = Math.abs(centerX(ppl[1]) - this.x[0]) < Math.abs(centerX(ppl[0]) - this.x[0]) ? 1 : 0;
      idx = [best, -1];
    } else idx = assignSlots(this.x, ppl.map(centerX));
    for (let s = 0; s < this.n; s++) {
      if (idx[s] >= 0) {
        const lm = ppl[idx[s]];
        this.lm[s] = smoothLandmarks(this.lm[s], lm, smooth);
        this.x[s] = centerX(lm); this.seen[s] = now;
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
