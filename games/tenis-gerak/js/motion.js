// motion.js - pure body->game mapping and swing detection. All pose input is MIRRORED (selfie view):
// x grows to the PLAYER'S right, y grows downward, values 0..1 of the video frame.
import { clamp } from './physics.js';

/**
 * Movement decision: lateral = shoulder/hip center X (stable, independent of limbs).
 * Depth = shoulder-width scale ratio vs calibration (wider = closer to camera = step toward net).
 * (Leaning was rejected: shoulder-hip lean angle jitters +-3 deg with MediaPipe and conflicts with swinging.)
 */
export const MAP = {
  xRange: 0.20,        // +-20% of frame width from the calibrated centre = full court width (was 26%: too much stepping in a living room)
  xDead: 0.025,        // dead zone (fraction of frame)
  courtX: 4.6,         // metres at full deflection (slightly past the singles line)
  scaleDead: 0.10,     // +-10% shoulder-width change ignored
  scaleRange: 0.40,    // +-40% = full depth range
  zNear: 7.2, zFar: 11.6, zMid: 10.2,
  tau: 0.09,           // EMA time constant (s)
};

/** Gentle move assist: while the ball is coming, pull the avatar toward where it will land (k 0..1). Body position still decides the rest. */
export const MOVE_ASSIST = 0.5;
export function assistX(bodyX, landX, k = MOVE_ASSIST, limit = 4.6) {
  if (landX == null || !Number.isFinite(landX)) return bodyX;
  return bodyX + (clamp(landX, -limit, limit) - bodyX) * clamp(k, 0, 1);
}

export function createMover(cfg = {}) {
  const c = { ...MAP, ...cfg };
  const st = { cx: 0.5, sw0: 0.2, x: 0, z: c.zMid, init: false };
  return {
    calibrate(cx, sw) { st.cx = cx; st.sw0 = Math.max(0.05, sw); st.x = 0; st.z = c.zMid; st.init = true; },
    /** body centre x (0..1, mirrored), shoulder width (0..1), dt seconds -> {x,z} in court metres (player side, z>0) */
    update(cx, sw, dt) {
      let dx = (cx - st.cx);
      dx = Math.abs(dx) < c.xDead ? 0 : dx - Math.sign(dx) * c.xDead;
      const tx = clamp(dx / (c.xRange - c.xDead), -1, 1) * c.courtX;
      let ds = sw / st.sw0 - 1;
      ds = Math.abs(ds) < c.scaleDead ? 0 : ds - Math.sign(ds) * c.scaleDead;
      const tn = clamp(ds / (c.scaleRange - c.scaleDead), -1, 1);       // +1 = closer to camera
      const tz = tn >= 0 ? c.zMid + (c.zNear - c.zMid) * tn : c.zMid + (c.zFar - c.zMid) * -tn;
      const a = 1 - Math.exp(-dt / c.tau);
      st.x += (tx - st.x) * a; st.z += (tz - st.z) * a;
      return { x: st.x, z: st.z };
    },
    get state() { return st; },
  };
}

export const SWING = {
  speedMin: 3.6,       // wrist speed in shoulder-widths per second to count as a swing
  speedMax: 11,        // speed that gives full power
  cooldown: 0.45,      // s between swings
  smooth: 0.5,         // velocity smoothing 0..1 (higher = more responsive)
};

/**
 * Swing detector. Feed wrist/shoulder per frame (mirrored). hand = 'right'|'left' (dominant).
 * Returns null or {power 0..1, aim -1..1 (direction of the swing), stroke 'forehand'|'backhand', speed, raised}.
 * Forehand = swing toward the non-dominant side (right-hander swings right->left); backhand = the opposite.
 */
export function createSwingDetector(cfg = {}) {
  const c = { ...SWING, ...cfg };
  let px = null, py = null, pt = 0, vx = 0, vy = 0, cool = 0, raisedT = -9;
  return {
    reset() { px = null; },
    update(wx, wy, sx, sy, sw, t, hand = 'right') {
      sw = Math.max(0.05, sw);
      const rx = (wx - sx) / sw, ry = (wy - sy) / sw;
      if (ry < -0.6) raisedT = t;
      if (px === null) { px = rx; py = ry; pt = t; return null; }
      const dt = Math.max(1e-3, t - pt);
      const ivx = (rx - px) / dt, ivy = (ry - py) / dt;
      px = rx; py = ry; pt = t;
      vx += (ivx - vx) * c.smooth; vy += (ivy - vy) * c.smooth;
      cool -= dt;
      const speed = Math.hypot(vx, vy);
      if (speed < c.speedMin || cool > 0) return null;
      cool = c.cooldown;
      const dom = hand === 'right' ? 1 : -1;
      const lateral = vx / (speed + 1e-6);
      // toward the non-dominant side (vx*dom < 0) = forehand
      const stroke = vx * dom <= 0 ? 'forehand' : 'backhand';
      return { power: clamp((speed - c.speedMin) / (c.speedMax - c.speedMin), 0, 1), aim: clamp(lateral * 1.3, -1, 1), stroke, speed, raised: t - raisedT < 1.2 };
    },
  };
}

/** Pose helpers: landmarks (unmirrored MediaPipe 33) -> mirrored player measures. */
export function bodyFromLandmarks(lm, hand = 'right') {
  const ls = lm[11], rs = lm[12], lh = lm[23], rh = lm[24];
  // mirror: x' = 1 - x; person's right (landmark 12/16) then appears on the right (x' large)
  const sxm = (1 - ls.x + 1 - rs.x) / 2, sy = (ls.y + rs.y) / 2;
  const sw = Math.hypot(ls.x - rs.x, ls.y - rs.y);
  const hipVis = lh && rh && (lh.visibility ?? 1) > 0.4 && (rh.visibility ?? 1) > 0.4;
  const cx = hipVis ? (sxm + (1 - lh.x + 1 - rh.x) / 2) / 2 : sxm;
  const w = hand === 'right' ? lm[16] : lm[15];
  return { cx, sx: sxm, sy, sw, wx: 1 - w.x, wy: w.y, wVis: w.visibility ?? 1, rightWristUp: false };
}
