// spells.js - sihir tangan kanan: pose ditahan = menyiapkan, melepas pose = melepaskan (murni, bisa dites).
export const SPELLS = {
  wind: { name: 'Wind Cutter', icon: '🌀', pose: 'wind', mana: 8, minCharge: 0.2 },
  spear: { name: 'Tombak Petir', icon: '⚡', pose: 'spear', mana: 20, minCharge: 0.35 },
  sun: { name: 'Sunstrike', icon: '☀️', pose: 'sun', mana: 30, minCharge: 0.3 },
  frost: { name: 'Frost Nova', icon: '❄️', pose: 'frost', mana: 25, minCharge: 0.3 },
};
const BY_POSE = Object.fromEntries(Object.entries(SPELLS).map(([k, s]) => [s.pose, k]));
export const FLICK_SPEED = 1.6; // tombak: lempar bila telapak bergerak secepat ini (lebar frame/dtk)
/**
 * Mesin sihir. update(pose, dt, mana, {speed}) -> daftar kejadian:
 *  {type:'start', spell}  pose stabil ≥ enterHold dan mana cukup → mulai menyiapkan
 *  {type:'release', spell, charge, reason:'pose'|'flick'}  pose dilepas (≥ exitHold) atau tombak dilempar → lepaskan
 *  {type:'cancel', spell}  dilepas sebelum minCharge
 */
export function createCaster({ enterHold = 0.15, exitHold = 0.12, cooldown = 0.4 } = {}) {
  let cand = 'none', candT = 0, active = null, charge = 0, exitT = 0, cool = 0;
  return {
    get active() { return active; }, get charge() { return charge; },
    reset() { cand = 'none'; candT = 0; active = null; charge = 0; exitT = 0; cool = 0; },
    update(pose, dt, mana = 100, extra = {}) {
      const ev = [];
      if (pose === cand) candT += dt; else { cand = pose; candT = 0; }
      cool = Math.max(0, cool - dt);
      if (!active) {
        const sp = BY_POSE[cand];
        if (sp && candT >= enterHold && cool <= 0 && mana >= SPELLS[sp].mana) { active = sp; charge = 0; exitT = 0; ev.push({ type: 'start', spell: sp }); }
        return ev;
      }
      charge += dt;
      const S = SPELLS[active], release = (reason) => {
        ev.push(charge >= S.minCharge ? { type: 'release', spell: active, charge, reason } : { type: 'cancel', spell: active });
        active = null; charge = 0; exitT = 0; cool = cooldown;
      };
      if (cand !== S.pose) { exitT += dt; if (exitT >= exitHold) release('pose'); } else exitT = 0;
      if (active === 'spear' && charge >= S.minCharge && (extra.speed || 0) > FLICK_SPEED) release('flick');
      return ev;
    },
  };
}
