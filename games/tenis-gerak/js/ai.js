// ai.js - opponent AI (pure). Three levels; tuned by tools/bot-sim.mjs so rallies stay long on 'mudah'.
import { predictBounce, clamp, gauss } from './physics.js';
import { COURT } from './constants.js';

export const LEVELS = {  // miss = base chance to botch a return, stretch = extra chance at full stretch (corner balls)
  mudah:  { id: 'mudah',  speed: 5.0, reach: 1.6,  react: 0.45, sigma: 1.5, power: [0.20, 0.40], aimEdge: 0.15, miss: 0.0,  stretch: 0.3,  serveSigma: 0.5 },
  sedang: { id: 'sedang', speed: 5.1, reach: 1.75, react: 0.30, sigma: 1.0, power: [0.25, 0.50], aimEdge: 0.45, miss: 0.02, stretch: 0.3,  serveSigma: 0.4 },
  susah:  { id: 'susah',  speed: 5.9, reach: 1.9,  react: 0.20, sigma: 0.8, power: [0.35, 0.60], aimEdge: 0.8,  miss: 0.05, stretch: 0.2, serveSigma: 0.3 },
};

/** AI controller for the side at z<0. Returns desired position and optional swing each tick. */
export function createAI(level, rng) {
  const L = typeof level === 'string' ? LEVELS[level] : level;
  const st = { tx: 0, tz: -COURT.halfL + 1.2, seenAt: -9, lastHitBall: null, wait: 0 };
  return {
    level: L,
    /** m = match view: {ball, t, me:{x,z}, opp:{x,z}, canHit:boolean, phase, lastHitter} */
    think(m, dt) {
      const out = { tx: st.tx, tz: st.tz, swing: null };
      const b = m.ball;
      if (m.phase === 'rally' && m.lastHitter === 0) {
        // incoming ball: after a reaction delay, run to the predicted spot
        st.wait += dt;
        if (st.wait > L.react) {
          const p = predictBounce(b);
          if (p && p.side === 1) {
            // stand a bit behind the bounce so the ball arrives at hitting height
            st.tx = clamp(p.x, -COURT.halfW - 0.8, COURT.halfW + 0.8);
            st.tz = clamp(p.z - 0.9, -COURT.halfL - 1.5, -1.2);
          } else if (b.z < 0) { st.tx = clamp(b.x, -COURT.halfW - 0.8, COURT.halfW + 0.8); st.tz = clamp(b.z - 0.4, -COURT.halfL - 1.5, -1); }
        }
      } else { st.wait = 0; if (m.phase === 'rally') { st.tx *= 0.98; st.tz = -COURT.halfL + 1.6; } }
      out.tx = st.tx; out.tz = st.tz;
      if (m.canHit) {
        const power = L.power[0] + rng() * (L.power[1] - L.power[0]);
        // aim away from the human
        const edge = L.aimEdge;
        const away = m.opp.x > 0 ? -1 : 1;
        const aimX = (rng() < 0.5 + 0.4 * edge ? away : -away) * (0.8 + rng() * 2.6 * (0.4 + edge)) ;
        out.swing = { power, aimX, stroke: aimX * (m.me.x - b.x) > 0 ? 'forehand' : 'backhand', ai: true };
      }
      return out;
    },
    resetPoint() { st.wait = 0; st.tx = 0; st.tz = -COURT.halfL + 1.2; },
    serveTarget(rng2) { return { tx: gauss(rng2) * 0.0 + (rng2() * 2 - 1) * 2.5, tz: -(3.4 + rng2() * 2.4), sigma: L.serveSigma }; },
  };
}
