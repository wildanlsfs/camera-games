// livearm.js - pure mapping from (mirrored) pose landmarks to arm segment directions in the CHARACTER frame.
// Character frame: +x = character's right, +y = up, -z = forward (the character faces the net, the camera is behind it).
// Selfie view is mirrored, so the user's right hand appears on the right of the screen = character's right.
// MediaPipe z: smaller = closer to the webcam = in FRONT of the user = character forward (-z), so cz = lmZ * aspect.
export const VIS_MIN = 0.5;

const sub = (a, b, aspect) => [-(b.x - a.x) * aspect, -(b.y - a.y), (b.z ?? 0) * aspect - (a.z ?? 0) * aspect];
const len = (v) => Math.hypot(v[0], v[1], v[2]);
const norm = (v) => { const l = len(v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Max elbow bend (angle between the upper-arm direction and the forearm direction), degrees. */
export const ELBOW_MAX = 150;
/** Depth is noisy: damp it so an arm held in the image plane does not wobble forward/backward. */
export const Z_DAMP = 0.6;

/**
 * lm: array of 33 landmarks (raw MediaPipe, unmirrored). Returns {right, left}: each {upper:[x,y,z], fore:[x,y,z], vis:0..1, elbowDeg}
 * or null when the arm is not visible enough. Directions are unit vectors in the character frame, pointing from the joint
 * to the next joint (shoulder->elbow, elbow->wrist).
 */
export function armsFromLandmarks(lm, aspect = 16 / 9) {
  if (!lm || lm.length < 17) return { right: null, left: null };
  const mk = (s, e, w) => {
    const S = lm[s], E = lm[e], W = lm[w];
    if (!S || !E || !W) return null;
    const vis = Math.min(S.visibility ?? 1, E.visibility ?? 1, W.visibility ?? 1);
    if (vis < VIS_MIN) return null;
    let u = sub(S, E, aspect), f = sub(E, W, aspect);
    u[2] *= Z_DAMP; f[2] *= Z_DAMP;
    u = norm(u); f = norm(f);
    // clamp the elbow bend: rotate f toward u if the angle between them exceeds ELBOW_MAX
    const ang = Math.acos(Math.max(-1, Math.min(1, dot(u, f)))) * 180 / Math.PI;
    if (ang > ELBOW_MAX) {
      const t = ELBOW_MAX / ang;
      f = norm([u[0] + (f[0] - u[0]) * t, u[1] + (f[1] - u[1]) * t, u[2] + (f[2] - u[2]) * t]);
    }
    return { upper: u, fore: f, vis, elbowDeg: Math.min(ang, ELBOW_MAX) };
  };
  // landmarks 12/14/16 = the person's right arm -> on the mirrored image it is the character's right arm
  return { right: mk(12, 14, 16), left: mk(11, 13, 15) };
}

/** Shoulder elevation in degrees above straight-down (0 = arm hangs, 90 = horizontal, 180 = straight up). */
export const shoulderElevationDeg = (upper) => Math.acos(Math.max(-1, Math.min(1, -upper[1]))) * 180 / Math.PI;

/** Build landmark array for tests/injection: wrist/elbow positions given in mirrored image fractions. */
export function fakeLandmarks({ rs = [0.58, 0.4], ls = [0.42, 0.4], rElbow, rWrist, lElbow, lWrist, vis = 1 }) {
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: vis }));
  const raw = (p) => ({ x: 1 - p[0], y: p[1], z: 0, visibility: vis });
  lm[12] = raw(rs); lm[11] = raw(ls);
  lm[14] = raw(rElbow || [rs[0], rs[1] + 0.12]); lm[16] = raw(rWrist || [rs[0], rs[1] + 0.24]);
  lm[13] = raw(lElbow || [ls[0], ls[1] + 0.12]); lm[15] = raw(lWrist || [ls[0], ls[1] + 0.24]);
  lm[23] = raw([ls[0], ls[1] + 0.3]); lm[24] = raw([rs[0], rs[1] + 0.3]);
  return lm;
}
