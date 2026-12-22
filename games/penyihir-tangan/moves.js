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
/**
 * Mesin Bola Elemen. Masukan per frame: {palmUp (telapak terbuka menghadap atas), fist, shake, speed, mana, dt}.
 *  idle  --palmUp ≥ enterHold-->  held  (bola muncul, mulai dari elemen terakhir dipakai)
 *  held  --goyang--> ganti elemen | --kepal--> locked | tangan lepas > grace --> cancel
 *  locked --kepalan melesat ≥ throwSpeed--> throw (idle) | tangan terbuka/hilang > grace --> cancel
 * Mana dipakai saat melempar (bukan saat muncul), jadi membatalkan tidak rugi.
 */
export function createBall({ enterHold = 0.2, grace = 0.7, switchCool = 0.5, throwSpeed = MOVES.throwSpeed, cool = 0.5 } = {}) {
  let st = 'idle', el = 0, holdT = 0, lostT = 0, sw = 0, cd = 0, lockT = 0, still = 0, armed = false, wound = 0;
  const cur = () => ELEMENTS[el];
  return {
    get state() { return st; }, get element() { return cur(); }, get lockT() { return lockT; },
    get armed() { return armed; },
    /** Ganti elemen tanpa goyangan (sentuh/keyboard). */
    next() { el = (el + 1) % ELEMENTS.length; return cur(); },
    reset() { st = 'idle'; holdT = 0; lostT = 0; sw = 0; cd = 0; lockT = 0; still = 0; armed = false; wound = 0; },
    update({ palmUp = false, fist = false, shake = false, speed = 0, fw = Infinity, down = 0, mana = 100, dt = 0.016 }) {
      const ev = []; cd = Math.max(0, cd - dt); sw = Math.max(0, sw - dt);
      if (st === 'idle') {
        holdT = palmUp ? holdT + dt : 0;
        if (palmUp && holdT >= enterHold && cd <= 0 && mana >= BALLS[cur()].mana) { st = 'held'; lostT = 0; sw = switchCool * 0.6; ev.push({ type: 'spawn', element: cur() }); }
        return ev;
      }
      if (st === 'held') {
        if (palmUp) { lostT = 0; if (shake && sw <= 0) { el = (el + 1) % ELEMENTS.length; sw = switchCool; ev.push({ type: 'switch', element: cur() }); } }
        else if (fist) { st = 'locked'; lostT = 0; lockT = 0; still = 0; armed = false; wound = 0; ev.push({ type: 'lock', element: cur() }); }
        else { lostT += dt; if (lostT > grace) { st = 'idle'; holdT = 0; cd = 0.3; ev.push({ type: 'cancel' }); } }
        return ev;
      }
      lockT += dt; // locked
      if (fist) {
        lostT = 0;
        // menutup tangan sendiri menggeser ukuran tangan di kamera (terbaca seperti gerak maju): lempar baru sah setelah tangan sempat diam
        if (speed < 0.45) still += dt; else if (!armed) still = 0;
        if (still >= 0.18) armed = true;
        // Arah menentukan, bukan hanya kecepatan. Ancang-ancang (ke belakang / ke atas) dicatat, tidak pernah melempar.
        wound = armed && speed > 0.5 && (fw < -0.3 * speed || down < -0.6 * speed) ? 0.9 : Math.max(0, wound - dt);
        const forward = fw >= speed * MOVES.punchFwd;                                     // dorongan lurus ke layar
        const overhand = wound > 0 && fw > -0.1 * speed && Math.max(0, fw) + down >= speed * 0.75; // lempar dari atas: turun setelah ancang-ancang
        if (lockT > 0.3 && armed && speed >= throwSpeed && (forward || overhand)) {
          if (mana >= BALLS[cur()].mana) ev.push({ type: 'throw', element: cur(), speed }); else ev.push({ type: 'cancel', reason: 'mana' });
          st = 'idle'; holdT = 0; cd = cool;
        }
      } else { lostT += dt; if (lostT > grace) { st = 'idle'; holdT = 0; cd = 0.3; ev.push({ type: 'cancel' }); } }
      return ev;
    },
  };
}
