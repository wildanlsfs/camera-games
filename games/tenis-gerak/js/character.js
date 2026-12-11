import * as THREE from 'three';
import { createRacket } from './racket.js';

const DEG = Math.PI / 180;
const BASE_HIPS_Y = 0.62;
const THIGH_LEN = 0.23;
const CALF_LEN = 0.27;
const RACKET_MOUNT_RX = -2.27; // ~ -130 deg

const CLIP_DURATIONS = {
  idle: 2400,
  run: 420,
  forehand: 560,
  backhand: 560,
  serve: 1100,
  win: 500,
  lose: 600,
};

const ONE_SHOT_DURATIONS = {
  forehand: 560,
  backhand: 560,
  serve: 1100,
};

const CONTACT_MS = {
  forehand: 190,
  backhand: 190,
  serve: 640,
};

let cachedGeos = null;
let cachedWhiteMat = null;
let cachedSoleMat = null;

// Scratch objects for zero-allocation ground contact solver
const _v = new THREE.Vector3();
const _qHips = new THREE.Quaternion();
const _qHip = new THREE.Quaternion();
const _qKnee = new THREE.Quaternion();
const _qAnkle = new THREE.Quaternion();
const _e = new THREE.Euler();
const _legPos = new THREE.Vector3();
const _soleCorners = [
  new THREE.Vector3(-0.07, -0.12, -0.175),
  new THREE.Vector3(0.07, -0.12, -0.175),
  new THREE.Vector3(-0.07, -0.12, 0.085),
  new THREE.Vector3(0.07, -0.12, 0.085),
];

function getSharedGeos() {
  if (cachedGeos) return cachedGeos;

  const soleW = 0.14;
  const soleL = 0.26;
  const r = soleW * 0.5;
  const s = soleL * 0.5 - r;
  const soleShape = new THREE.Shape();
  soleShape.moveTo(-r, -s);
  soleShape.lineTo(-r, s);
  soleShape.absarc(0, s, r, Math.PI, 0, true);
  soleShape.lineTo(r, -s);
  soleShape.absarc(0, -s, r, 0, Math.PI, true);

  const shoeSole = new THREE.ExtrudeGeometry(soleShape, {
    depth: 0.03,
    bevelEnabled: false,
    curveSegments: 12,
  });

  const shoeUpper = new THREE.CapsuleGeometry(0.068, 0.12, 6, 12);
  shoeUpper.rotateX(Math.PI * 0.5);

  cachedGeos = {
    waist: new THREE.CylinderGeometry(0.21, 0.21, 0.11, 14),
    shortsLeg: new THREE.CylinderGeometry(0.115, 0.115, 0.24, 12),
    thigh: new THREE.CapsuleGeometry(0.075, 0.18, 6, 12),
    calf: new THREE.CapsuleGeometry(0.065, 0.20, 6, 12),
    sock: new THREE.CylinderGeometry(0.07, 0.068, 0.14, 12),
    shoeUpper,
    shoeSole,
    torso: new THREE.CapsuleGeometry(0.20, 0.30, 8, 12),
    collar: new THREE.TorusGeometry(0.12, 0.02, 8, 16),
    headSphere: new THREE.SphereGeometry(0.26, 20, 14),
    capDome: new THREE.SphereGeometry(0.275, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.52),
    capVisor: new THREE.BoxGeometry(0.30, 0.03, 0.18),
    capVisorTrim: new THREE.BoxGeometry(0.304, 0.012, 0.018),
    shoulderCap: new THREE.SphereGeometry(0.075, 10, 8),
    sleeve: new THREE.CylinderGeometry(0.075, 0.075, 0.12, 12),
    upperArm: new THREE.CapsuleGeometry(0.06, 0.20, 6, 12),
    forearm: new THREE.CapsuleGeometry(0.055, 0.20, 6, 12),
    hand: new THREE.SphereGeometry(0.065, 12, 10),
  };
  return cachedGeos;
}

function makeMat(color) {
  return new THREE.MeshStandardMaterial({
    color,
    flatShading: true,
    roughness: 0.8,
    metalness: 0,
  });
}

function getWhiteMat() {
  if (!cachedWhiteMat) cachedWhiteMat = makeMat(0xffffff);
  return cachedWhiteMat;
}

function getSoleMat() {
  if (!cachedSoleMat) cachedSoleMat = makeMat(0xbdbdbd);
  return cachedSoleMat;
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep01(t) {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

function easeOutCubic(t) {
  const x = 1 - clamp(t, 0, 1);
  return 1 - x * x * x;
}

function createNeutralPose() {
  return {
    hipsX: 0,
    hipsZ: 0,
    hipsRX: 0,
    hipsRY: 0,
    hipsRZ: 0,
    jumpY: 0,
    spineRX: 0,
    spineRY: 0,
    spineRZ: 0,
    spineScaleY: 1,
    shoulderBob: 0,
    headRX: -2,
    headRY: 0,
    headRZ: 0,
    dShRX: 20,
    dShRY: 0,
    dShRZ: -10,
    dElRX: 70,
    dElRY: 0,
    dElRZ: 0,
    dWrRX: 20,
    dWrRY: 15,
    dWrRZ: -5,
    oShRX: 42,
    oShRY: 0,
    oShRZ: 26,
    oElRX: 72,
    oElRY: 0,
    oElRZ: 0,
    oWrRX: 10,
    oWrRY: 0,
    oWrRZ: -10,
    dHipRX: 6,
    dHipRZ: 3,
    dKneeRX: -12,
    dAnkleRX: 6,
    oHipRX: 6,
    oHipRZ: -3,
    oKneeRX: -12,
    oAnkleRX: 6,
  };
}

const BASE_POSE = createNeutralPose();
const POSE_KEYS = Object.keys(BASE_POSE);

// Keys scaled by swing power amplitude (everything except ground/breathing baselines)
const SWING_SCALE_KEYS = new Set([
  'hipsX', 'hipsZ', 'hipsRY', 'hipsRZ',
  'spineRX', 'spineRY', 'spineRZ',
  'headRX', 'headRY', 'headRZ',
  'dShRX', 'dShRY', 'dShRZ',
  'dElRX', 'dElRY', 'dElRZ',
  'dWrRX', 'dWrRY', 'dWrRZ',
  'oShRX', 'oShRY', 'oShRZ',
  'oElRX', 'oElRY', 'oElRZ',
  'oWrRX', 'oWrRY', 'oWrRZ',
  'dHipRX', 'dKneeRX', 'dAnkleRX',
  'oHipRX', 'oKneeRX', 'oAnkleRX',
]);

const POSES = {
  idle: BASE_POSE,

  fhBack: {
    ...BASE_POSE,
    hipsZ: 0.03,
    hipsRY: -20,
    hipsRZ: -3,
    spineRX: -6,
    spineRY: -55,
    spineRZ: -5,
    headRX: 2,
    headRY: 48,
    dShRX: -12,
    dShRY: -22,
    dShRZ: 56,
    dElRX: 90,
    dWrRX: -20,
    dWrRY: 0,
    dWrRZ: 10,
    oShRX: 48,
    oShRZ: -14,
    oElRX: 35,
    oWrRX: 5,
    oHipRX: 22,
    oKneeRX: -20,
    oAnkleRX: -2,
    dHipRX: -12,
    dKneeRX: -8,
    dAnkleRX: 20,
  },

  fhHit: {
    ...BASE_POSE,
    hipsZ: -0.05,
    hipsRY: 10,
    hipsRZ: -2,
    spineRX: -6,
    spineRY: 15,
    spineRZ: -4,
    headRX: -4,
    headRY: -15,
    dShRX: 64,
    dShRY: 8,
    dShRZ: 44,
    dElRX: 20,
    dWrRX: 42,
    dWrRY: -58,
    dWrRZ: 24,
    oShRX: 26,
    oShRZ: 34,
    oElRX: 78,
    oWrRX: 8,
    oHipRX: 24,
    oKneeRX: -24,
    oAnkleRX: 0,
    dHipRX: -10,
    dKneeRX: -14,
    dAnkleRX: 24,
  },

  fhFollow: {
    ...BASE_POSE,
    hipsZ: -0.05,
    hipsRY: 28,
    hipsRZ: 3,
    spineRX: 4,
    spineRY: 60,
    spineRZ: 6,
    headRX: -3,
    headRY: -55,
    dShRX: 135,
    dShRY: 0,
    dShRZ: -35,
    dElRX: 55,
    dWrRX: -32,
    dWrRY: -12,
    dWrRZ: -12,
    oShRX: 16,
    oShRZ: 18,
    oElRX: 85,
    oHipRX: 18,
    oKneeRX: -18,
    oAnkleRX: 0,
    dHipRX: -10,
    dKneeRX: -28,
    dAnkleRX: 18,
  },

  bhBack: {
    ...BASE_POSE,
    hipsZ: -0.04,
    hipsRY: 22,
    hipsRZ: 3,
    spineRX: -6,
    spineRY: 50,
    spineRZ: 5,
    headRX: 2,
    headRY: -42,
    dShRX: 40,
    dShRY: -10,
    dShRZ: -45,
    dElRX: 60,
    dWrRX: 12,
    dWrRY: 5,
    dWrRZ: -10,
    oShRX: 52,
    oShRZ: -8,
    oElRX: 55,
    oWrRX: 10,
    dHipRX: 20,
    dKneeRX: -18,
    dAnkleRX: -2,
    oHipRX: -14,
    oKneeRX: -10,
    oAnkleRX: 24,
  },

  bhHit: {
    ...BASE_POSE,
    hipsZ: -0.05,
    hipsRY: 6,
    hipsRZ: 2,
    spineRX: -4,
    spineRY: 8,
    spineRZ: 4,
    headRX: -4,
    headRY: -8,
    dShRX: 74,
    dShRY: -12,
    dShRZ: -48,
    dElRX: 20,
    dWrRX: 40,
    dWrRY: 58,
    dWrRZ: -36,
    oShRX: 66,
    oShRZ: 22,
    oElRX: 24,
    oWrRX: 15,
    dHipRX: 22,
    dKneeRX: -22,
    dAnkleRX: 0,
    oHipRX: -12,
    oKneeRX: -14,
    oAnkleRX: 26,
  },

  bhFollow: {
    ...BASE_POSE,
    hipsZ: -0.02,
    hipsRY: -26,
    hipsRZ: -3,
    spineRX: 6,
    spineRY: -55,
    spineRZ: -6,
    headRX: -2,
    headRY: 50,
    dShRX: 86,
    dShRY: 12,
    dShRZ: 68,
    dElRX: 24,
    dWrRX: 10,
    dWrRY: -10,
    dWrRZ: 18,
    oShRX: 24,
    oShRZ: 38,
    oElRX: 55,
    dHipRX: 16,
    dKneeRX: -16,
    dAnkleRX: 0,
    oHipRX: -10,
    oKneeRX: -26,
    oAnkleRX: 18,
  },

  sToss: {
    ...BASE_POSE,
    hipsZ: -0.02,
    hipsRY: -16,
    spineRX: 4,
    spineRY: -26,
    spineRZ: -4,
    headRX: 18,
    headRY: 20,
    oShRX: 170,
    oShRZ: -4,
    oElRX: 6,
    oWrRX: 0,
    dShRX: -18,
    dShRZ: 22,
    dElRX: 32,
    dWrRX: -10,
    dHipRX: 15,
    dKneeRX: -30,
    dAnkleRX: 15,
    oHipRX: 15,
    oKneeRX: -30,
    oAnkleRX: 15,
  },

  sDrop: {
    ...BASE_POSE,
    hipsZ: -0.02,
    hipsRY: -22,
    hipsRZ: -4,
    spineRX: 15,
    spineRY: -34,
    spineRZ: -8,
    headRX: 24,
    headRY: 28,
    oShRX: 155,
    oShRZ: -8,
    oElRX: 14,
    dShRX: 145,
    dShRY: 0,
    dShRZ: 28,
    dElRX: 120,
    dWrRX: -12,
    dWrRY: 0,
    dWrRZ: 0,
    dHipRX: 18,
    dKneeRX: -36,
    dAnkleRX: 18,
    oHipRX: 18,
    oKneeRX: -36,
    oAnkleRX: 18,
  },

  sHit: {
    ...BASE_POSE,
    hipsZ: -0.04,
    hipsRY: 8,
    jumpY: 0.08,
    spineRX: -2,
    spineRY: 10,
    spineRZ: 4,
    headRX: 10,
    headRY: -8,
    oShRX: 55,
    oShRZ: 18,
    oElRX: 68,
    dShRX: 172,
    dShRY: 0,
    dShRZ: 6,
    dElRX: 8,
    dWrRX: -45,
    dWrRY: 0,
    dWrRZ: 0,
    dHipRX: 0,
    dKneeRX: -4,
    dAnkleRX: 4,
    oHipRX: 2,
    oKneeRX: -4,
    oAnkleRX: 2,
  },

  sFollow: {
    ...BASE_POSE,
    hipsZ: -0.06,
    hipsRY: 20,
    jumpY: 0,
    spineRX: -16,
    spineRY: 40,
    spineRZ: 6,
    headRX: -6,
    headRY: -35,
    oShRX: 18,
    oShRZ: 16,
    oElRX: 88,
    dShRX: 42,
    dShRY: -10,
    dShRZ: -42,
    dElRX: 38,
    dWrRX: 26,
    dWrRY: 0,
    dWrRZ: -15,
    oHipRX: 20,
    oKneeRX: -24,
    oAnkleRX: 4,
    dHipRX: -12,
    dKneeRX: -26,
    dAnkleRX: 18,
  },

  winPrep: {
    ...BASE_POSE,
    hipsRY: 0,
    spineRX: -6,
    headRX: 4,
    dShRX: 95,
    dShRZ: 24,
    dElRX: 25,
    dWrRX: -10,
    oShRX: 95,
    oShRZ: -24,
    oElRX: 25,
    dHipRX: 16,
    dKneeRX: -32,
    dAnkleRX: 16,
    oHipRX: 16,
    oKneeRX: -32,
    oAnkleRX: 16,
  },

  winPose: {
    ...BASE_POSE,
    hipsRY: 0,
    spineRX: 5,
    headRX: 8,
    dShRX: 165,
    dShRY: 0,
    dShRZ: 18,
    dElRX: 10,
    dWrRX: -35,
    dWrRY: 0,
    dWrRZ: 0,
    oShRX: 165,
    oShRY: 0,
    oShRZ: -18,
    oElRX: 10,
    oWrRX: -10,
    dHipRX: 4,
    dKneeRX: -8,
    dAnkleRX: 4,
    oHipRX: 4,
    oKneeRX: -8,
    oAnkleRX: 4,
  },

  losePose: {
    ...BASE_POSE,
    hipsRY: -4,
    hipsRZ: 2,
    spineRX: -12,
    spineRY: 0,
    spineRZ: 2,
    headRX: -25,
    headRY: 4,
    dShRX: 10,
    dShRY: 0,
    dShRZ: 10,
    dElRX: 10,
    dWrRX: 0,
    dWrRY: 0,
    dWrRZ: 0,
    oShRX: 10,
    oShRY: 0,
    oShRZ: -10,
    oElRX: 12,
    oWrRX: 0,
    dHipRX: 28,
    dKneeRX: -50,
    dAnkleRX: 22,
    oHipRX: 26,
    oKneeRX: -48,
    oAnkleRX: 22,
  },
};

function lerpPose(out, a, b, t) {
  for (let i = 0; i < POSE_KEYS.length; i++) {
    const k = POSE_KEYS[i];
    out[k] = a[k] + (b[k] - a[k]) * t;
  }
}

function sampleKeyframes(keys, ms, amp = 1, useCubicOnFast = false, fastIndex = -1) {
  const out = {};
  const lastIdx = keys.length - 1;
  const clampedMs = clamp(ms, 0, keys[lastIdx][0]);

  let i = 0;
  while (i < lastIdx - 1 && clampedMs > keys[i + 1][0]) {
    i++;
  }

  const [tA, nameA] = keys[i];
  const [tB, nameB] = keys[i + 1];
  const span = Math.max(1e-4, tB - tA);
  const raw = (clampedMs - tA) / span;
  const u = (useCubicOnFast && i === fastIndex) ? easeOutCubic(raw) : smoothstep01(raw);

  const pA = POSES[nameA];
  const pB = POSES[nameB];
  for (let kIdx = 0; kIdx < POSE_KEYS.length; kIdx++) {
    const k = POSE_KEYS[kIdx];
    let val = pA[k] + (pB[k] - pA[k]) * u;
    if (amp !== 1 && SWING_SCALE_KEYS.has(k)) {
      val = BASE_POSE[k] + (val - BASE_POSE[k]) * amp;
    }
    out[k] = val;
  }
  return out;
}

/**
 * Create a faceless low-poly animated tennis character.
 * @param {{
 *   shirt?: number,
 *   shorts?: number,
 *   cap?: number,
 *   skin?: number,
 *   hand?: 'right' | 'left',
 *   racketFrame?: number
 * }} [opts]
 */
export function createCharacter(opts = {}) {
  const cfg = opts || {};
  const hand = cfg.hand === 'left' ? 'left' : 'right';
  const mirror = hand === 'left' ? -1 : 1;

  const geos = getSharedGeos();
  const shirtMat = makeMat(cfg.shirt ?? 0x3aa0ff);
  const shortsMat = makeMat(cfg.shorts ?? 0x1f4f9a);
  const capMat = makeMat(cfg.cap ?? 0xffffff);
  const skinMat = makeMat(cfg.skin ?? 0xf1c7a0);
  const whiteMat = getWhiteMat();
  const soleMat = getSoleMat();

  const root = new THREE.Group();
  root.name = 'characterRoot';

  const makeJoint = (parent, name, x, y, z) => {
    const g = new THREE.Group();
    g.name = name;
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  };

  const addMesh = (parent, name, geo, mat, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  };

  // Hips & Waist
  const hips = makeJoint(root, 'hips', 0, BASE_HIPS_Y, 0);
  addMesh(hips, 'waistBand', geos.waist, shortsMat, 0, 0.085, 0);

  // Spine & Torso
  const spine = makeJoint(hips, 'spine', 0, 0.14, 0);
  addMesh(spine, 'torso', geos.torso, shirtMat, 0, 0.24, 0);
  const collar = addMesh(spine, 'collar', geos.collar, whiteMat, 0, 0.52, 0);
  collar.rotation.x = Math.PI * 0.5;

  // Head & Cap (strictly faceless: no eyes, mouth, nose, ears, or face lines)
  const head = makeJoint(spine, 'head', 0, 0.56, 0);
  const headSphere = addMesh(head, 'headSphere', geos.headSphere, skinMat, 0, 0.10, 0);
  headSphere.scale.set(1, 1.05, 1);
  const capDome = addMesh(head, 'capDome', geos.capDome, capMat, 0, 0.185, 0);
  capDome.scale.set(1, 1.08, 1);
  const capVisor = addMesh(head, 'capVisor', geos.capVisor, capMat, 0, 0.185, -0.25);
  capVisor.rotation.x = -0.08;
  addMesh(capVisor, 'capVisorTrim', geos.capVisorTrim, whiteMat, 0, 0, -0.086);

  // Arms
  const buildArm = (sideSign, suffix) => {
    const shoulder = makeJoint(spine, `shoulder${suffix}`, sideSign * 0.26, 0.40, 0);
    addMesh(shoulder, `shoulderCap${suffix}`, geos.shoulderCap, shirtMat, 0, 0.01, 0);
    addMesh(shoulder, `sleeve${suffix}`, geos.sleeve, shirtMat, 0, -0.05, 0);
    addMesh(shoulder, `upperArm${suffix}`, geos.upperArm, skinMat, 0, -0.10, 0);

    const elbow = makeJoint(shoulder, `elbow${suffix}`, 0, -0.20, 0);
    addMesh(elbow, `forearm${suffix}`, geos.forearm, skinMat, 0, -0.10, 0);

    const wrist = makeJoint(elbow, `wrist${suffix}`, 0, -0.20, 0);
    addMesh(wrist, `hand${suffix}`, geos.hand, skinMat, 0, -0.04, 0);

    return { shoulder, elbow, wrist };
  };

  // Legs
  const buildLeg = (sideSign, suffix) => {
    const hip = makeJoint(hips, `hip${suffix}`, sideSign * 0.11, 0, 0);
    addMesh(hip, `shortsLeg${suffix}`, geos.shortsLeg, shortsMat, 0, 0.02, 0);
    addMesh(hip, `thigh${suffix}`, geos.thigh, skinMat, 0, -0.11, 0);

    const knee = makeJoint(hip, `knee${suffix}`, 0, -THIGH_LEN, 0);
    addMesh(knee, `calf${suffix}`, geos.calf, skinMat, 0, -0.12, 0);
    addMesh(knee, `sock${suffix}`, geos.sock, whiteMat, 0, -0.18, 0);

    const ankle = makeJoint(knee, `ankle${suffix}`, 0, -CALF_LEN, 0);
    const shoeUpper = addMesh(ankle, `shoeUpper${suffix}`, geos.shoeUpper, whiteMat, 0, -0.055, -0.045);
    shoeUpper.scale.set(1, 0.66, 1);
    const shoeSole = addMesh(ankle, `shoeSole${suffix}`, geos.shoeSole, soleMat, 0, -0.09, -0.045);
    shoeSole.rotation.x = Math.PI * 0.5;

    return { hip, knee, ankle };
  };

  const armL = buildArm(-1, 'L');
  const armR = buildArm(1, 'R');
  const legL = buildLeg(-1, 'L');
  const legR = buildLeg(1, 'R');

  const domArm = hand === 'right' ? armR : armL;
  const offArm = hand === 'right' ? armL : armR;
  const domLeg = hand === 'right' ? legR : legL;
  const offLeg = hand === 'right' ? legL : legR;

  // Racket mounted on dominant wrist
  const racket = createRacket({ frame: cfg.racketFrame ?? 0xe23a3a });
  racket.traverse((obj) => {
    if (obj.isMesh) obj.castShadow = true;
  });
  const racketMount = new THREE.Group();
  racketMount.name = 'racketMount';
  racketMount.position.set(0, -0.04, 0);
  racketMount.rotation.x = RACKET_MOUNT_RX;
  domArm.wrist.add(racketMount);
  racket.position.set(0, -0.08, 0);
  racketMount.add(racket);
  const racketHead = racket.userData.racketHead;

  const joints = {
    hips,
    spine,
    head,
    shoulderL: armL.shoulder,
    shoulderR: armR.shoulder,
    elbowL: armL.elbow,
    elbowR: armR.elbow,
    wristL: armL.wrist,
    wristR: armR.wrist,
    hipL: legL.hip,
    hipR: legR.hip,
    kneeL: legL.knee,
    kneeR: legR.knee,
    ankleL: legL.ankle,
    ankleR: legR.ankle,
  };

  const state = {
    clip: 'idle',
    clipTime: 0,
    power: 0.5,
    vx: 0,
    hasExplicitVx: false,
    fromPose: null,
    blendElapsed: 0,
    blendDuration: 0,
  };

  const curPose = { ...BASE_POSE };

  // ---- live arm control (follows the user's real arm). Directions are in the character frame (see livearm.js).
  const _qL = new THREE.Quaternion(), _qP = new THREE.Quaternion(), _qR = new THREE.Quaternion(), _qT = new THREE.Quaternion(), _qC = new THREE.Quaternion(), _qU = new THREE.Quaternion();
  const _d = new THREE.Vector3(), _down = new THREE.Vector3(0, -1, 0);
  const live = { w: 0, target: 0, sides: { right: null, left: null } };
  const mkLiveSide = () => ({ sh: new THREE.Quaternion(), el: new THREE.Quaternion(), init: false, on: false });
  live.sides.right = mkLiveSide(); live.sides.left = mkLiveSide();
  const armOf = (side) => (side === 'right' ? armR : armL);
  /** direction (character frame) -> rotation of `joint` (child hangs along -Y) expressed in the parent's local frame. */
  function localDirQuat(joint, dir, out) {
    root.updateMatrixWorld(true);
    joint.parent.getWorldQuaternion(_qP); root.getWorldQuaternion(_qR);
    _d.set(dir[0], dir[1], dir[2]).applyQuaternion(_qR).applyQuaternion(_qP.invert());
    return out.setFromUnitVectors(_down, _d);
  }
  const LIVE_SMOOTH = 0.05, LIVE_BLEND = 0.12;      // 50 ms EMA on the target, 120 ms blend clip <-> live

  function computeMinSoleY(p) {
    _e.set(p.hipsRX * DEG, p.hipsRY * mirror * DEG, p.hipsRZ * mirror * DEG, 'XYZ');
    _qHips.setFromEuler(_e);

    let minY = Infinity;
    for (let legIdx = 0; legIdx < 2; legIdx++) {
      const isDom = legIdx === 0;
      const sideX = (isDom ? 1 : -1) * mirror * 0.11;
      const hipRX = (isDom ? p.dHipRX : p.oHipRX) * DEG;
      const hipRZ = (isDom ? p.dHipRZ : p.oHipRZ) * mirror * DEG;
      const kneeRX = (isDom ? p.dKneeRX : p.oKneeRX) * DEG;
      const ankleRX = (isDom ? p.dAnkleRX : p.oAnkleRX) * DEG;

      // Hip position in root space (with hips.position.y = 0)
      _legPos.set(sideX, 0, 0).applyQuaternion(_qHips);

      _e.set(hipRX, 0, hipRZ, 'XYZ');
      _qHip.setFromEuler(_e).premultiply(_qHips);

      // Knee position
      _v.set(0, -THIGH_LEN, 0).applyQuaternion(_qHip);
      _legPos.add(_v);

      _e.set(kneeRX, 0, 0, 'XYZ');
      _qKnee.setFromEuler(_e).premultiply(_qHip);

      // Ankle position
      _v.set(0, -CALF_LEN, 0).applyQuaternion(_qKnee);
      _legPos.add(_v);

      _e.set(ankleRX, 0, 0, 'XYZ');
      _qAnkle.setFromEuler(_e).premultiply(_qKnee);

      for (let c = 0; c < _soleCorners.length; c++) {
        _v.copy(_soleCorners[c]).applyQuaternion(_qAnkle).add(_legPos);
        if (_v.y < minY) minY = _v.y;
      }
    }
    return minY;
  }

  function applyPose(p) {
    const minSoleY = computeMinSoleY(p);
    hips.position.set(p.hipsX * mirror, -minSoleY + p.jumpY, p.hipsZ);
    hips.rotation.set(
      p.hipsRX * DEG,
      p.hipsRY * mirror * DEG,
      p.hipsRZ * mirror * DEG,
    );

    spine.scale.set(1, p.spineScaleY, 1);
    spine.rotation.set(
      p.spineRX * DEG,
      p.spineRY * mirror * DEG,
      p.spineRZ * mirror * DEG,
    );

    head.rotation.set(
      p.headRX * DEG,
      p.headRY * mirror * DEG,
      p.headRZ * mirror * DEG,
    );

    const shY = 0.40 + p.shoulderBob;
    domArm.shoulder.position.y = shY;
    offArm.shoulder.position.y = shY;

    domArm.shoulder.rotation.set(p.dShRX * DEG, p.dShRY * mirror * DEG, p.dShRZ * mirror * DEG);
    domArm.elbow.rotation.set(p.dElRX * DEG, p.dElRY * mirror * DEG, p.dElRZ * mirror * DEG);
    domArm.wrist.rotation.set(p.dWrRX * DEG, p.dWrRY * mirror * DEG, p.dWrRZ * mirror * DEG);

    offArm.shoulder.rotation.set(p.oShRX * DEG, p.oShRY * mirror * DEG, p.oShRZ * mirror * DEG);
    offArm.elbow.rotation.set(p.oElRX * DEG, p.oElRY * mirror * DEG, p.oElRZ * mirror * DEG);
    offArm.wrist.rotation.set(p.oWrRX * DEG, p.oWrRY * mirror * DEG, p.oWrRZ * mirror * DEG);

    domLeg.hip.rotation.set(p.dHipRX * DEG, 0, p.dHipRZ * mirror * DEG);
    domLeg.knee.rotation.set(p.dKneeRX * DEG, 0, 0);
    domLeg.ankle.rotation.set(p.dAnkleRX * DEG, 0, 0);

    offLeg.hip.rotation.set(p.oHipRX * DEG, 0, p.oHipRZ * mirror * DEG);
    offLeg.knee.rotation.set(p.oKneeRX * DEG, 0, 0);
    offLeg.ankle.rotation.set(p.oAnkleRX * DEG, 0, 0);
  }

  function evalIdle(ms) {
    const p = { ...BASE_POSE };
    const phase = ((ms % 2400) / 2400) * Math.PI * 2;
    const breath01 = 0.5 * (1 - Math.cos(phase));
    const sway = Math.sin(phase);

    p.spineScaleY = 1 + 0.02 * breath01;
    p.shoulderBob = 0.007 * breath01;
    p.hipsX = 0.01 * sway;
    p.hipsRY = 3 * sway;
    p.hipsRZ = 1.5 * sway;
    p.spineRX = 1.5 * breath01;
    p.spineRZ = -1.5 * sway;
    p.headRX = -2 + 1.5 * breath01;
    p.headRY = -2 * sway;
    p.dElRX = 70 + 2 * sway;
    p.oElRX = 72 - 2 * sway;
    return p;
  }

  function getRunCycleMs(vx) {
    return 420 / (0.65 + 0.55 * Math.abs(vx));
  }

  function evalRun(ms, vx) {
    const p = { ...BASE_POSE };
    const cycleMs = getRunCycleMs(vx);
    const phase = ((ms % cycleMs) / cycleMs) * Math.PI * 2;
    const s = Math.sin(phase);
    const c = Math.cos(phase);

    // Side-step lean uses world vx directly, cancelling mirror in applyPose
    p.spineRZ = -10 * vx * mirror;
    p.headRZ = 4 * vx * mirror;
    p.hipsRY = 8 * s;
    p.hipsRZ = -3 * vx * mirror;
    p.headRY = -5 * s;
    p.jumpY = 0.014 * Math.abs(c);

    // Alternating thighs +/-35 deg and knees 0..-60 deg
    p.dHipRX = 6 + 35 * s;
    p.oHipRX = 6 - 35 * s;
    p.dKneeRX = -8 - 52 * Math.max(0, -s);
    p.oKneeRX = -8 - 52 * Math.max(0, s);
    p.dAnkleRX = -(p.dHipRX + p.dKneeRX) * 0.7;
    p.oAnkleRX = -(p.oHipRX + p.oKneeRX) * 0.7;

    // Non-dominant arm swings +/-30 deg while dominant arm keeps racket ready
    p.dShRX = 22 + 6 * s;
    p.dElRX = 74;
    p.dWrRX = 18;
    p.oShRX = 28 + 30 * s;
    p.oShRZ = 14;
    p.oElRX = 62;
    return p;
  }

  function evalSwing(clipName, ms, power) {
    const t1 = 190 - 70 / (0.8 + 0.6 * power);
    const amp = 0.8 + 0.5 * power;
    const keys = clipName === 'forehand'
      ? [[0, 'idle'], [t1, 'fhBack'], [190, 'fhHit'], [400, 'fhFollow'], [560, 'idle']]
      : [[0, 'idle'], [t1, 'bhBack'], [190, 'bhHit'], [400, 'bhFollow'], [560, 'idle']];
    return sampleKeyframes(keys, ms, amp, true, 1);
  }

  function evalServe(ms) {
    const keys = [
      [0, 'idle'],
      [350, 'sToss'],
      [560, 'sDrop'],
      [640, 'sHit'],
      [900, 'sFollow'],
      [1100, 'idle'],
    ];
    return sampleKeyframes(keys, ms, 1, true, 2);
  }

  function evalWin(ms) {
    if (ms < 500) {
      return sampleKeyframes([[0, 'idle'], [190, 'winPrep'], [500, 'winPose']], ms, 1);
    }
    const loopMs = (ms - 500) % 700;
    const u = loopMs / 700;
    const hop = Math.sin(Math.PI * u);
    const p = { ...POSES.winPose };
    p.jumpY = 0.15 * hop;
    const crouch = Math.max(0, 1 - Math.abs(u - 0.5) * 2.4);
    const landFlex = (1 - crouch) * 10;
    p.dHipRX = 4 + landFlex * 0.5;
    p.oHipRX = 4 + landFlex * 0.5;
    p.dKneeRX = -8 - landFlex;
    p.oKneeRX = -8 - landFlex;
    p.dAnkleRX = 4 + landFlex * 0.5;
    p.oAnkleRX = 4 + landFlex * 0.5;
    p.dShRX = 165 + 5 * hop;
    p.oShRX = 165 + 5 * hop;
    p.hipsRY = 5 * Math.sin(u * Math.PI * 2);
    return p;
  }

  function evalLose(ms) {
    return sampleKeyframes([[0, 'idle'], [600, 'losePose']], Math.min(ms, 600), 1);
  }

  function evaluateClipPose(clipName, ms, vxOverride) {
    switch (clipName) {
      case 'run': return evalRun(ms, vxOverride !== undefined ? vxOverride : state.vx);
      case 'forehand': return evalSwing('forehand', ms, state.power);
      case 'backhand': return evalSwing('backhand', ms, state.power);
      case 'serve': return evalServe(ms);
      case 'win': return evalWin(ms);
      case 'lose': return evalLose(ms);
      case 'idle':
      default:
        return evalIdle(ms);
    }
  }

  function startTransition(nextClip, blendMs, optsArg = {}) {
    state.fromPose = { ...curPose };
    state.blendElapsed = 0;
    state.blendDuration = blendMs;
    state.clip = nextClip;
    state.clipTime = 0;
    if (optsArg.power !== undefined) {
      state.power = clamp(Number(optsArg.power), 0, 1);
    } else {
      state.power = 0.5;
    }
    if (optsArg.vx !== undefined) {
      api.setRunDir(optsArg.vx);
    }
  }

  const api = {
    root,
    racket,
    racketHead,
    joints,
    handKey: hand,

    get clip() {
      return state.clip;
    },

    get clipTime() {
      return state.clipTime;
    },

    get contactMs() {
      return CONTACT_MS[state.clip] ?? null;
    },

    isBusy() {
      const dur = ONE_SHOT_DURATIONS[state.clip];
      return dur !== undefined && state.clipTime < dur;
    },

    setRunDir(vx) {
      const v = Number.isFinite(vx) ? clamp(vx, -1, 1) : 0;
      state.vx = v;
      state.hasExplicitVx = true;
    },

    /**
     * Follow the user's real arm. arms = { right:{upper,fore}|null, left:{upper,fore}|null } from livearm.armsFromLandmarks.
     * Pass null (or call with no usable arm) to hand the arms back to the animation clips (120 ms blend).
     */
    setLiveArm(arms) {
      let any = false;
      for (const side of ['right', 'left']) {
        const a = arms && arms[side], L = live.sides[side];
        if (!a) { L.on = false; continue; }
        any = true; L.on = true; L.dirs = a;
      }
      live.target = any ? 1 : 0;
    },
    get liveWeight() { return live.w; },
    /** joint rotations currently applied to the shoulder/elbow of the character's side (degrees of the shoulder lift above hanging). */
    liveArmAngles(side = 'right') {
      const A = armOf(side); _d.set(0, -1, 0).applyQuaternion(A.shoulder.quaternion);
      const lift = Math.acos(Math.max(-1, Math.min(1, -_d.y))) * 180 / Math.PI;
      _d.set(0, -1, 0).applyQuaternion(A.elbow.quaternion);
      const bend = Math.acos(Math.max(-1, Math.min(1, -_d.y))) * 180 / Math.PI;
      return { shoulderLift: lift, elbowBend: bend };
    },
    play(name, playOpts = {}) {
      const target = CLIP_DURATIONS[name] !== undefined ? name : 'idle';
      if ((target === 'idle' || target === 'run') && state.clip === target) {
        if (target === 'run' && playOpts && playOpts.vx !== undefined) {
          api.setRunDir(playOpts.vx);
        }
        return;
      }
      startTransition(target, 80, playOpts || {});
    },

    seek(clipName, ms, seekOpts = {}) {
      const target = CLIP_DURATIONS[clipName] !== undefined ? clipName : 'idle';
      const sameClip = state.clip === target;
      if (seekOpts && seekOpts.power !== undefined) {
        state.power = clamp(Number(seekOpts.power), 0, 1);
      } else if (!sameClip) {
        state.power = 0.5;
      }

      if (seekOpts && seekOpts.vx !== undefined) {
        api.setRunDir(seekOpts.vx);
      }

      state.fromPose = null;
      state.blendElapsed = 0;
      state.blendDuration = 0;
      state.clip = target;
      state.clipTime = Math.max(0, Number.isFinite(ms) ? ms : 0);

      let runVx = state.vx;
      if (target === 'run' && seekOpts?.vx === undefined && !state.hasExplicitVx && Math.abs(state.vx) < 0.05) {
        runVx = 0.85;
      }

      const pose = evaluateClipPose(target, state.clipTime, runVx);
      for (let i = 0; i < POSE_KEYS.length; i++) {
        const k = POSE_KEYS[i];
        curPose[k] = pose[k];
      }
      applyPose(curPose);
      root.updateMatrixWorld(true);
    },

    update(dt, updateOpts) {
      if (updateOpts && updateOpts.vx !== undefined) {
        api.setRunDir(updateOpts.vx);
      }

      const dtMs = Math.max(0, Number.isFinite(dt) ? dt * 1000 : 0);
      state.clipTime += dtMs;

      if (state.clip === 'idle') {
        if (Math.abs(state.vx) >= 0.05) {
          startTransition('run', 80);
        } else {
          state.clipTime %= 2400;
        }
      } else if (state.clip === 'run') {
        if (Math.abs(state.vx) < 0.05) {
          startTransition('idle', 150);
        } else {
          const cycleMs = getRunCycleMs(state.vx);
          state.clipTime %= cycleMs;
        }
      } else if (ONE_SHOT_DURATIONS[state.clip] !== undefined) {
        const dur = ONE_SHOT_DURATIONS[state.clip];
        if (state.clipTime >= dur) {
          startTransition('idle', 80);
        }
      } else if (state.clip === 'lose') {
        state.clipTime = Math.min(state.clipTime, 600);
      }

      const targetPose = evaluateClipPose(state.clip, state.clipTime);

      if (state.fromPose && state.blendDuration > 0) {
        state.blendElapsed += dtMs;
        const w = smoothstep01(state.blendElapsed / state.blendDuration);
        lerpPose(curPose, state.fromPose, targetPose, w);
        if (w >= 1) {
          state.fromPose = null;
          state.blendDuration = 0;
          state.blendElapsed = 0;
        }
      } else {
        for (let i = 0; i < POSE_KEYS.length; i++) {
          const k = POSE_KEYS[i];
          curPose[k] = targetPose[k];
        }
      }

      applyPose(curPose);
      applyLive(dt);
    },
  };

  function applyLive(dt) {
    const dtS = Math.max(0, Number.isFinite(dt) ? dt : 0);
    const step = dtS / LIVE_BLEND;
    live.w = live.target > live.w ? Math.min(live.target, live.w + step) : Math.max(live.target, live.w - step);
    if (live.w <= 0.001) { for (const k of ['right', 'left']) live.sides[k].init = false; return; }
    const a = 1 - Math.exp(-dtS / LIVE_SMOOTH);
    const wEase = live.w * live.w * (3 - 2 * live.w);
    for (const side of ['right', 'left']) {
      const L = live.sides[side], A = armOf(side);
      if (!L.on || !L.dirs) continue;
      localDirQuat(A.shoulder, L.dirs.upper, _qT);
      // forearm direction relative to the (live) upper arm frame
      _qU.copy(_qT);
      _d.set(L.dirs.fore[0], L.dirs.fore[1], L.dirs.fore[2]);
      root.getWorldQuaternion(_qR); A.shoulder.parent.getWorldQuaternion(_qP);
      _d.applyQuaternion(_qR).applyQuaternion(_qP.invert()).applyQuaternion(_qU.invert());
      _qL.setFromUnitVectors(_down, _d);
      if (!L.init) { L.sh.copy(_qT); L.el.copy(_qL); L.init = true; } else { L.sh.slerp(_qT, a); L.el.slerp(_qL, a); }
      A.shoulder.quaternion.slerp(L.sh, wEase);
      A.elbow.quaternion.slerp(L.el, wEase);
      // wrist: hold a neutral grip so the racket points forward-up from the hand
      _qC.setFromEuler(_e.set(-0.35, 0, 0));
      A.wrist.quaternion.slerp(_qC, wEase * 0.8);
    }
  }

  api.seek('idle', 0);
  return api;
}
