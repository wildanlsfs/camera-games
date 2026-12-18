// gesture.js - pengenalan gerakan tangan murni (tanpa DOM). Input: 21 landmark MediaPipe Hand (x,y 0..1, kamera mentah).
// Sihir:
//  - 'api'   : telunjuk menunjuk (telunjuk lurus, jari lain menekuk)  -> bola api beruntun
//  - 'es'    : dua jari (telunjuk + tengah lurus)                     -> tombak es menembus
//  - 'petir' : kepalan tangan ditahan 0,4 dtk lalu dibuka               -> petir menyambar semua musuh di layar
//  - 'perisai': telapak terbuka ditahan                                -> perisai cahaya
export const SPELLS = {
  api: { name: 'Bola Api', icon: '🔥', cool: 0.35, mana: 4 },
  es: { name: 'Tombak Es', icon: '❄️', cool: 0.8, mana: 10 },
  petir: { name: 'Petir', icon: '⚡', cool: 4, mana: 35 },
  perisai: { name: 'Perisai', icon: '🛡️', cool: 0, mana: 0 }, // menguras mana per detik
};
const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
/** Jari lurus bila ujung lebih jauh dari pergelangan daripada sendi tengahnya (dengan margin). */
export function fingerStates(lm) {
  const w = lm[0], size = Math.max(1e-4, d(lm[0], lm[9]));
  const ext = (tip, pip) => d(lm[tip], w) > d(lm[pip], w) * 1.12 && d(lm[tip], w) / size > 1.15;
  return { index: ext(8, 6), middle: ext(12, 10), ring: ext(16, 14), pinky: ext(20, 18), size };
}
/** Bentuk tangan sesaat: 'tunjuk' | 'dua' | 'kepal' | 'buka' | 'lain' */
export function handShape(lm) {
  if (!lm || lm.length < 21) return 'none';
  const f = fingerStates(lm), n = [f.index, f.middle, f.ring, f.pinky].filter(Boolean).length;
  if (n === 0) return 'kepal';
  if (n >= 4) return 'buka';
  if (f.index && !f.middle && !f.ring && !f.pinky) return 'tunjuk';
  if (f.index && f.middle && !f.ring && !f.pinky) return 'dua';
  return 'lain';
}
/** Titik bidik layar (0..1, sudah dicermin) dari pangkal telunjuk + ujung telunjuk. */
export function aimPoint(lm) { const p = lm[8], b = lm[5]; return { x: 1 - (p.x * 0.6 + b.x * 0.4), y: p.y * 0.6 + b.y * 0.4 }; }

/**
 * Mesin sihir: bentuk harus stabil beberapa frame (anti kedip), petir = kepal ditahan lalu dibuka.
 * update(shape, t, mana) -> {cast: spellId|null, shield: bool, charge: 0..1}
 */
export function createCaster({ stable = 3, chargeTime = 0.4 } = {}) {
  let last = 'none', run = 0, shape = 'none', fistSince = -1, lastCast = {};
  return {
    reset() { last = 'none'; run = 0; shape = 'none'; fistSince = -1; lastCast = {}; },
    update(raw, t, mana = 100) {
      run = raw === last ? run + 1 : 1; last = raw;
      const prev = shape; if (run >= stable) shape = raw;
      const out = { cast: null, shield: false, charge: 0, shape };
      const ready = (id) => t - (lastCast[id] ?? -99) >= SPELLS[id].cool && mana >= SPELLS[id].mana;
      if (shape === 'kepal') { if (fistSince < 0) fistSince = t; out.charge = Math.min(1, (t - fistSince) / chargeTime); }
      if (prev === 'kepal' && shape !== 'kepal') {
        if (fistSince >= 0 && t - fistSince >= chargeTime && shape === 'buka' && ready('petir')) { lastCast.petir = t; out.cast = 'petir'; }
        fistSince = -1;
      }
      if (!out.cast && shape === 'tunjuk' && ready('api')) { lastCast.api = t; out.cast = 'api'; }
      if (!out.cast && shape === 'dua' && ready('es')) { lastCast.es = t; out.cast = 'es'; }
      if (shape === 'buka' && !out.cast && prev === 'buka') out.shield = mana > 0;
      return out;
    },
  };
}

/** Titik tengah telapak (sudah dicermin, 0..1). */
export function palmPoint(lm) {
  let x = 0, y = 0; for (const i of [0, 5, 9, 13, 17]) { x += lm[i].x; y += lm[i].y; }
  return { x: 1 - x / 5, y: y / 5 };
}
/**
 * Bagi tangan menurut posisinya di layar (dicermin): sisi kiri = tangan KIRI pemain (gerak), sisi kanan = tangan KANAN (sihir).
 * Tidak bergantung pada label handedness MediaPipe (label itu terbalik untuk video yang tidak dicermin).
 */
export function assignHands(list) {
  const hs = (list || []).filter((l) => l && l.length >= 21).slice(0, 2).map((lm) => ({ lm, x: palmPoint(lm).x })).sort((a, b) => a.x - b.x);
  if (hs.length === 2) return { left: hs[0].lm, right: hs[1].lm };
  if (hs.length === 1) return hs[0].x < 0.5 ? { left: hs[0].lm, right: null } : { left: null, right: hs[0].lm };
  return { left: null, right: null };
}
/**
 * Joystick tangan kiri. Titik netral = posisi telapak saat tangan pertama terlihat (atau muncul lagi setelah hilang).
 * Geser ke atas = maju (y>0), bawah = mundur, kiri/kanan = ke samping. Zona mati kecil supaya tangan diam = berhenti.
 */
export function createStick({ dead = 0.035, range = 0.12, regrab = 0.6 } = {}) {
  let n = null, lastSeen = -99, x = 0, y = 0;
  const axis = (v) => { const a = Math.abs(v); return a < dead ? 0 : Math.sign(v) * Math.min(1, (a - dead) / (range - dead)); };
  return {
    reset() { n = null; lastSeen = -99; x = 0; y = 0; },
    get neutral() { return n; },
    update(p, t) {
      if (!p) { if (t - lastSeen > 0.15) { x = 0; y = 0; } return { x, y, active: false }; }
      if (!n || t - lastSeen > regrab) n = { x: p.x, y: p.y };
      lastSeen = t;
      x = axis(p.x - n.x); y = axis(n.y - p.y);
      return { x, y, active: true };
    },
  };
}
