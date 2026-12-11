import * as THREE from 'three';

const HEAD_Y = 0.62;
const HEAD_RX = 0.175;
const HEAD_RY = 0.23;
const HANDLE_R = 0.018;
const HANDLE_LEN = 0.26;

let sharedGeos = null;
let sharedTapeMat = null;
let sharedStringMat = null;

function getSharedResources() {
  if (sharedGeos) return sharedGeos;

  // Frame thickness = 0.022 m across X, Y, and Z (base 0.012 + 2 * 0.005 bevel)
  const outer = new THREE.Shape();
  outer.absellipse(0, 0, HEAD_RX + 0.006, HEAD_RY + 0.006, 0, Math.PI * 2, false, 0);
  const hole = new THREE.Path();
  hole.absellipse(0, 0, HEAD_RX - 0.006, HEAD_RY - 0.006, 0, Math.PI * 2, true, 0);
  outer.holes.push(hole);

  const frameGeo = new THREE.ExtrudeGeometry(outer, {
    depth: 0.012,
    curveSegments: 36,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.005,
    bevelSegments: 2,
  });
  frameGeo.translate(0, 0, -0.006);

  const handleGeo = new THREE.CylinderGeometry(HANDLE_R, HANDLE_R, HANDLE_LEN, 14);
  const buttCapGeo = new THREE.CylinderGeometry(0.0205, 0.0215, 0.022, 14);
  const collarGeo = new THREE.CylinderGeometry(0.0195, 0.0195, 0.016, 14);
  const tapeGeo = new THREE.TorusGeometry(0.0182, 0.0028, 8, 20);

  const x0 = 0.007;
  const y0 = 0.254;
  const x1 = 0.088;
  const y1 = 0.422;
  const throatLen = Math.hypot(x1 - x0, y1 - y0);
  const throatAngle = Math.atan2(x1 - x0, y1 - y0);
  const throatGeo = new THREE.CylinderGeometry(0.009, 0.0105, throatLen, 10);

  // 8 vertical x 10 horizontal string grid tucked slightly inside inner rim
  const irx = HEAD_RX - 0.009;
  const iry = HEAD_RY - 0.009;
  const verts = [];
  const vCount = 8;
  const hCount = 10;

  for (let i = 1; i <= vCount; i++) {
    const x = -irx + (irx * 2 * i) / (vCount + 1);
    const ratio = x / irx;
    const yh = iry * Math.sqrt(Math.max(0, 1 - ratio * ratio));
    verts.push(x, -yh, 0, x, yh, 0);
  }
  for (let j = 1; j <= hCount; j++) {
    const y = -iry + (iry * 2 * j) / (hCount + 1);
    const ratio = y / iry;
    const xh = irx * Math.sqrt(Math.max(0, 1 - ratio * ratio));
    verts.push(-xh, y, 0, xh, y, 0);
  }

  const stringGeo = new THREE.BufferGeometry();
  stringGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));

  sharedTapeMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.55,
    metalness: 0.02,
  });

  sharedStringMat = new THREE.LineBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.9,
  });

  sharedGeos = {
    frameGeo,
    handleGeo,
    buttCapGeo,
    collarGeo,
    tapeGeo,
    throatGeo,
    throatMidX: (x0 + x1) * 0.5,
    throatMidY: (y0 + y1) * 0.5,
    throatAngle,
    stringGeo,
  };
  return sharedGeos;
}

/**
 * Create a kid-friendly low-poly 3D tennis racket (total length ~0.86 m).
 * Handle base sits at (0, 0, 0), shaft extends along +Y, face lies in XY plane (+/-Z normal).
 * @param {{ frame?: number | string, grip?: number | string }} [opts]
 * @returns {THREE.Group}
 */
export function createRacket(opts = {}) {
  const res = getSharedResources();
  const group = new THREE.Group();
  group.name = 'racket';

  const frameMat = new THREE.MeshStandardMaterial({
    color: opts.frame ?? 0xe23a3a,
    roughness: 0.38,
    metalness: 0.08,
  });

  const gripMat = new THREE.MeshStandardMaterial({
    color: opts.grip ?? 0x222222,
    roughness: 0.78,
    metalness: 0.02,
  });

  // Handle cylinder (bottom at y = 0, top at y = 0.26)
  const handle = new THREE.Mesh(res.handleGeo, gripMat);
  handle.position.y = HANDLE_LEN * 0.5;
  group.add(handle);

  // Butt cap flush with y = 0
  const buttCap = new THREE.Mesh(res.buttCapGeo, frameMat);
  buttCap.position.y = 0.011;
  group.add(buttCap);

  // Finishing tape collar at top of grip
  const collar = new THREE.Mesh(res.collarGeo, sharedTapeMat);
  collar.position.y = 0.256;
  group.add(collar);

  // 3 white overgrip tape bands wrapping the handle
  const tapeHeights = [0.065, 0.13, 0.195];
  for (let i = 0; i < tapeHeights.length; i++) {
    const tape = new THREE.Mesh(res.tapeGeo, sharedTapeMat);
    tape.position.y = tapeHeights[i];
    tape.rotation.x = Math.PI * 0.5 + 0.2;
    tape.rotation.y = i * 0.4;
    group.add(tape);
  }

  // V-shaped open throat (2 thin cylinders)
  const throatL = new THREE.Mesh(res.throatGeo, frameMat);
  throatL.position.set(-res.throatMidX, res.throatMidY, 0);
  throatL.rotation.z = res.throatAngle;
  group.add(throatL);

  const throatR = new THREE.Mesh(res.throatGeo, frameMat);
  throatR.position.set(res.throatMidX, res.throatMidY, 0);
  throatR.rotation.z = -res.throatAngle;
  group.add(throatR);

  // Oval frame hoop centered at y = 0.62
  const headFrame = new THREE.Mesh(res.frameGeo, frameMat);
  headFrame.position.y = HEAD_Y;
  group.add(headFrame);

  // 8x10 string bed inside oval
  const strings = new THREE.LineSegments(res.stringGeo, sharedStringMat);
  strings.position.y = HEAD_Y;
  group.add(strings);

  // Sweet-spot / head center anchor
  const racketHead = new THREE.Object3D();
  racketHead.name = 'racketHead';
  racketHead.position.set(0, HEAD_Y, 0);
  group.add(racketHead);
  group.userData.racketHead = racketHead;

  return group;
}
