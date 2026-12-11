// character.js - faceless low-poly code-rig character (written by Claude as fallback: AGY quota was exhausted for brief 1).
// Facing -Z by default, height 1.8 incl. cap. Joints are real pivots rotated by clips.
import * as THREE from 'three';
import { createRacket } from './racket.js';

const D = Math.PI / 180;
const ease = (t) => t * t * (3 - 2 * t);
const mat = (c) => new THREE.MeshStandardMaterial({ color: c, flatShading: true, roughness: 0.8, metalness: 0 });
const caps = (r, l) => new THREE.CapsuleGeometry(r, l, 6, 10);

export function createCharacter(o = {}) {
  const skin = o.skin ?? 0xf1c7a0, hand = o.hand ?? 'right';
  const mS = mat(o.shirt ?? 0x3aa0ff), mP = mat(o.shorts ?? 0x1f4f9a), mK = mat(skin), mW = mat(0xffffff), mC = mat(o.cap ?? 0xffffff), mG = mat(0xbdbdbd);
  const root = new THREE.Group();
  const add = (parent, geo, m, x = 0, y = 0, z = 0) => { const me = new THREE.Mesh(geo, m); me.position.set(x, y, z); me.castShadow = true; parent.add(me); return me; };
  const J = (parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };

  const hips = J(root, 0, 0.64, 0);
  add(hips, new THREE.CylinderGeometry(0.21, 0.21, 0.08, 14), mP, 0, 0.04, 0);
  const spine = J(hips, 0, 0.08, 0);
  add(spine, caps(0.2, 0.3), mS, 0, 0.26, 0);
  const collar = add(spine, new THREE.TorusGeometry(0.12, 0.02, 6, 16), mW, 0, 0.5, 0); collar.rotation.x = Math.PI / 2;
  const head = J(spine, 0, 0.58, 0);
  const skull = add(head, new THREE.SphereGeometry(0.26, 20, 14), mK, 0, 0.2, 0); skull.scale.y = 1.05;
  add(head, new THREE.SphereGeometry(0.275, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), mC, 0, 0.23, 0);
  add(head, new THREE.BoxGeometry(0.30, 0.03, 0.18), mW, 0, 0.27, -0.3);

  const mkArm = (sx) => {
    const sh = J(spine, sx * 0.26, 0.5, 0);
    add(sh, caps(0.06, 0.16), mK, 0, -0.14, 0);
    add(sh, new THREE.CylinderGeometry(0.078, 0.078, 0.12, 10), mS, 0, -0.07, 0);
    const el = J(sh, 0, -0.26, 0);
    add(el, caps(0.055, 0.16), mK, 0, -0.12, 0);
    const wr = J(el, 0, -0.25, 0);
    add(wr, new THREE.SphereGeometry(0.065, 10, 8), mK, 0, -0.03, 0);
    return { sh, el, wr };
  };
  const mkLeg = (sx) => {
    const hp = J(hips, sx * 0.11, -0.02, 0);
    add(hp, new THREE.CylinderGeometry(0.115, 0.1, 0.24, 12), mP, 0, -0.08, 0);
    add(hp, caps(0.07, 0.12), mK, 0, -0.26, 0);
    const kn = J(hp, 0, -0.34, 0);
    add(kn, caps(0.062, 0.14), mK, 0, -0.1, 0);
    add(kn, new THREE.CylinderGeometry(0.07, 0.07, 0.14, 10), mW, 0, -0.14, 0);
    const an = J(kn, 0, -0.24, 0);
    const shoe = add(an, new THREE.SphereGeometry(0.1, 10, 8), mW, 0, -0.04, -0.06); shoe.scale.set(0.85, 0.55, 1.7);
    add(an, new THREE.BoxGeometry(0.13, 0.03, 0.3), mG, 0, -0.1, -0.06);
    return { hp, kn, an };
  };
  const L = mkArm(-1), R = mkArm(1), lL = mkLeg(-1), lR = mkLeg(1);
  const dom = hand === 'right' ? R : L, off = hand === 'right' ? L : R;
  const ds = hand === 'right' ? 1 : -1;      // +1 when the dominant side is character-right (+x); pose values are in the dominant frame
  const racket = createRacket({ frame: o.racketFrame ?? 0xe23a3a });
  dom.wr.add(racket); racket.position.set(0, -0.06, 0); racket.rotation.x = Math.PI;  // handle in palm, head pointing down-by-default; clips re-aim via wrist
  racket.rotation.set(Math.PI * 0.82, 0, 0); racket.rotateY(Math.PI / 2); racket.position.set(0, -0.04, 0);
  const racketHead = racket.userData.racketHead;

  const joints = { hips, spine, head, shoulderL: L.sh, shoulderR: R.sh, elbowL: L.el, elbowR: R.el, wristL: L.wr, wristR: R.wr, hipL: lL.hp, hipR: lR.hp, kneeL: lL.kn, kneeR: lR.kn, ankleL: lL.an, ankleR: lR.an };

  // ---- poses: key joint rotation sets (degrees). rotation.x negative = swing forward (character faces -Z)
  const base = () => ({ hipsY: 0, hipsRY: 0, spineX: 0, spineY: 0, spineZ: 0, headX: 0,
    dShX: -30, dShZ: 8, dElX: -75, dWrX: 0, oShX: -35, oShZ: -8, oElX: -80,
    lHipX: -8, lKnX: 14, rHipX: -8, rKnX: 14, offsetZ: 0 });
  const P = {
    ready: base(),
    fhBack: { ...base(), spineY: 55, dShX: -10, dShZ: 70, dElX: -90, dWrX: -20, oShX: -50, oShZ: -30, hipsY: -0.02 },
    fhHit: { ...base(), spineY: -15, dShX: -75, dShZ: 25, dElX: -20, oShX: 20, hipsY: 0 },
    fhFollow: { ...base(), spineY: -60, dShX: -100, dShZ: -50, dElX: -60, dWrX: 10, oShX: -30 },
    bhBack: { ...base(), spineY: -50, dShX: -50, dShZ: -40, dElX: -50, oShX: -60, oElX: -30, oShZ: -20 },
    bhHit: { ...base(), spineY: 20, dShX: -75, dShZ: -25, dElX: -15, oShX: -70, oElX: -20 },
    bhFollow: { ...base(), spineY: 60, dShX: -95, dShZ: 50, dElX: -30, oShX: -40, oShZ: 40 },
    sToss: { ...base(), oShX: -170, oElX: -5, dShX: 10, dElX: -60, lKnX: 30, rKnX: 30, spineX: -5 },
    sDrop: { ...base(), oShX: -165, oElX: -5, dShX: 20, dShZ: 70, dElX: -120, spineX: -15, lKnX: 40, rKnX: 40, hipsY: -0.06 },
    sHit: { ...base(), oShX: -60, dShX: -175, dElX: -5, spineX: 8, lKnX: 3, rKnX: 3, lHipX: 0, rHipX: 0, hipsY: 0.08 },
    sFollow: { ...base(), dShX: -60, dShZ: -50, dElX: -30, spineX: 25, spineY: -35, hipsY: 0.02 },
    win: { ...base(), dShX: -170, dElX: -10, oShX: -170, oElX: -10, lKnX: 8, rKnX: 8 },
    lose: { ...base(), dShX: 8, dElX: -8, oShX: 8, oElX: -8, headX: 25, spineX: 12, lKnX: 24, rKnX: 24, hipsY: -0.05 },
  };
  // clip = [{ms, pose}], total ms, contactMs
  const CLIPS = {
    forehand: { loop: false, contact: 190, keys: [[0, 'ready'], [120, 'fhBack'], [190, 'fhHit'], [400, 'fhFollow'], [560, 'ready']] },
    backhand: { loop: false, contact: 190, keys: [[0, 'ready'], [120, 'bhBack'], [190, 'bhHit'], [400, 'bhFollow'], [560, 'ready']] },
    serve: { loop: false, contact: 640, keys: [[0, 'ready'], [350, 'sToss'], [560, 'sDrop'], [640, 'sHit'], [900, 'sFollow'], [1100, 'ready']] },
    win: { loop: false, hold: true, keys: [[0, 'ready'], [500, 'win']] },
    lose: { loop: false, hold: true, keys: [[0, 'ready'], [600, 'lose']] },
  };
  const state = { clip: 'idle', ms: 0, power: 0.5, runDir: 0, runPhase: 0, prev: null, blend: 0 };
  const cur = base(); let from = null;
  const bk = Object.keys(cur);

  function samplePose(name, ms) {
    const c = CLIPS[name]; const k = c.keys; let i = 0;
    ms = Math.min(ms, k[k.length - 1][0]);
    while (i < k.length - 2 && ms > k[i + 1][0]) i++;
    const a = P[k[i][1]], b = P[k[i + 1][1]]; const t = ease(Math.min(1, Math.max(0, (ms - k[i][0]) / (k[i + 1][0] - k[i][0]))));
    const out = {}; const amp = (name === 'forehand' || name === 'backhand') ? 0.8 + 0.5 * state.power : 1;
    for (const key of bk) { let v = a[key] + (b[key] - a[key]) * t; if (amp !== 1 && key !== 'hipsY' && k[i][1] !== 'ready' || (amp !== 1 && k[i + 1][1] !== 'ready')) { const r0 = P.ready[key]; v = r0 + (v - r0) * amp; } out[key] = v; }
    return out;
  }
  function idlePose(sec) {
    const p = { ...base() }; const br = Math.sin(sec * 2 * Math.PI / 2.4);
    p.hipsY = br * 0.012 - 0.02; p.spineX = br * 1.5; p.spineZ = Math.sin(sec * 1.3) * 3; p.lKnX = 22; p.rKnX = 22; p.lHipX = -14; p.rHipX = -14; p.dElX = -70 + br * 2;
    return p;
  }
  function runPose(sec) {
    const p = idlePose(sec); const ph = state.runPhase; const s = Math.sin(ph), c = Math.cos(ph);
    p.spineZ = -state.runDir * 10; p.lHipX = -14 + s * 35; p.rHipX = -14 - s * 35; p.lKnX = 30 + Math.max(0, -s) * 40; p.rKnX = 30 + Math.max(0, s) * 40; p.hipsY = -0.03 + Math.abs(c) * 0.03; p.oShX = 20 + s * 30;
    return p;
  }
  function apply(p) {
    hips.position.y = 0.64 + p.hipsY; hips.rotation.set(0, 0, 0);
    spine.rotation.set(-p.spineX * D, p.spineY * D * ds, p.spineZ * D); head.rotation.set(-p.headX * D, -p.spineY * D * ds * 0.5, 0);
    dom.sh.rotation.set(-p.dShX * D, 0, p.dShZ * D * ds); dom.el.rotation.set(-p.dElX * D, 0, 0); dom.wr.rotation.set(-p.dWrX * D, 0, 0);
    off.sh.rotation.set(-p.oShX * D, 0, -p.oShZ * D * ds); off.el.rotation.set(-p.oElX * D, 0, 0);
    lL.hp.rotation.x = -p.lHipX * D; lR.hp.rotation.x = -p.rHipX * D; lR.kn.rotation.x = -p.rKnX * D;
    lL.kn.rotation.x = -p.lKnX * D; lL.an.rotation.x = 0; lR.an.rotation.x = 0;
  }
  const api = {
    root, racket, racketHead, joints, handKey: hand,
    get clip() { return state.clip; }, get clipTime() { return state.ms; },
    get contactMs() { const c = CLIPS[state.clip]; return c ? c.contact ?? null : null; },
    isBusy() { const c = CLIPS[state.clip]; return !!c && !c.hold && state.ms < c.keys[c.keys.length - 1][0]; },
    setRunDir(v) { state.runDir = v; },
    play(name, opts = {}) {
      if (name === state.clip && (name === 'idle' || name === 'run')) return;
      if (name === 'idle' && state.clip !== 'idle' && state.clip !== 'run' && CLIPS[state.clip] && CLIPS[state.clip].hold) { /* allow leaving hold */ }
      from = { ...cur }; state.blend = 0; state.clip = name; state.ms = 0; state.power = opts.power ?? 0.5;
    },
    seek(name, ms) { if (state.clip !== name) this.play(name, { power: state.power }); state.ms = ms; state.blend = 1; },
    update(dt) {
      state.ms += dt * 1000; state.blend = Math.min(1, state.blend + dt / 0.08);
      let tgt;
      const c = CLIPS[state.clip];
      if (c) { tgt = samplePose(state.clip, state.ms); if (!c.hold && state.ms > c.keys[c.keys.length - 1][0]) { state.clip = 'idle'; state.ms = 0; from = { ...cur }; state.blend = 0; tgt = idlePose(0); } }
      else if (Math.abs(state.runDir) > 0.05 && state.clip !== 'serve') { state.runPhase += dt * (9 + Math.abs(state.runDir) * 5); tgt = runPose(state.ms / 1000); if (state.clip === 'idle') state.clip = 'run'; }
      else { if (state.clip === 'run') state.clip = 'idle'; tgt = idlePose(state.ms / 1000); }
      if (!c && state.clip === 'run' && Math.abs(state.runDir) <= 0.05) state.clip = 'idle';
      const w = from && state.blend < 1 ? ease(state.blend) : 1;
      for (const k of bk) cur[k] = from && w < 1 ? from[k] + (tgt[k] - from[k]) * w : tgt[k];
      apply(cur);
    },
  };
  api.update(0);
  // right-hand model is built facing -Z; left hand mirrors via scale handled by joint signs
  return api;
}
