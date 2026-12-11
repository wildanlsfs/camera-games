// Bot agent that plays the human side with the NEW aiming mechanic (3 zones + assist) and human-like limits.
// Usage: node tools/bot-sim.mjs [--old]   (--old = legacy swing-direction aim without assist, for before/after comparison)
import { createMatch } from '../js/match.js';
import { LEVELS } from '../js/ai.js';
import { predictBounce, mulberry32 } from '../js/physics.js';

export function runBot({ level = 'mudah', seed = 1, games = 3, skill = 0.5, maxSec = 3000, tune, zoneSkill = 0.6, errRate = 0.18 } = {}) {
  const m = createMatch({ level, seed, gamesToWin: games, tune });
  const r = mulberry32(seed * 7 + 3);
  m.startMatch();
  const dt = 1 / 60; let elapsed = 0, serveAt = 0, planned = null, swingLag = 0, skip = false, lastH = -2, mySw = 0, myIn = 0, myWin = 0, myPts = 0;
  const botSpeed = 4.8;
  const st = { outs: 0, swings: 0, early: 0 };
  while (m.phase !== 'over' && elapsed < maxSec) {
    const p = m.p[0];
    // choice of the coarse zone: with prob zoneSkill aim at the side away from the opponent, otherwise random
    const pickZone = () => (r() < zoneSkill ? (m.p[1].x > 0.3 ? -1 : m.p[1].x < -0.3 ? 1 : (r() < 0.5 ? -1 : 1)) : [-1, 0, 1][Math.floor(r() * 3)]);
    if (m.phase === 'serve' && m.score.server === 0) { serveAt += dt; if (serveAt > 0.8) { m.swing(0, { power: 0.3 + r() * 0.4, zone: pickZone(), stroke: 'forehand' }); serveAt = 0; } }
    if (m.phase === 'rally' && m.lastHitter === 1) {
      if (m.lastHitter !== lastH) { lastH = m.lastHitter; skip = r() < errRate; }
      const pb = predictBounce(m.ball);
      if (pb && pb.side === 0 && (!planned || planned.t0 + 0.2 < elapsed)) planned = { x: pb.x + (r() - 0.5) * 0.8 * (1.2 - skill), z: pb.z + 1.2, t0: elapsed };
      if (planned) m.setTarget(0, planned.x, planned.z);
      const dx = m.p[0].tx - p.x; if (Math.abs(dx) > botSpeed * dt) m.p[0].tx = p.x + Math.sign(dx) * botSpeed * dt;
      if (!skip && m.canHit(0) && m.ball.vy < 0.5 && m.ball.y < 1.8) { swingLag += dt; if (swingLag > 0.05 + (1 - skill) * 0.25) { swingLag = 0; mySw++; m.swing(0, { power: 0.3 + r() * 0.35, zone: pickZone(), stroke: r() < 0.5 ? 'forehand' : 'backhand' }); } }
    } else { planned = null; swingLag = 0; if (m.lastHitter !== lastH) lastH = m.lastHitter; }
    const evs = m.tick(dt); elapsed += dt;
    for (const e of evs) { if (e.type === 'hit' && e.side === 0 && !e.serve) { st.swings++; } if (e.type === 'out' && e.side === 0) st.outs++; if (e.type === 'point' && e.winner === 0) myPts++; if (e.type === 'point' && e.winner === 0 && (e.why === 'winner' || e.why === 'ace')) myWin++; }
    if (m.phase === 'point' && m.pointTimer > 0.5) m.nextPoint();
  }
  const rl = m.stats.rallies;
  globalThis.__why = globalThis.__why || {}; for (const k of (m.whyLog || [])) globalThis.__why[k] = (globalThis.__why[k] || 0) + 1;
  return { over: m.phase === "over", win: m.score.games[0] > m.score.games[1], score: m.score.games.slice(), points: m.score.totalPoints, avgHits: rl.length ? rl.reduce((a, b) => a + b, 0) / rl.length : 0, faults: m.stats.serveFaults, doubles: m.stats.doubleFaults, secs: elapsed, aces: m.stats.aces, userHits: st.swings, userOuts: st.outs, userWinners: myWin, userPoints: myPts };
}
export function summarize(level, n = 40, opts = {}) {
  let upts = 0, tot = 0, pts = 0, wins = 0, secs = 0, hits = 0, outs = 0, wn = 0, pw = 0, fin = 0, f = 0;
  for (let s = 1; s <= n; s++) { const r = runBot({ level, seed: s, ...opts }); tot += r.avgHits * r.points; pts += r.points; if (r.win) wins++; secs += r.secs; hits += r.userHits; outs += r.userOuts; wn += r.userWinners; upts += r.userPoints; if (r.over) fin++; f += r.faults[0]; pw += r.score[0]; }
  return { level, winPct: +(100 * wins / n).toFixed(0), hitsPerPoint: +(tot / pts).toFixed(2), userInPct: +(100 * (1 - outs / Math.max(1, hits))).toFixed(0), winnerPct: +(100 * wn / Math.max(1, upts)).toFixed(0), secsPerSet: +(secs / n).toFixed(0), serveFaults: f, finished: fin + '/' + n };
}
if (process.argv[1].endsWith('bot-sim.mjs')) for (const level of Object.keys(LEVELS)) console.log(JSON.stringify(summarize(level)));
