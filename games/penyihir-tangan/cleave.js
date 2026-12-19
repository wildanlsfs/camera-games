// cleave.js - Cleave: telunjuk ke atas membekukan waktu, pinch + geser menentukan garis potong, lepas pinch = tebasan (murni, bisa dites).
// Titik layar dalam "ruang aspek": x = ndcX * aspek, y = ndcY (tinggi layar -1..1), supaya jarak di layar tidak melar.
export const CLEAVE = { mana: 20, hold: 0.25, maxFreeze: 4, minLen: 0.18, maxLen: 2.2, cool: 1.0, lostMax: 0.6, fistCancel: 0.5, damage: 10 };

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
/** Batasi titik p supaya tidak lebih jauh dari max dari a (arah tetap). */
export function clampSeg(a, p, max) {
  const d = dist(a, p); if (d <= max || d < 1e-9) return { x: p.x, y: p.y };
  const k = max / d; return { x: a.x + (p.x - a.x) * k, y: a.y + (p.y - a.y) * k };
}
/** Jarak titik c ke ruas a–b. */
export function segDist(c, a, b) {
  const vx = b.x - a.x, vy = b.y - a.y, L = vx * vx + vy * vy;
  const t = L < 1e-12 ? 0 : Math.max(0, Math.min(1, ((c.x - a.x) * vx + (c.y - a.y) * vy) / L));
  return Math.hypot(c.x - (a.x + vx * t), c.y - (a.y + vy * t));
}
/** Lingkaran di layar (pusat c, jari-jari r) tersentuh garis potong a–b? */
export const cutHits = (c, r, a, b) => segDist(c, a, b) <= r;

export function createCleave(cfg = CLEAVE) {
  let st = 'idle', holdT = 0, t = 0, cd = 0, a = null, b = null, lostT = 0, fistT = 0;
  const end = (ev, type, reason) => { ev.push({ type, reason }); st = 'idle'; holdT = 0; a = b = null; cd = type === 'fire' ? cfg.cool : 0.5; };
  return {
    get state() { return st; }, get a() { return a; }, get b() { return b; }, get t() { return t; }, get left() { return Math.max(0, cfg.maxFreeze - t); },
    reset() { st = 'idle'; holdT = 0; t = 0; cd = 0; a = b = null; lostT = 0; fistT = 0; },
    /** point: telunjuk ke atas · pinch: jempol+telunjuk menyatu · pos: titik pinch (ruang aspek) · lost: tangan tak terlihat · fist: kepalan */
    update({ point = false, pinch = false, pos = null, lost = false, fist = false, mana = 100, dt = 0.016 }) {
      const ev = []; cd = Math.max(0, cd - dt);
      if (st === 'idle') {
        holdT = point ? holdT + dt : 0;
        if (point && holdT >= cfg.hold && cd <= 0 && mana >= cfg.mana) { st = 'aim'; t = 0; a = b = null; lostT = 0; fistT = 0; ev.push({ type: 'enter' }); }
        return ev;
      }
      t += dt; lostT = lost ? lostT + dt : 0; fistT = fist && !pinch ? fistT + dt : 0;
      if (t >= cfg.maxFreeze) { end(ev, 'cancel', 'waktu habis'); return ev; }
      if (lostT > cfg.lostMax) { end(ev, 'cancel', 'tangan hilang'); return ev; }
      if (fistT > cfg.fistCancel) { end(ev, 'cancel', 'dikepal'); return ev; }
      if (pinch && pos) {
        if (!a) { a = { x: pos.x, y: pos.y }; b = { x: pos.x, y: pos.y }; ev.push({ type: 'anchor', a }); }
        else b = clampSeg(a, pos, cfg.maxLen);
      } else if (a) {
        if (dist(a, b) >= cfg.minLen) { const A = a, B = b; end(ev, 'fire'); ev[ev.length - 1].a = A; ev[ev.length - 1].b = B; }
        else { a = b = null; ev.push({ type: 'short' }); }
      }
      return ev;
    },
  };
}
