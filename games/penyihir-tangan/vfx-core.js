// vfx-core.js - inti efek (murni, tanpa THREE, bisa dites): ring buffer trail, pita menghadap kamera, pool partikel, jadwal charge.
// Pola dari referensi: ring buffer kapasitas tetap + cap waktu (panjang trail tetap ~life detik berapa pun fps), geometri dialokasikan sekali,
// sisi pita = cross(arah, ke-kamera) (tidak pernah menipis edge-on), lebar (1-u)^0.8 & alpha (1-u)^1.6, pool partikel swap-remove tanpa alokasi per frame.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** u: 0 (kepala) .. 1 (ekor). Lebar menyusut pelan, alpha memudar lebih cepat → ekor menipis tanpa tepi keras. */
export const trailCurve = (u) => { const k = Math.max(0, 1 - u); return { w: Math.pow(k, 0.8), a: Math.pow(k, 1.6) }; };

export function createRing(cap = 64) {
  const x = new Float32Array(cap), y = new Float32Array(cap), z = new Float32Array(cap), t = new Float64Array(cap);
  let head = -1, n = 0;
  const idx = (k) => (head - k + cap) % cap;
  return {
    cap, get n() { return n; },
    push(px, py, pz, time) { head = (head + 1) % cap; x[head] = px; y[head] = py; z[head] = pz; t[head] = time; n = Math.min(n + 1, cap); },
    prune(now, maxAge) { while (n > 0 && now - t[idx(n - 1)] > maxAge) n--; },
    clear() { n = 0; head = -1; },
    get(k, o) { const i = idx(k); o.x = x[i]; o.y = y[i]; o.z = z[i]; o.t = t[i]; return o; },
  };
}

const P = {}, Q = {}, R = {};
/** Isi buffer pita: 2 vertex per sampel (kiri/kanan). Mengembalikan jumlah sampel. cam = {x,y,z}. */
export function fillRibbon(ring, now, life, cam, halfW, pos, alpha, side) {
  const n = ring.n; let lsx = 1, lsy = 0, lsz = 0;
  for (let k = 0; k < n; k++) {
    ring.get(k, P); ring.get(Math.max(0, k - 1), Q); ring.get(Math.min(n - 1, k + 1), R);
    const dx = Q.x - R.x, dy = Q.y - R.y, dz = Q.z - R.z, cx = cam.x - P.x, cy = cam.y - P.y, cz = cam.z - P.z;
    let sx = dy * cz - dz * cy, sy = dz * cx - dx * cz, sz = dx * cy - dy * cx;
    const len = Math.hypot(sx, sy, sz);
    if (len < 1e-6) { sx = lsx; sy = lsy; sz = lsz; } else { sx /= len; sy /= len; sz /= len; lsx = sx; lsy = sy; lsz = sz; } // objek diam → pakai sisi terakhir (hindari NaN)
    const cv = trailCurve(clamp((now - P.t) / life, 0, 1)), w = halfW * cv.w, i = k * 2;
    pos[i * 3] = P.x + sx * w; pos[i * 3 + 1] = P.y + sy * w; pos[i * 3 + 2] = P.z + sz * w;
    pos[(i + 1) * 3] = P.x - sx * w; pos[(i + 1) * 3 + 1] = P.y - sy * w; pos[(i + 1) * 3 + 2] = P.z - sz * w;
    alpha[i] = alpha[i + 1] = cv.a; side[i] = 1; side[i + 1] = -1;
  }
  return n;
}

/** Penampilan partikel menurut umur t=0..1: muncul cepat, memudar di akhir. */
export function particleLook(t, s0, s1) { return { size: s0 + (s1 - s0) * t, alpha: Math.min(1, t / 0.08) * Math.pow(Math.max(0, 1 - t), 1.2) }; }

const FIELDS = ['px', 'py', 'pz', 'vx', 'vy', 'vz', 'age', 'life', 's0', 's1', 'drag', 'grav'];
export function createPool(max) {
  const A = {}; for (const f of FIELDS) A[f] = new Float32Array(max);
  const c0 = new Float32Array(max * 3), c1 = new Float32Array(max * 3); let alive = 0;
  function kill(i) {
    const l = --alive; if (i === l) return;
    for (const f of FIELDS) A[f][i] = A[f][l];
    for (let k = 0; k < 3; k++) { c0[i * 3 + k] = c0[l * 3 + k]; c1[i * 3 + k] = c1[l * 3 + k]; }
  }
  return {
    max, get alive() { return alive; },
    clear() { alive = 0; },
    spawn(o) {
      if (alive >= max) return -1; const i = alive++;
      A.px[i] = o.x; A.py[i] = o.y; A.pz[i] = o.z; A.vx[i] = o.vx || 0; A.vy[i] = o.vy || 0; A.vz[i] = o.vz || 0;
      A.age[i] = 0; A.life[i] = Math.max(0.01, o.life); A.s0[i] = o.s0 ?? 0.1; A.s1[i] = o.s1 ?? 0; A.drag[i] = o.drag || 0; A.grav[i] = o.grav || 0;
      const a = o.c0 || [1, 1, 1], b = o.c1 || a; for (let k = 0; k < 3; k++) { c0[i * 3 + k] = a[k]; c1[i * 3 + k] = b[k]; }
      return i;
    },
    update(dt) {
      for (let i = 0; i < alive;) {
        A.age[i] += dt; if (A.age[i] >= A.life[i]) { kill(i); continue; } // kill menukar dengan yang terakhir → jangan naikkan i
        const k = Math.exp(-A.drag[i] * dt); A.vx[i] *= k; A.vy[i] = A.vy[i] * k - A.grav[i] * dt; A.vz[i] *= k;
        A.px[i] += A.vx[i] * dt; A.py[i] += A.vy[i] * dt; A.pz[i] += A.vz[i] * dt; i++;
      }
    },
    fill(pos, col, size, alp) {
      for (let i = 0; i < alive; i++) {
        const t = A.age[i] / A.life[i], lk = particleLook(t, A.s0[i], A.s1[i]);
        pos[i * 3] = A.px[i]; pos[i * 3 + 1] = A.py[i]; pos[i * 3 + 2] = A.pz[i];
        for (let k = 0; k < 3; k++) col[i * 3 + k] = c0[i * 3 + k] + (c1[i * 3 + k] - c0[i * 3 + k]) * t;
        size[i] = lk.size; alp[i] = lk.alpha;
      }
      return alive;
    },
  };
}

/** Jumlah partikel yang harus lahir frame ini untuk laju tetap (sisa pecahan dibawa ke frame berikut). */
export function spawnCount(rate, dt, carry = 0) { const v = rate * dt + carry, n = Math.floor(v); return { n, carry: v - n }; }

/**
 * Tahap menyiapkan sihir. level 0..1 naik mulus sampai batas siap (≈2.2× minCharge); ready = charge sudah cukup untuk dilepas.
 * Laju partikel tersedot masuk naik dengan level.
 */
export function chargeState(charge, minCharge) {
  const level = clamp(charge / (minCharge * 2.2), 0, 1);
  return { level, ready: charge >= minCharge, rate: 22 + 95 * level };
}
/** Titik nol-lompat: hanya true pada frame ketika charge melewati batas siap. */
export const crossedReady = (prev, now, minCharge) => prev < minCharge && now >= minCharge;
