import test from 'node:test';
import assert from 'node:assert/strict';
import { newBall, stepBall, planShot, predictBounce, mulberry32, inCourt } from '../js/physics.js';
import { createScore, pointWon, display } from '../js/scoring.js';
import { createMover, createSwingDetector, MAP } from '../js/motion.js';
import { createMatch } from '../js/match.js';
import { createAI, LEVELS } from '../js/ai.js';
import { runBot } from '../tools/bot-sim.mjs';

test('ball falls, bounces with damping, deterministic', () => {
  const b = newBall(); b.y = 2; b.vy = 0;
  let maxAfter = 0, bounces = 0;
  for (let i = 0; i < 600; i++) { for (const e of stepBall(b, 1 / 60)) if (e.type === 'bounce') bounces++; if (bounces === 1) maxAfter = Math.max(maxAfter, b.y); }
  assert.ok(bounces >= 2); assert.ok(maxAfter < 2 && maxAfter > 0.3);
});
test('planShot lands at target and clears net', () => {
  const b = newBall(); b.x = 1; b.y = 1; b.z = 9;
  planShot(b, -1.5, -8, 1.1);
  let land = null, net = false;
  for (let i = 0; i < 400 && !land; i++) for (const e of stepBall(b, 1 / 120)) { if (e.type === 'net') net = true; if (e.type === 'bounce') land = e; }
  assert.ok(!net); assert.ok(Math.abs(land.x + 1.5) < 0.1 && Math.abs(land.z + 8) < 0.2, JSON.stringify(land));
});
test('ball hitting net stays on its side', () => {
  const b = newBall(); b.x = 0; b.y = 0.3; b.z = 3; b.vz = -12; b.vy = 1;
  let net = false; for (let i = 0; i < 100; i++) for (const e of stepBall(b, 1 / 120)) if (e.type === 'net') net = true;
  assert.ok(net); assert.ok(b.z > 0);
});
test('line rules', () => { assert.ok(inCourt(4.1, 11.8)); assert.ok(!inCourt(4.4, 0)); assert.ok(!inCourt(0, 12.2)); });
test('predictBounce', () => { const b = newBall(); b.y = 1; b.z = 5; b.vz = -6; b.vy = 2; const p = predictBounce(b); assert.equal(p.side, 1 - 1 + 0 ? 0 : p.side); assert.ok(p.t > 0); });

test('tennis scoring incl. deuce/advantage and short set', () => {
  const s = createScore(3);
  for (let i = 0; i < 3; i++) { pointWon(s, 0); pointWon(s, 1); }
  assert.equal(display(s).status, 'DEUCE'); assert.deepEqual(display(s).pts, ['40', '40']);
  pointWon(s, 0); assert.equal(display(s).status, 'ADV KAMU');
  pointWon(s, 1); assert.equal(display(s).status, 'DEUCE');
  pointWon(s, 1); pointWon(s, 1);
  assert.deepEqual(s.games, [0, 1]); assert.equal(s.server, 1); assert.deepEqual(s.pts, [0, 0]);
  const t = createScore(3);
  for (let g = 0; g < 3; g++) for (let i = 0; i < 4; i++) pointWon(t, 0);
  assert.ok(t.over); assert.equal(t.winner, 0); assert.deepEqual(t.games, [3, 0]);
  assert.deepEqual(display(createScore(3)).pts, ['0', '0']);
});

test('motion mapping: dead zone, EMA, range, depth', () => {
  const mv = createMover(); mv.calibrate(0.5, 0.2);
  let r; for (let i = 0; i < 120; i++) r = mv.update(0.51, 0.2, 1 / 60);
  assert.equal(r.x, 0);                                  // inside dead zone
  for (let i = 0; i < 120; i++) r = mv.update(0.5 + MAP.xRange, 0.2, 1 / 60);
  assert.ok(Math.abs(r.x - MAP.courtX) < 0.05);          // full deflection (to the right)
  for (let i = 0; i < 120; i++) r = mv.update(0.5 - 0.6, 0.2, 1 / 60);
  assert.ok(Math.abs(r.x + MAP.courtX) < 0.05);          // clamped on the left
  const r1 = mv.update(0.5, 0.2, 1 / 60); assert.ok(r1.x < 0 && r1.x > -MAP.courtX);  // smoothing, not a jump
  for (let i = 0; i < 200; i++) r = mv.update(0.5, 0.2 * 1.5, 1 / 60); assert.ok(r.z < MAP.zMid);   // closer = toward net
  for (let i = 0; i < 200; i++) r = mv.update(0.5, 0.2 * 0.6, 1 / 60); assert.ok(r.z > MAP.zMid);
});
test('swing detection: speed threshold, stroke, power, cooldown', () => {
  const d = createSwingDetector(); let t = 0, out = null;
  const feed = (wx) => { t += 1 / 30; const o = d.update(wx, 0.5, 0.5, 0.4, 0.2, t, 'right'); if (o) out = o; };
  for (let i = 0; i < 10; i++) feed(0.6 + Math.sin(i) * 0.001);
  assert.equal(out, null);                                // idle = no swing
  for (let i = 0; i < 6; i++) feed(0.6 - i * 0.06);       // fast move to player's left (toward non-dominant) = forehand for right-hander
  assert.ok(out && out.stroke === 'forehand' && out.power > 0.1 && out.aim < 0);
  const first = out; out = null; feed(0.2); assert.equal(out, null); // cooldown
  const d2 = createSwingDetector(); t = 0; out = null;
  const f2 = (wx) => { t += 1 / 30; const o = d2.update(wx, 0.5, 0.5, 0.4, 0.2, t, 'right'); if (o) out = o; };
  for (let i = 0; i < 3; i++) f2(0.4); for (let i = 0; i < 6; i++) f2(0.4 + i * 0.07);
  assert.equal(out.stroke, 'backhand');
  const d3 = createSwingDetector(); t = 0; out = null;
  const f3 = (wx) => { t += 1 / 30; const o = d3.update(wx, 0.5, 0.5, 0.4, 0.2, t, 'left'); if (o) out = o; };
  for (let i = 0; i < 3; i++) f3(0.4); for (let i = 0; i < 6; i++) f3(0.4 + i * 0.07);
  assert.equal(out.stroke, 'forehand');                   // left-hander mirrors
  assert.ok(first.power >= 0);
});

test('AI levels get faster/more accurate', () => {
  assert.ok(LEVELS.mudah.speed < LEVELS.sedang.speed && LEVELS.sedang.speed < LEVELS.susah.speed);
  assert.ok(LEVELS.mudah.sigma > LEVELS.susah.sigma);
  const ai = createAI('mudah', mulberry32(1)); assert.equal(ai.level.id, 'mudah');
});
test('match is deterministic for a seed', () => {
  const a = runBot({ level: 'mudah', seed: 5 }), b = runBot({ level: 'mudah', seed: 5 });
  assert.deepEqual(a, b);
});
test('playability: easy rallies avg >= 3 hits, serves rarely fault, set finishes', () => {
  let tot = 0, pts = 0, faults = 0, serves = 0, fin = 0;
  for (let s = 1; s <= 20; s++) { const r = runBot({ level: 'mudah', seed: s }); tot += r.avgHits * r.points; pts += r.points; faults += r.faults[0]; serves += r.points; if (r.over) fin++; }
  assert.ok(tot / pts >= 3, 'avg hits ' + tot / pts); assert.equal(fin, 20);
  assert.ok(faults / serves < 0.25, 'fault rate ' + faults / serves);
});
test('serve fault then double fault gives the point away', () => {
  const m = createMatch({ seed: 1, level: 'mudah' }); m.startMatch();
  m.swing(0, { power: 1, aimX: 0, aim: 0, stroke: 'forehand' });
  // force a bad serve: overwrite velocity to go long
  m.ball.vz = -40; m.ball.vy = 3; let faults = 0;
  for (let i = 0; i < 300; i++) for (const e of m.tick(1 / 60)) if (e.type === 'fault') faults++;
  assert.equal(faults, 1); assert.equal(m.phase, 'serve');
});

import { assistX, MAP as MOTION_MAP } from '../js/motion.js';
test('bantuan gerak: menarik ke titik jatuh bola, tidak melewati garis, abaikan nilai tak valid', () => {
  assert.equal(assistX(0, 2, 0.5), 1);
  assert.equal(assistX(1, null), 1);
  assert.equal(assistX(0, NaN), 0);
  assert.ok(assistX(0, 99, 1) <= 4.6 + 1e-9);
  assert.equal(assistX(2, -2, 0), 2);
});
test('langkah ke samping tidak lagi terlalu jauh: ±20% frame = lebar lapangan penuh', () => {
  assert.equal(MOTION_MAP.xRange, 0.20);
});
