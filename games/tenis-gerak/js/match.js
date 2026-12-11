// match.js - pure match simulation: rally state machine, rules, hits, serve, scoring. No DOM/THREE.
// Side 0 = human (z>0, near camera), side 1 = AI/second player (z<0).
import { COURT } from './constants.js';
import { newBall, stepBall, planShot, mulberry32, gauss, clamp, lerp, inCourt, sideOf, LINE_TOL } from './physics.js';
import { createScore, pointWon } from './scoring.js';
import { createAI, LEVELS } from './ai.js';
import { ASSIST, computeTarget, clampInside, zoneFromContact, zoneFromInput } from './aim.js';

export const TUNE = {
  reachH: 2.6,         // horizontal hit reach (m) for human; kid friendly
  reachY: 2.7,         // max racket height
  humanSpeed: 7.5,     // max m/s the human avatar slides (body motion is already smoothed)
  hitGrace: 1.3,       // ball up to 30% beyond reach still gets hit, with reduced power (late/early timing forgiven)
  hitCooldown: 0.35,   // s between hits of the same player
  errBase: 0.12, errPower: 0.35, errReach: 0.25,
  serveSigma: 0.35,
  serveBoxZ: 6.40,
};

export function createMatch(opts = {}) {
  const seed = opts.seed ?? 1;
  const rng = mulberry32(seed);
  const tune = { ...TUNE, ...(opts.tune || {}) };
  const level = LEVELS[opts.level || 'mudah'];
  const ai = opts.twoPlayer ? null : createAI(level, rng);
  const m = {
    rng, tune, level, twoPlayer: !!opts.twoPlayer,
    score: createScore(opts.gamesToWin ?? 3, opts.firstServer ?? 0),
    ball: newBall(), t: 0, phase: 'serve', // 'serve' | 'rally' | 'point' | 'over'
    p: [{ x: 0, z: 10.2, tx: 0, tz: 10.2, cd: 0, hand: 'right' }, { x: 0, z: -10.2, tx: 0, tz: -10.2, cd: 0, hand: 'right' }],
    lastHitter: -1, bounces: 0, firstBounceOK: false, fault: 0, serving: true,
    events: [], stats: { hits: [0, 0], aces: [0, 0], rallies: [], pointHits: 0, serveFaults: [0, 0], doubleFaults: [0, 0] },
    pointTimer: 0, lastPoint: null, serveWait: 0, serveReady: false,
  };

  const emit = (type, data = {}) => m.events.push({ type, t: m.t, ...data });

  function resetForServe() {
    m.phase = 'serve'; m.lastHitter = -1; m.bounces = 0; m.serving = true; m.serveWait = 0;
    const s = m.score.server;
    m.p[0].tx = 0; m.p[1].tx = 0;
    m.p[0].tz = 11.2; m.p[1].tz = -11.2;
    m.p[s].tz = s === 0 ? 11.6 : -11.6;
    m.ball.vx = m.ball.vy = m.ball.vz = 0;
    placeBallOnServer();
    ai && ai.resetPoint();
    emit('serve-ready', { server: s });
  }
  function placeBallOnServer() {
    const p = m.p[m.score.server];
    m.ball.x = p.x + (p.hand === 'left' ? -0.3 : 0.3); m.ball.y = 1.1; m.ball.z = p.z + (m.score.server === 0 ? -0.3 : 0.3);
  }

  function endPoint(winner, why) {
    if (m.phase === 'point' || m.phase === 'over') return;
    const hits = m.stats.pointHits;
    m.stats.rallies.push(hits);
    if (why === 'ace') m.stats.aces[winner]++;
    pointWon(m.score, winner);
    m.lastPoint = { winner, why, hits }; (m.whyLog = m.whyLog || []).push((winner === 0 ? 'bot+' : 'ai+') + why);
    m.phase = m.score.over ? 'over' : 'point';
    m.pointTimer = 0;
    emit('point', { winner, why, hits, gameWon: m.score.gameJustWon, over: m.score.over });
  }

  /** The player `side` swings. Returns true if the ball was hit. swing = {power 0..1, aimX (court metres offset) | aim -1..1, stroke} */
  function human(side) { return side === 0 || m.twoPlayer; }
  function swing(side, sw) {
    const p = m.p[side];
    if (p.cd > 0) return false;
    p.cd = tune.hitCooldown;
    p.swingAt = m.t; p.swingStroke = sw.stroke || 'forehand';
    emit('swing', { side, stroke: p.swingStroke, power: sw.power });
    const b = m.ball;
    if (m.phase === 'serve' && side === m.score.server) { doServe(side, sw); return true; }
    if (m.phase !== 'rally' || m.lastHitter === side || m.serveHit) return false;   // a serve must bounce before it is returned
    // ball must be on this side (or about to be) and in reach
    const reach = side === 0 ? tune.reachH : level.reach;
    const dx = b.x - p.x, dz = b.z - p.z;
    const horiz = Math.hypot(dx, dz);
    const grace = side === 0 || m.twoPlayer ? tune.hitGrace : 1;
    if (sw.ai && !human(side)) {                         // AI is not perfect on stretched (corner) balls
      const fr = Math.min(1.2, horiz / reach), pMiss = (level.miss ?? 0) + (level.stretch ?? 0) * fr * fr;
      if (rng() < pMiss) { emit('whiff', { side }); return false; }
    }
    if (horiz > reach * grace || b.y > tune.reachY || (side === 0 ? b.z < -0.5 : b.z > 0.5)) { emit('whiff', { side }); return false; }
    if (horiz > reach) sw = { ...sw, power: sw.power * 0.6, late: true };
    doHit(side, sw, Math.min(1, horiz / reach), dx);
    return true;
  }

  function zoneOf(side, sw, p) {
    if (sw.zone !== undefined) return sw.zone;
    if (sw.aim !== undefined && sw.aim !== null && sw.aim !== 0) return zoneFromInput(sw.aim);
    return zoneFromContact(m.ball, p, side);
  }
  /** target for a swing (no randomness; also used for the aim ring preview) */
  function targetFor(side, sw, p) {
    const pw = clamp(sw.power, 0, 1);
    if (!human(side) || sw.ai) {                              // AI: own aim
      const dir = side === 0 ? -1 : 1;
      const tx = sw.aimX !== undefined ? sw.aimX : 0;
      return { tx: p.x * 0.35 + tx, tz: dir * lerp(6.8, 10.8, pw), T: lerp(1.35, 0.78, pw) };
    }
    const assist = tune.assist ?? ASSIST[level.id] ?? 0.5;
    const t = computeTarget({ zone: zoneOf(side, sw, p), oppX: m.p[1 - side].x, assist, power: pw, side, selfX: p.x, tieSign: m.tieSign ?? 1 });
    return { ...t, T: lerp(1.35, 0.8, pw) };
  }
  m.previewAim = (side, zone, power = 0.5) => { const p = m.p[side]; const t = targetFor(side, { power, zone: zone === undefined ? undefined : zone }, p); return { x: t.tx, z: t.tz }; };

  function doHit(side, sw, reachFrac, dx) {
    const p = m.p[side], b = m.ball;
    const tg = targetFor(side, sw, p);
    const isAI = !!sw.ai || !human(side);
    let tx = tg.tx, tz = tg.tz;
    let allowOut = false;
    if (isAI) {
      const sigma = level.sigma * (0.5 + sw.power) * 0.6;
      tx += gauss(rng) * sigma * 0.6; tz += gauss(rng) * sigma * 0.6 * (side === 0 ? 1 : -1) * -1;
      const hw = COURT.halfW - 0.45, hl = COURT.halfL - 0.5; tx = clamp(tx, -hw - 0.9, hw + 0.9);
      tz = side === 0 ? -clamp(Math.abs(tz), 5.0, hl + 0.7) : clamp(Math.abs(tz), 5.0, hl + 0.7);
    } else {
      const hard = level.id === 'susah';
      const sigma = (tune.errBase + tune.errPower * sw.power * sw.power + tune.errReach * reachFrac * reachFrac) * (hard ? 1.8 : 0.6);
      tx += gauss(rng) * sigma * 0.5; tz += gauss(rng) * sigma * 0.5;
      allowOut = hard && sw.power > 0.85;
      ({ tx, tz } = clampInside(tx, tz, side, allowOut));
    }
    planShot(b, tx, tz, tg.T);
    m.lastHitter = side; m.bounces = 0; m.stats.pointHits++; m.stats.hits[side]++;
    m.lastAim = { x: tx, z: tz };
    emit('hit', { side, power: sw.power, stroke: sw.stroke, x: b.x, y: b.y, z: b.z, tx, tz, late: !!sw.late });
  }

  function doServe(side, sw) {
    const p = m.p[side], b = m.ball;
    const dir = side === 0 ? -1 : 1;
    const pw = clamp(sw.power ?? 0.5, 0, 1);
    let tx, tz, sigma;
    if (sw.ai) { const st = ai.serveTarget(rng); tx = st.tx; tz = dir * -st.tz; sigma = st.sigma; tz = dir * Math.abs(st.tz); }
    else {
      const assist = tune.assist ?? ASSIST[level.id] ?? 0.5, zone = sw.zone !== undefined ? sw.zone : zoneFromInput(sw.aim || 0);
      const oppX = m.p[1 - side].x, away = Math.abs(oppX) < 0.5 ? (zone || 1) : -Math.sign(oppX);
      tx = (1 - assist) * zone * 2.2 + assist * away * 2.2;
      tz = dir * lerp(4.0, 5.6, pw); sigma = tune.serveSigma * 0.5;
    }
    tx = clamp(tx + gauss(rng) * sigma, -3.5, 3.5);
    tz = dir * clamp(Math.abs(tz) + gauss(rng) * sigma * 0.7, 3.0, 5.9);
    b.x = p.x; b.y = 2.4; b.z = p.z + dir * 0.3;
    planShot(b, tx, tz, lerp(1.2, 0.9, pw));
    m.phase = 'rally'; m.lastHitter = side; m.bounces = 0; m.stats.pointHits = 1; m.stats.hits[side]++;
    m.serveHit = true;
    emit('hit', { side, power: pw, stroke: 'serve', x: b.x, y: b.y, z: b.z, serve: true });
  }

  function onBounce(e) {
    const side = e.side;
    m.bounces++;
    emit('bounce', { x: e.x, z: e.z, side });
    const h = m.lastHitter, r = 1 - h;
    if (m.bounces === 1) {
      // first landing after a hit must be on the opponent's side, in bounds
      const inB = Math.abs(e.x) <= COURT.halfW + LINE_TOL && Math.abs(e.z) <= COURT.halfL + LINE_TOL && side === r;
      const serveOK = !m.serveHit || (Math.abs(e.z) <= tune.serveBoxZ + LINE_TOL);
      if (!inB || !serveOK) {
        if (m.serveHit) {
          m.serveHit = false; m.fault++;
          m.stats.serveFaults[h]++;
          if (m.fault >= 2) { m.fault = 0; m.stats.doubleFaults[h]++; emit('fault', { side: h, double: true, x: e.x, z: e.z }); endPoint(r, 'double-fault'); }
          else { emit('fault', { side: h, double: false, x: e.x, z: e.z }); retryServe(); }
        } else { emit('out', { side: h, x: e.x, z: e.z }); endPoint(r, 'out'); }
        return;
      }
      m.serveHit = false; m.fault = 0;
    } else if (m.bounces >= 2) {
      // second bounce on the receiver side: hitter wins (ace if the receiver never touched it)
      endPoint(h, m.stats.pointHits === 1 ? 'ace' : 'winner');
    }
  }
  function retryServe() { m.phase = 'serve'; m.lastHitter = -1; m.bounces = 0; m.serveWait = 0; m.serveHit = false; placeBallOnServer(); emit('serve-ready', { server: m.score.server, second: true }); }

  m.swing = swing;
  m.setTarget = (side, x, z) => { m.p[side].tx = clamp(x, -COURT.halfW - 1.2, COURT.halfW + 1.2); m.p[side].tz = side === 0 ? clamp(z, 6.5, 13.5) : clamp(z, -13.5, -6.5); };
  m.startMatch = resetForServe;
  m.canHit = (side) => {
    if (m.phase !== 'rally' || m.lastHitter === side || m.serveHit) return false;
    const p = m.p[side], b = m.ball;
    if (side === 0 ? b.z < -0.5 : b.z > 0.5) return false;
    const reach = (side === 0 ? tune.reachH : level.reach) * (side === 0 || m.twoPlayer ? tune.hitGrace : 1);
    return Math.hypot(b.x - p.x, b.z - p.z) <= reach && b.y <= tune.reachY && b.y > 0.1;
  };

  m.tick = function (dt) {
    m.t += dt;
    for (const p of m.p) p.cd = Math.max(0, p.cd - dt);
    // movement
    for (let i = 0; i < 2; i++) {
      const p = m.p[i];
      let tx = p.tx, tz = p.tz, vmax = i === 0 || m.twoPlayer ? tune.humanSpeed : level.speed;
      if (i === 1 && ai) {
        const view = { ball: m.ball, t: m.t, me: m.p[1], opp: m.p[0], canHit: m.canHit(1) && m.t - (m.p[1].swingAt ?? -9) > 0.2, phase: m.phase, lastHitter: m.lastHitter };
        const o = ai.think(view, dt);
        tx = o.tx; tz = o.tz;
        if (m.phase === 'serve' && m.score.server === 1) { m.serveWait += dt; if (m.serveWait > 1.1) { swing(1, { power: 0.5, aimX: 0, ai: true, stroke: 'serve' }); } }
        else if (o.swing) swing(1, o.swing);
      }
      const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz), st = vmax * dt;
      if (d > 1e-4) { const f = Math.min(1, st / d); p.x += dx * f; p.z += dz * f; }
      p.vx = d > 0.02 ? dx / d : 0;
    }
    if (m.phase === 'serve') placeBallOnServer();
    if (m.phase === 'rally' || (m.phase === 'point' && m.ball.y > 0.08)) {
      const ev = stepBall(m.ball, dt);
      for (const e of ev) {
        if (m.phase !== 'rally') continue;
        if (e.type === 'net') {
          emit('net', e);
          // ball drops on hitter's side: hitter loses unless a serve (let -> retry)
          if (m.serveHit) { m.serveHit = false; emit('let', {}); retryServe(); }
          else endPoint(1 - m.lastHitter, 'net');
        } else if (e.type === 'bounce') onBounce(e);
      }
      // ball far away / stopped: end by out-of-bounds rule
      if (m.phase === 'rally' && (Math.abs(m.ball.z) > 30 || Math.abs(m.ball.x) > 25)) {
        if (m.serveHit) { m.serveHit = false; m.fault++; m.stats.serveFaults[m.lastHitter]++; if (m.fault >= 2) { m.fault = 0; m.stats.doubleFaults[m.lastHitter]++; emit('fault', { side: m.lastHitter, double: true }); endPoint(1 - m.lastHitter, 'double-fault'); } else { emit('fault', { side: m.lastHitter, double: false }); retryServe(); } }
        else endPoint(1 - m.lastHitter, 'out');
      }
    }
    if (m.phase === 'point') { m.pointTimer += dt; }
    return m.events.splice(0);
  };
  m.nextPoint = () => { if (m.phase === 'point') resetForServe(); };
  m.drain = () => m.events.splice(0);
  return m;
}
