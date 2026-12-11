// aim.js - assisted aiming (pure). The user only makes a COARSE choice (3 zones: left/centre/right of the court);
// the final target blends that choice with "the far side from the opponent" (aim assist), then is clamped inside the lines.
//
// Why the zone comes from the CONTACT POSITION (ball relative to the body) and not from swing direction:
//  - swing direction of the wrist is the same for every forehand (always toward the non-dominant side), so it carries
//    no aiming information, and its noise (MediaPipe jitter) flips zones (see test 'contact zone is more stable than swing direction').
//  - contact position is deterministic (the sim knows ball and player), identical for the ring preview and the real shot.
// Keyboard / touch can still force a zone explicitly (arrow held / flick direction).
import { COURT } from './constants.js';
import { clamp, lerp } from './physics.js';

export const ASSIST = { mudah: 0.75, sedang: 0.5, susah: 0.25 };
export const ZONE_X = 2.8;          // metres of the left/right zone centre from the court centre line
export const AWAY_X = 3.0;          // target on the far side from the opponent
export const SIDE_MARGIN = 0.7;     // targets stay this far inside the singles sideline
export const BACK_MARGIN = 1.3;     // ... and inside the baseline
export const ZONE_DEAD = 0.35;      // |aim| below this = centre zone

/** explicit input (-1..1, arrow/flick) -> zone -1/0/1 */
export const zoneFromInput = (a) => (Math.abs(a) < ZONE_DEAD ? 0 : a < 0 ? -1 : 1);

/**
 * Zone from where the ball meets the body. Ball on the right of the player -> right, on the left -> left, centred -> middle.
 * Early contact (ball well in front of the body) crosses the court (opposite sign), late/level contact goes straight.
 */
export function zoneFromContact(ball, p, side) {
  const rel = ball.x - p.x;
  if (Math.abs(rel) < 0.4) return 0;
  const ahead = side === 0 ? p.z - ball.z : ball.z - p.z;          // >0: ball in front of the body = early
  const s = rel < 0 ? -1 : 1;
  return ahead > 0.6 ? -s : s;
}

/**
 * Target on the opponent half. zone -1/0/1, oppX = opponent x, assist 0..1, power 0..1.
 * Returns {tx, tz} in court metres (tz sign follows the flight direction of `side`).
 */
export function computeTarget({ zone, oppX, assist, power, side, selfX = 0, tieSign = 1 }) {
  const dir = side === 0 ? -1 : 1;
  const user = zone * ZONE_X;
  const farFromOpp = Math.abs(oppX) < 0.5 ? (zone !== 0 ? zone : (selfX === 0 ? tieSign : -Math.sign(selfX))) : -Math.sign(oppX);
  const away = farFromOpp * AWAY_X;
  let tx = (1 - assist) * user + assist * away;
  tx = clamp(tx, -(COURT.halfW - SIDE_MARGIN), COURT.halfW - SIDE_MARGIN);
  const depth = Math.min(COURT.halfL - BACK_MARGIN, lerp(7.0, 10.4, clamp(power, 0, 1)));
  return { tx, tz: dir * depth };
}

/** keep a (noisy) target inside the lines; only 'susah' with a very hard swing may miss. */
export function clampInside(tx, tz, side, allowOut) {
  if (allowOut) return { tx, tz };
  const dir = side === 0 ? -1 : 1;
  return {
    tx: clamp(tx, -(COURT.halfW - 0.5), COURT.halfW - 0.5),
    tz: dir * clamp(Math.abs(tz), 5.0, COURT.halfL - 0.8),
  };
}
