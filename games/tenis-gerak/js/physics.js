// physics.js - pure ball physics + shot planning (no DOM, no THREE). Units: meters, seconds.
import { COURT, PHYS_R } from './constants.js';

export const G = 9.6;                 // slightly under 9.81: floatier ball = friendlier for kids
export const REST = 0.74;             // vertical restitution on court
export const FRICTION = 0.86;         // horizontal speed kept after a bounce
export const NET_TOP = 0.95;          // effective net height used for collisions (0.914 + tape)
export const LINE_TOL = 0.06;         // ball touching the line counts as in

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** gaussian noise from a uniform rng (Box-Muller) */
export function gauss(rng) { return Math.sqrt(-2 * Math.log(rng() + 1e-9)) * Math.cos(2 * Math.PI * rng()); }
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;

export function newBall() { return { x: 0, y: 1, z: 0, vx: 0, vy: 0, vz: 0, spin: 0 }; }

export const inCourt = (x, z) => Math.abs(x) <= COURT.halfW + LINE_TOL && Math.abs(z) <= COURT.halfL + LINE_TOL;
/** side index of a z coordinate: 0 = player side (z>0), 1 = opponent side */
export const sideOf = (z) => (z > 0 ? 0 : 1);

/**
 * Advance the ball by dt (internally substepped). Returns events: {type:'bounce',x,z,side} | {type:'net'}.
 * A net hit kills most speed and the ball drops on the side it came from.
 */
export function stepBall(b, dt) {
  const ev = [];
  const n = Math.max(1, Math.ceil(dt / (1 / 120)));
  const h = dt / n;
  for (let i = 0; i < n; i++) {
    const pz = b.z, py = b.y;
    b.vy -= G * h;
    b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h;
    // net plane crossing
    if ((pz > 0 && b.z <= 0) || (pz < 0 && b.z >= 0)) {
      const f = pz / (pz - b.z);
      const yc = py + (b.y - py) * f;
      const xc = b.x - b.vx * h * (1 - f);
      if (Math.abs(xc) <= COURT.netPostX + 0.5 && yc < NET_TOP + (Math.abs(xc) > 4.5 ? 0.12 : 0) && yc > -1) {
        b.z = pz > 0 ? 0.06 : -0.06;
        b.vz = -b.vz * 0.12; b.vx *= 0.3; b.vy = Math.min(b.vy, 0.5);
        ev.push({ type: 'net', x: xc, y: yc });
      }
    }
    if (b.y <= PHYS_R && b.vy < 0) {
      b.y = PHYS_R;
      b.vy = -b.vy * REST; b.vx *= FRICTION; b.vz *= FRICTION;
      if (b.vy < 0.6) b.vy = 0;
      ev.push({ type: 'bounce', x: b.x, z: b.z, side: sideOf(b.z) });
    }
  }
  return ev;
}

/**
 * Plan a velocity so the ball (at b) lands at (tx, tz) after flight time T, clearing the net.
 * Mutates b velocity. If the net is not cleared the flight is lengthened (higher arc).
 */
export function planShot(b, tx, tz, T) {
  let t = Math.max(0.45, T);
  for (let k = 0; k < 8; k++) {
    const vx = (tx - b.x) / t, vz = (tz - b.z) / t;
    const vy = (PHYS_R - b.y + 0.5 * G * t * t) / t;
    // height at net plane
    let clear = true;
    if (vz !== 0 && ((b.z > 0 && tz < 0) || (b.z < 0 && tz > 0))) {
      const tn = -b.z / vz;
      const yn = b.y + vy * tn - 0.5 * G * tn * tn;
      clear = yn >= NET_TOP + 0.35;
    }
    if (clear || k === 7) { b.vx = vx; b.vy = vy; b.vz = vz; return t; }
    t *= 1.12;
  }
  return t;
}

/** Peek: simulate a copy and return the first bounce {x,z,t,side} within maxT, or null. */
export function predictBounce(ball, maxT = 3.5) {
  const c = { ...ball };
  let t = 0;
  while (t < maxT) {
    const ev = stepBall(c, 1 / 60); t += 1 / 60;
    for (const e of ev) { if (e.type === 'net') return null; if (e.type === 'bounce') return { x: e.x, z: e.z, t, side: e.side }; }
  }
  return null;
}
