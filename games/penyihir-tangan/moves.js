// moves.js - gerakan tangan kanan di luar pose statis (murni, bisa dites): pukulan, goyangan, dan mesin Bola Elemen.
// Kecepatan dihitung di ruang kamera orang pertama (depan = -z), dalam satuan rig/detik.
// fwWeight: gerak ke/menjauhi kamera hanya terbaca lewat berubahnya ukuran tangan, jadi lemah; diberi bobot lebih agar tinju/lempar ke depan terbaca.
// Ambang diturunkan dari 2,3/2,2 setelah diukur: lempar biasa hanya mencapai ±1,3 (tangan diam + getar landmark ±0,08).
export const MOVES = { punchSpeed: 1.2, punchFwd: 0.4, punchCool: 0.45, punchLock: 0.5, throwSpeed: 1.2, fwWeight: 1.6, reach: 2.4, reachCone: 0.8 };
/** Kecepatan tangan dengan sumbu depan-belakang (z) diberi bobot. */
export const handSpeed = (v, w = MOVES.fwWeight) => (v ? Math.hypot(v.x, v.y, v.z * w) : 0);
/**
 * Kunci kepalan sisa: setelah lempar/pukul, kepalan yang masih tertutup tidak boleh langsung memulai Tombak Petir.
 * arm() dipasang; kepalan baru dibaca lagi setelah tangan terbuka sekali (≥ openNeed detik).
 */
export function createFistLatch(openNeed = 0.12) {
  let on = false, open = 0;
  return { get on() { return on; }, arm() { on = true; open = 0; }, reset() { on = false; open = 0; },
    /** isFist mentah → kepalan yang boleh dipakai spell */
    filter(isFist, dt) { if (!on) return isFist; if (isFist) { open = 0; return false; } open += dt; if (open >= openNeed) on = false; return false; } };
}

/** Pukulan: kepalan yang melesat (dominan ke depan) lebih cepat dari ambang. Mengembalikan {speed} sekali per pukulan, lalu jeda. */
export function createPunch(cfg = MOVES) {
  let cool = 0, fistT = 0;
  return {
    reset() { cool = 0; fistT = 0; },
    update(fist, v, dt, can = true) {
      cool = Math.max(0, cool - dt); fistT = fist ? fistT + dt : 0;
      if (!fist || !can || fistT < 0.06 || cool > 0 || !v) return null;
      const sp = handSpeed(v, cfg.fwWeight), fw = -v.z * cfg.fwWeight;
      if (sp >= cfg.punchSpeed && fw >= sp * cfg.punchFwd) { cool = cfg.punchCool; return { speed: sp }; }
      return null;
    },
  };
}
/** Apakah golem (ex,ez,radius er) terjangkau pukulan dari pemain (px,pz) yang menghadap yaw (depan = (-sin, -cos))? */
export function inPunchReach(px, pz, yaw, ex, ez, er, cfg = MOVES) {
  const dx = ex - px, dz = ez - pz, d = Math.hypot(dx, dz);
  if (d - er * 0.6 > cfg.reach) return false;
  if (d < er) return true;
  const cos = (dx * -Math.sin(yaw) + dz * -Math.cos(yaw)) / Math.max(d, 1e-4);
  return cos >= Math.cos(cfg.reachCone);
}

/** Goyangan: sebuah sumbu bolak-balik minimal `need` titik balik (amplitudo ≥ amp) dalam `win` detik. Panggil update tiap frame; true sekali per goyangan. */
export function createShake({ amp = 0.06, need = 3, win = 0.8 } = {}) {
  let ext = null, dir = 0, turns = [];
  return {
    reset() { ext = null; dir = 0; turns = []; },
    update(v, t) {
      if (ext === null) { ext = v; return false; }
      if (dir === 0) { if (Math.abs(v - ext) > amp) { dir = Math.sign(v - ext); ext = v; } return false; }
      if (dir > 0) { if (v > ext) ext = v; else if (ext - v > amp) { turns.push(t); dir = -1; ext = v; } }
      else { if (v < ext) ext = v; else if (v - ext > amp) { turns.push(t); dir = 1; ext = v; } }
      turns = turns.filter((x) => t - x <= win);
      if (turns.length >= need) { turns = []; return true; }
      return false;
    },
  };
}

export const ELEMENTS = ['fire', 'bolt', 'water'];
export const BALLS = {
  fire: { name: 'Bola Api', icon: '🔥', mana: 22 },
  bolt: { name: 'Bola Petir', icon: '🌩️', mana: 22 },
  water: { name: 'Bola Air', icon: '💧', mana: 18 },
};
/** Gerak melingkar telapak (searah mana pun): true sekali tiap ±300° putaran yang cukup besar. */
export function createCircle({ need = 5.2, minSpeed = 0.35, minR = 0.04 } = {}) {
  let p = null, a0 = null, acc = 0, len = 0, slow = 0; const clear = () => { a0 = null; acc = 0; len = 0; slow = 0; };
  return {
    reset() { p = null; clear(); },
    update(x, y, dt) {
      if (!p) { p = { x, y }; return false; } const dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy); if (d < minSpeed * dt || d < 0.004) { slow += dt; if (slow > 0.25) { clear(); p = { x, y }; } return false; }
      slow = 0; p = { x, y }; const a = Math.atan2(dy, dx); if (a0 !== null) { let q = a - a0; q = Math.atan2(Math.sin(q), Math.cos(q)); if (Math.abs(q) > 2 || (acc && Math.sign(q) !== Math.sign(acc) && Math.abs(q) > 0.6)) { acc = 0; len = 0; } else { acc += q; len += d; } } a0 = a;
      if (Math.abs(acc) >= need && len / Math.abs(acc) >= minR) { clear(); return true; } return false;
    },
  };
}
/**
 * Mesin Bola Elemen. Yang menentukan ARAH TELAPAK, bukan ayunan, jadi ancang-ancang tidak pernah menembak.
 *  idle --telapak ke atas ≥ enterHold--> held (bola melayang di depan pemain)
 *  held --telapak dimiringkan ke samping (atau tangan melingkar)--> ganti elemen
 *  held --telapak menghadap ke depan (kamera)--> fire
 * normal = arah telapak {x,y,z} (y bawah, z menjauhi kamera); null bila tangan tak terlihat. fist = kepalan. spin = gerak melingkar/goyang.
 * Dari telapak atas ke depan tangan melewati posisi miring; karena itu miring baru dihitung bila bertahan (tiltHold) atau kembali ke atas.
 */
export function createBall({ enterHold = 0.15, grace = 0.7, openGrace = 1.6, switchCool = 0.35, cool = 0.25, tiltHold = 0.2, fireHold = 0.07 } = {}) {
  let st = 'idle', el = 0, holdT = 0, lostT = 0, sw = 0, cd = 0, age = 0, n = null, base = null, tiltT = 0, armed = true, faceT = 0, prevEl = 0, sinceSw = 9, tilt = 0;
  const cur = () => ELEMENTS[el], adv = (ev) => { prevEl = el; el = (el + 1) % ELEMENTS.length; sw = switchCool; sinceSw = 0; ev.push({ type: 'switch', element: cur() }); };
  const idle = (c) => { st = 'idle'; holdT = 0; cd = c; n = null; base = null; tilt = 0; tiltT = 0; faceT = 0; armed = true; lostT = 0; };
  return {
    get state() { return st; }, get element() { return cur(); }, get index() { return el; },
    /** 0..1: seberapa miring tangan menuju ganti elemen (untuk pratinjau visual). */
    get tilt() { return tilt; },
    /** Ganti elemen tanpa gerakan tangan (sentuh/keyboard). */
    next() { prevEl = el; el = (el + 1) % ELEMENTS.length; return cur(); },
    reset() { idle(0); sw = 0; sinceSw = 9; },
    update({ palmUp = false, normal = null, fist = false, spin = false, fw = 0, mana = 100, dt = 0.016 }) {
      const ev = []; cd = Math.max(0, cd - dt); sw = Math.max(0, sw - dt); sinceSw += dt;
      if (st === 'idle') {
        holdT = palmUp ? holdT + dt : 0;
        if (holdT >= enterHold && cd <= 0 && mana >= BALLS[cur()].mana) { idle(0); st = 'held'; age = 0; sinceSw = 9; ev.push({ type: 'spawn', element: cur() }); }
        return ev;
      }
      age += dt;
      if (!normal || fist) { lostT += dt; tiltT = 0; faceT = 0; if (lostT > grace) { idle(0.3); ev.push({ type: 'cancel' }); } return ev; }
      if (!n) n = { ...normal }; else { const k = 1 - Math.exp(-dt / 0.045); for (const q of ['x', 'y', 'z']) n[q] += (normal[q] - n[q]) * k; }
      const m = Math.hypot(n.x, n.y, n.z) || 1, x = n.x / m, up = -n.y / m, face = -n.z / m;
      if (palmUp && up > 0.6) { lostT = 0; if (!base) base = { x, up, face }; else if (tilt < 0.3) { const k = 1 - Math.exp(-dt / 0.6); base.x += (x - base.x) * k; base.up += (up - base.up) * k; base.face += (face - base.face) * k; } } else { lostT += dt; if (lostT > openGrace) { idle(0.3); ev.push({ type: 'cancel' }); return ev; } }
      const b = base || { x: 0, up: 1, face: 0 }, bent = Math.acos(Math.max(-1, Math.min(1, (x * b.x + up * b.up + face * b.face) / (Math.hypot(b.x, b.up, b.face) || 1))));
      // --- tembak: telapak ke depan; atau sudah condong ke depan / telapak turun sambil didorong ke depan
      const aimed = bent > 0.6 && ((face > 0.7 && up < 0.6) || (fw >= MOVES.throwSpeed && ((face > 0.4 && up < 0.8) || up < -0.4)));
      faceT = aimed ? faceT + dt : 0;
      if (faceT >= fireHold && age > 0.25) {
        if (sinceSw < 0.35 && tiltT > 0) el = prevEl; // baru berganti karena tangan lewat posisi miring: tembakkan elemen yang tadi dilihat pemain
        ev.push(mana >= BALLS[cur()].mana ? { type: 'fire', element: cur() } : { type: 'cancel', reason: 'mana' }); idle(cool); return ev;
      }
      // --- ganti elemen: miring ke samping lalu tahan sebentar, atau miring lalu kembali
      const roll = Math.abs(Math.atan2(x, up) - Math.atan2(b.x, b.up)), side = Math.min(roll, 2 * Math.PI - roll) * (face > 0.6 || face < -0.75 ? 0 : 1);
      tilt = armed ? Math.max(0, Math.min(1, (side - 0.17) / 0.53)) : 0;
      if (armed && side > 0.7) { tiltT += dt; if (tiltT >= tiltHold && sw <= 0) { armed = false; adv(ev); } }
      else if (side < 0.35 && up > 0.5) { if (armed && tiltT >= 0.04 && sw <= 0) adv(ev); armed = true; tiltT = 0; }
      if (spin && sw <= 0 && !ev.length && armed && !faceT) adv(ev);
      return ev;
    },
  };
}
