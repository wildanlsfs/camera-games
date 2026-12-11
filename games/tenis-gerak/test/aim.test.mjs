import test from 'node:test';
import assert from 'node:assert/strict';
import { computeTarget, clampInside, zoneFromContact, zoneFromInput, ASSIST, SIDE_MARGIN } from '../js/aim.js';
import { armsFromLandmarks, fakeLandmarks, shoulderElevationDeg, ELBOW_MAX } from '../js/livearm.js';
import { createMatch } from '../js/match.js';
import { COURT } from '../js/constants.js';
import { runBot } from '../tools/bot-sim.mjs';
import { mulberry32 } from '../js/physics.js';

test('zones from explicit input: 3 coarse zones with a dead centre', () => {
  assert.equal(zoneFromInput(0.1), 0); assert.equal(zoneFromInput(-0.2), 0);
  assert.equal(zoneFromInput(0.8), 1); assert.equal(zoneFromInput(-0.8), -1);
});
test('zone from contact position: early = crossing, late = straight, centred = middle', () => {
  const p = { x: 0, z: 10 };
  assert.equal(zoneFromContact({ x: 0.1, z: 10 }, p, 0), 0);
  assert.equal(zoneFromContact({ x: 1.0, z: 8.9 }, p, 0), -1);   // right side, early (ball ahead of body) -> cross to the left
  assert.equal(zoneFromContact({ x: 1.0, z: 10.2 }, p, 0), 1);   // right side, late -> straight (right)
  assert.equal(zoneFromContact({ x: -1.0, z: 8.9 }, p, 0), 1);
});
test('contact zone is more stable than swing direction under wrist jitter', () => {
  const r = mulberry32(5); let flipsDir = 0, flipsCtx = 0, n = 300;
  for (let i = 0; i < n; i++) {
    const ball = { x: 1.0 + (r() - 0.5) * 0.1, z: 10.2 + (r() - 0.5) * 0.1 };
    if (zoneFromContact(ball, { x: 0, z: 10 }, 0) !== 1) flipsCtx++;
    const swingVx = -0.5 + (r() - 0.5) * 2.0;            // forehand wrist direction + jitter
    if (zoneFromInput(swingVx) !== -1) flipsDir++;
  }
  assert.ok(flipsCtx < flipsDir / 4, `contact flips ${flipsCtx} vs direction flips ${flipsDir}`);
});
test('assist: blends the user zone with the side away from the opponent; weights Mudah > Sedang > Susah', () => {
  assert.ok(ASSIST.mudah === 0.75 && ASSIST.sedang === 0.5 && ASSIST.susah === 0.25);
  const base = { zone: -1, oppX: -2.5, power: 0.5, side: 0 };        // user picks left, opponent stands left
  const m = computeTarget({ ...base, assist: ASSIST.mudah }), s = computeTarget({ ...base, assist: ASSIST.sedang }), h = computeTarget({ ...base, assist: ASSIST.susah });
  assert.ok(m.tx > s.tx && s.tx > h.tx);                              // more assist = further to the right (away from the opponent)
  assert.ok(m.tx > 0 && h.tx < 0);
  assert.ok(m.tz < 0);                                                // flight toward the opponent's half (z<0 for the player)
});
test('targets are clamped inside the lines with a margin', () => {
  for (const zone of [-1, 0, 1]) for (const oppX of [-4, 0, 4]) for (const power of [0, 0.5, 1]) {
    const t = computeTarget({ zone, oppX, assist: 0.5, power, side: 0 });
    assert.ok(Math.abs(t.tx) <= COURT.halfW - SIDE_MARGIN + 1e-9); assert.ok(Math.abs(t.tz) <= COURT.halfL - 1.2);
  }
  const c = clampInside(9, -30, 0, false); assert.ok(Math.abs(c.tx) < COURT.halfW && Math.abs(c.tz) < COURT.halfL);
  assert.equal(clampInside(9, -30, 0, true).tx, 9);
});
test('user shots almost always land in (easy/medium) and previewAim matches the zone side', () => {
  let ins = 0, n = 0;
  for (const level of ['mudah', 'sedang']) for (let s = 1; s <= 8; s++) { const r = runBot({ level, seed: s }); ins += r.userHits - r.userOuts; n += r.userHits; }
  assert.ok(ins / n > 0.97, 'in-rate ' + ins / n);
  const m = createMatch({ level: 'mudah', seed: 1 }); m.startMatch(); m.p[1].x = -3;
  assert.ok(m.previewAim(0, -1).x > 0);                               // opponent at left -> the ball is sent to the right even when the user picks left
});
test('late ball inside the grace window is still hit, with reduced power', () => {
  const m = createMatch({ level: 'mudah', seed: 2 }); m.startMatch(); m.swing(0, { power: 0.5 });
  for (let i = 0; i < 400 && !(m.phase === 'rally' && m.lastHitter === 1); i++) m.tick(1 / 60);
  Object.assign(m.ball, { x: m.p[0].x + 2.9, y: 1, z: m.p[0].z, vx: 0, vy: 0, vz: 0 }); m.lastHitter = 1; m.phase = 'rally';
  let late = false; m.swing(0, { power: 1, zone: 0 }); for (const e of m.drain()) if (e.type === 'hit') late = e.late;
  assert.equal(late, true);
});

test('livearm: raised arm gives a high shoulder lift; arm out to the side is horizontal; hanging arm is ~0', () => {
  const hang = armsFromLandmarks(fakeLandmarks({})).right;
  assert.ok(shoulderElevationDeg(hang.upper) < 15);
  const up = armsFromLandmarks(fakeLandmarks({ rElbow: [0.6, 0.26], rWrist: [0.6, 0.12] })).right;
  assert.ok(shoulderElevationDeg(up.upper) > 150, 'raised ' + shoulderElevationDeg(up.upper));
  const side = armsFromLandmarks(fakeLandmarks({ rElbow: [0.7, 0.4], rWrist: [0.82, 0.4] })).right;
  assert.ok(Math.abs(shoulderElevationDeg(side.upper) - 90) < 8); assert.ok(side.upper[0] > 0.9);
  assert.equal(armsFromLandmarks(fakeLandmarks({ vis: 0.2 })).right, null);       // low visibility -> clips take over
});
test('livearm: elbow bend is clamped', () => {
  const a = armsFromLandmarks(fakeLandmarks({ rElbow: [0.6, 0.3], rWrist: [0.6, 0.2] })).right;   // forearm folded straight back up the upper arm
  assert.ok(a.elbowDeg <= ELBOW_MAX + 1e-6);
});
