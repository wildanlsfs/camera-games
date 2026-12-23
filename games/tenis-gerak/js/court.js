// court.js - Tennis court, surrounding stadium environment, lighting, and broadcast camera helpers.
// Units: 1 unit = 1 meter, Y up, net at z = 0, player side z > 0 (near camera), opponent side z < 0.
import * as THREE from 'three';
import { COURT, CAMERA } from './constants.js';

// Evaluated broadcast camera preset: keeps player baseline (z = +11.885), opponent baseline (z = -11.885),
// and doubles sidelines (x = +-5.485 with >6% margin) comfortably inside 16:9 and 4:3 at scale = 1.0,
// while doubling vertical screen space on the opponent half compared to raw CAMERA.
export const SUGGESTED_CAMERA = {
  fov: 50,
  pos: [0, 9.0, 20.8],
  look: [0, 0.0, -0.2],
};

const HEX = {
  courtBlue: 0x2468b4,
  serviceBlue: 0x2f7ccb,
  runoffGreen: 0x35a06a,
  outerGrass: 0x3f9a5a,
  lineWhite: 0xffffff,
  postGrey: 0x444444,
  frameGrey: 0x555b65,
  woodBrown: 0xa6713a,
  fenceGreen: 0x1f5f52,
  standLight: 0xb9c3cf,
  standDark: 0x8896a8,
  umpireSkin: 0xf2c199,
  umpireShirt: 0x234d82,
  umpirePants: 0x2f3540,
  umpireCap: 0xf5f7fa,
  fogSky: 0xcfeaff,
  horizonSky: 0x7ec8ff,
};

const PASTEL_PALETTE = [
  0xff7b6b, // soft coral pink
  0xffb347, // warm peach
  0xffe066, // pastel lemon
  0x6fd08c, // mint green
  0x5cc8f2, // baby sky blue
  0x9d8cf0, // soft lavender
];

const BANNER_COLORS = [0xff6b6b, 0xffd166, 0x4ecdc4, 0xff9f43];

const RUNOFF_X = 9.2;
const RUNOFF_Z = 17.7;
const GRASS_HALF = 100;

let sharedBlobMaterial = null;

/** Deterministic PRNG (mulberry32) so spectator placement & colors stay identical across runs. */
function createRng(seed = 20261210) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Merge an array of BufferGeometries into one non-indexed BufferGeometry and dispose inputs. */
function mergeGeometries(geos) {
  const nonIndexed = geos.map((g) => {
    const ni = g.index ? g.toNonIndexed() : g.clone();
    g.dispose();
    return ni;
  });

  let totalVerts = 0;
  let hasUv = true;
  for (let i = 0; i < nonIndexed.length; i++) {
    const pos = nonIndexed[i].getAttribute('position');
    totalVerts += pos.count;
    if (!nonIndexed[i].getAttribute('uv')) hasUv = false;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = hasUv ? new Float32Array(totalVerts * 2) : null;

  let vOffset = 0;
  for (let i = 0; i < nonIndexed.length; i++) {
    const g = nonIndexed[i];
    const pos = g.getAttribute('position');
    const norm = g.getAttribute('normal');
    const uv = hasUv ? g.getAttribute('uv') : null;

    positions.set(pos.array, vOffset * 3);
    if (norm) normals.set(norm.array, vOffset * 3);
    if (uvs && uv) uvs.set(uv.array, vOffset * 2);

    vOffset += pos.count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  if (uvs) merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.computeBoundingSphere();
  return merged;
}

/** Create a horizontal rectangle PlaneGeometry spanning [x0..x1] x [z0..z1] at height y. */
function makeFlatRect(x0, x1, z0, z1, y = 0) {
  const w = x1 - x0;
  const d = z1 - z0;
  const g = new THREE.PlaneGeometry(w, d);
  g.rotateX(-Math.PI / 2);
  g.translate((x0 + x1) * 0.5, y, (z0 + z1) * 0.5);
  return g;
}

/** Create a translated BoxGeometry centered at (cx, cy, cz). */
function makeBox(sx, sy, sz, cx, cy, cz) {
  const g = new THREE.BoxGeometry(sx, sy, sz);
  g.translate(cx, cy, cz);
  return g;
}

/** Build non-overlapping tiled floor planes (court, service boxes, runoff, 200x200 outer grass). */
function buildFloor() {
  const floorGroup = new THREE.Group();
  floorGroup.name = 'floor';

  const hw = COURT.halfW;          // 4.115
  const dw = COURT.doublesHalfW;   // 5.485
  const hl = COURT.halfL;          // 11.885
  const sz = COURT.serviceZ;       // 6.40

  // 1. Inner service boxes (#3a7bc2)
  const serviceGeo = makeFlatRect(-hw, hw, -sz, sz, 0);
  const serviceMesh = new THREE.Mesh(
    serviceGeo,
    new THREE.MeshLambertMaterial({ color: HEX.serviceBlue }),
  );
  serviceMesh.name = 'serviceFloor';
  serviceMesh.receiveShadow = true;
  floorGroup.add(serviceMesh);

  // 2. Remaining blue hard-court (#2f6fb3): backcourts + doubles alleys (zero overlap with service boxes)
  const blueGeos = [
    makeFlatRect(-dw, dw, -hl, -sz, 0),
    makeFlatRect(-dw, dw, sz, hl, 0),
    makeFlatRect(-dw, -hw, -sz, sz, 0),
    makeFlatRect(hw, dw, -sz, sz, 0),
  ];
  const courtMesh = new THREE.Mesh(
    mergeGeometries(blueGeos),
    new THREE.MeshLambertMaterial({ color: HEX.courtBlue }),
  );
  courtMesh.name = 'courtFloor';
  courtMesh.receiveShadow = true;
  floorGroup.add(courtMesh);

  // 3. Green runoff (#3a8f5c) out to x = +-9.2, z = +-17.7 (zero overlap with blue court)
  const runoffGeos = [
    makeFlatRect(-RUNOFF_X, RUNOFF_X, -RUNOFF_Z, -hl, 0),
    makeFlatRect(-RUNOFF_X, RUNOFF_X, hl, RUNOFF_Z, 0),
    makeFlatRect(-RUNOFF_X, -dw, -hl, hl, 0),
    makeFlatRect(dw, RUNOFF_X, -hl, hl, 0),
  ];
  const runoffMesh = new THREE.Mesh(
    mergeGeometries(runoffGeos),
    new THREE.MeshLambertMaterial({ color: HEX.runoffGreen }),
  );
  runoffMesh.name = 'runoffFloor';
  runoffMesh.receiveShadow = true;
  floorGroup.add(runoffMesh);

  // 4. Outer dark grass (#2d6e48) out to 200x200 (x, z in [-100, +100], zero overlap with runoff)
  const grassGeos = [
    makeFlatRect(-GRASS_HALF, GRASS_HALF, -GRASS_HALF, -RUNOFF_Z, 0),
    makeFlatRect(-GRASS_HALF, GRASS_HALF, RUNOFF_Z, GRASS_HALF, 0),
    makeFlatRect(-GRASS_HALF, -RUNOFF_X, -RUNOFF_Z, RUNOFF_Z, 0),
    makeFlatRect(RUNOFF_X, GRASS_HALF, -RUNOFF_Z, RUNOFF_Z, 0),
  ];
  const grassMesh = new THREE.Mesh(
    mergeGeometries(grassGeos),
    new THREE.MeshLambertMaterial({ color: HEX.outerGrass }),
  );
  grassMesh.name = 'outerGrass';
  grassMesh.receiveShadow = true;
  floorGroup.add(grassMesh);

  return floorGroup;
}

/** Build all crisp white court lines (#ffffff, width 0.08 at y = 0.012, merged into 1 draw call). */
function buildCourtLines() {
  const y = 0.012;
  const lw = COURT.lineW;          // 0.08
  const halfLw = lw * 0.5;         // 0.04
  const hl = COURT.halfL;          // 11.885
  const hw = COURT.halfW;          // 4.115
  const dw = COURT.doublesHalfW;   // 5.485
  const sz = COURT.serviceZ;       // 6.40

  const lineGeos = [
    // Baselines at z = -11.885 and z = +11.885 (spanning full doubles outer width)
    makeFlatRect(-dw - halfLw, dw + halfLw, -hl - halfLw, -hl + halfLw, y),
    makeFlatRect(-dw - halfLw, dw + halfLw, hl - halfLw, hl + halfLw, y),

    // Doubles sidelines at x = -5.485 and x = +5.485 (trimmed flush between baselines)
    makeFlatRect(-dw - halfLw, -dw + halfLw, -hl + halfLw, hl - halfLw, y),
    makeFlatRect(dw - halfLw, dw + halfLw, -hl + halfLw, hl - halfLw, y),

    // Singles sidelines at x = -4.115 and x = +4.115 (distance = 8.23 m)
    makeFlatRect(-hw - halfLw, -hw + halfLw, -hl + halfLw, hl - halfLw, y),
    makeFlatRect(hw - halfLw, hw + halfLw, -hl + halfLw, hl - halfLw, y),

    // Service lines at z = -6.40 and z = +6.40 (trimmed flush between singles sidelines)
    makeFlatRect(-hw + halfLw, hw - halfLw, -sz - halfLw, -sz + halfLw, y),
    makeFlatRect(-hw + halfLw, hw - halfLw, sz - halfLw, sz + halfLw, y),

    // Center service line at x = 0 from z = -6.40 to +6.40
    makeFlatRect(-halfLw, halfLw, -sz + halfLw, sz - halfLw, y),

    // Baseline center marks (0.10 m long extending inward from each baseline)
    makeFlatRect(-halfLw, halfLw, -hl + halfLw, -hl + halfLw + 0.1, y),
    makeFlatRect(-halfLw, halfLw, hl - halfLw - 0.1, hl - halfLw, y),
  ];

  const mat = new THREE.MeshLambertMaterial({
    color: HEX.lineWhite,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const mesh = new THREE.Mesh(mergeGeometries(lineGeos), mat);
  mesh.name = 'courtLines';
  mesh.receiveShadow = true;
  return mesh;
}

/** Build 256x256 procedural grid CanvasTexture (#222 lines 2px thick every 16px) with alpha-safe mipmaps. */
function createNetGridTexture() {
  const drawMip = (size, linePx, cellPx, alpha) => {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = `rgba(34, 34, 34, ${alpha})`;

    if (cellPx >= 2) {
      for (let p = 0; p < size; p += cellPx) {
        ctx.fillRect(p, 0, linePx, size);
        ctx.fillRect(0, p, size, linePx);
      }
    } else {
      // Tiny mip levels (16..1): checkerboard cutout so alphaTest 0.3 keeps ~50% open mesh from afar
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          if (((x + y) & 1) === 0) ctx.fillRect(x, y, 1, 1);
        }
      }
    }
    return c;
  };

  // Level 0 strictly follows spec: 256x256, #222 lines 2px thick, 16px grid, transparent background
  const baseCanvas = drawMip(256, 2, 16, 1.0);
  const tex = new THREE.CanvasTexture(baseCanvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  tex.mipmaps = [
    baseCanvas,
    drawMip(128, 1.5, 8, 0.92),
    drawMip(64, 1.1, 4, 0.72),
    drawMip(32, 1, 2, 0.52),
    drawMip(16, 1, 1, 0.48),
    drawMip(8, 1, 1, 0.48),
    drawMip(4, 1, 1, 0.48),
    drawMip(2, 1, 1, 0.48),
    drawMip(1, 1, 1, 0.48),
  ];
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** Build tennis net assembly (0.914 m at center, 1.07 m at posts x = +-5.0) + 400 ms damped ripple. */
function buildNet() {
  const netGroup = new THREE.Group();
  netGroup.name = 'net';

  const postX = COURT.netPostX;       // 5.0
  const postH = COURT.netPostH;       // 1.07
  const centerH = COURT.netHCenter;   // 0.914
  const width = postX * 2;            // 10.0
  const tapeH = 0.07;

  const topAtX = (x) => {
    const t = Math.min(1, Math.abs(x) / postX);
    return centerH + (postH - centerH) * t;
  };

  // 1. Two cylinder posts (r = 0.05, h = 1.07, #444) at x = +-5.0 merged into 1 mesh
  const leftPost = new THREE.CylinderGeometry(0.05, 0.05, postH, 14);
  leftPost.translate(-postX, postH * 0.5, 0);
  const rightPost = new THREE.CylinderGeometry(0.05, 0.05, postH, 14);
  rightPost.translate(postX, postH * 0.5, 0);
  const postsMesh = new THREE.Mesh(
    mergeGeometries([leftPost, rightPost]),
    new THREE.MeshStandardMaterial({ color: HEX.postGrey, roughness: 0.65, metalness: 0.25 }),
  );
  postsMesh.name = 'netPosts';
  postsMesh.castShadow = true;
  postsMesh.receiveShadow = true;
  netGroup.add(postsMesh);

  // 2. PlaneGeometry net mesh (width = 10, 40 x 8 segments so x = 0 has an exact vertex column)
  const segX = 40;
  const segY = 8;
  const gridGeo = new THREE.PlaneGeometry(width, 1, segX, segY);
  const gridPos = gridGeo.getAttribute('position');
  const gridUv = gridGeo.getAttribute('uv');
  const gridNormY = new Float32Array(gridPos.count);

  for (let i = 0; i < gridPos.count; i++) {
    const x = gridPos.getX(i);
    const v = gridPos.getY(i) + 0.5; // 0 at bottom, 1 at top
    const h = topAtX(x);
    const y = v * h;
    gridPos.setXYZ(i, x, y, 0);
    gridNormY[i] = v;
    // Physical square tiling: 1 tile (16 cells) = 1.20 m -> 7.5 cm per cell
    gridUv.setXY(i, (x + postX) / 1.2, y / 1.2);
  }
  gridGeo.computeVertexNormals();

  const gridMat = new THREE.MeshLambertMaterial({
    color: 0xffffff,
    map: createNetGridTexture(),
    alphaTest: 0.3,
    side: THREE.DoubleSide,
  });
  const gridMesh = new THREE.Mesh(gridGeo, gridMat);
  gridMesh.name = 'netMesh';
  gridMesh.castShadow = true;
  netGroup.add(gridMesh);

  // 3. White top tape (height 0.07 along full net width, following exact sag from 1.07 to 0.914)
  const tapeGeo = new THREE.BoxGeometry(width, tapeH, 0.024, segX, 1, 1);
  const tapePos = tapeGeo.getAttribute('position');
  const tapeBaseZ = new Float32Array(tapePos.count);
  for (let i = 0; i < tapePos.count; i++) {
    const x = tapePos.getX(i);
    const localY = tapePos.getY(i); // [-0.035, +0.035]
    const h = topAtX(x);
    tapePos.setY(i, h - tapeH * 0.5 + localY);
    tapeBaseZ[i] = tapePos.getZ(i);
  }
  tapeGeo.computeVertexNormals();

  const whiteTapeMat = new THREE.MeshLambertMaterial({ color: HEX.lineWhite });
  const tapeMesh = new THREE.Mesh(tapeGeo, whiteTapeMat);
  tapeMesh.name = 'netTopTape';
  tapeMesh.castShadow = true;
  tapeMesh.receiveShadow = true;
  netGroup.add(tapeMesh);

  // 4. White narrow center strap at x = 0 (y = 0..0.914)
  const strapGeo = new THREE.BoxGeometry(0.045, centerH, 0.028, 1, 6, 1);
  strapGeo.translate(0, centerH * 0.5, 0);
  const strapPos = strapGeo.getAttribute('position');
  const strapBaseZ = new Float32Array(strapPos.count);
  for (let i = 0; i < strapPos.count; i++) strapBaseZ[i] = strapPos.getZ(i);

  const strapMesh = new THREE.Mesh(strapGeo, whiteTapeMat);
  strapMesh.name = 'netCenterStrap';
  strapMesh.receiveShadow = true;
  netGroup.add(strapMesh);

  // Ripple animation state (400 ms damped wave, peak amplitude = 0.06 m * strength)
  const RIPPLE_DURATION = 0.4;
  let rippleElapsed = RIPPLE_DURATION;
  let rippleAmp = 0;
  let activeRipple = false;
  let updatedDirectlyThisTick = false;

  const applyDisplacement = (ampFactor, phase) => {
    for (let i = 0; i < gridPos.count; i++) {
      const x = gridPos.getX(i);
      const v = gridNormY[i];
      const postPin = Math.cos((x / postX) * (Math.PI * 0.5));
      const wave = Math.sin(phase - Math.abs(x) * 0.85);
      const dz = ampFactor * postPin * (0.2 + 0.8 * v) * wave;
      gridPos.setZ(i, dz);
    }
    gridPos.needsUpdate = true;

    for (let i = 0; i < tapePos.count; i++) {
      const x = tapePos.getX(i);
      const postPin = Math.cos((x / postX) * (Math.PI * 0.5));
      const wave = Math.sin(phase - Math.abs(x) * 0.85);
      tapePos.setZ(i, tapeBaseZ[i] + ampFactor * postPin * wave);
    }
    tapePos.needsUpdate = true;

    const centerDz = ampFactor * Math.sin(phase);
    for (let i = 0; i < strapPos.count; i++) {
      const v = strapPos.getY(i) / centerH;
      strapPos.setZ(i, strapBaseZ[i] + centerDz * (0.15 + 0.85 * v));
    }
    strapPos.needsUpdate = true;
  };

  function ripple(strength = 1) {
    const s = Math.max(0, Math.min(1, Number.isFinite(strength) ? strength : 1));
    rippleAmp = 0.06 * s;
    rippleElapsed = 0;
    activeRipple = s > 0;
    if (activeRipple) applyDisplacement(rippleAmp * 0.5, 0.4);
  }

  function stepRipple(dt) {
    if (!activeRipple) return;
    rippleElapsed += Math.max(0, dt);
    if (rippleElapsed >= RIPPLE_DURATION) {
      activeRipple = false;
      applyDisplacement(0, 0);
      return;
    }
    const p = rippleElapsed / RIPPLE_DURATION; // 0..1
    const envelope = (1 - p) * (1 - p);
    const phase = p * Math.PI * 6;
    applyDisplacement(rippleAmp * envelope, phase);
  }

  function update(dt) {
    updatedDirectlyThisTick = true;
    stepRipple(dt);
  }

  function updateFromCourt(dt) {
    if (updatedDirectlyThisTick) {
      updatedDirectlyThisTick = false;
      return;
    }
    stepRipple(dt);
  }

  return { mesh: netGroup, ripple, update, _updateFromCourt: updateFromCourt };
}

/** Build umpire high-chair at (x = -6.2, z = 0) + faceless low-poly umpire character. */
function buildUmpireChair() {
  const group = new THREE.Group();
  group.name = 'umpireChair';
  const cx = -6.2;
  const cz = 0;

  // 1. Grey square-tube frame (0.08 posts, total frame height 2.4, armrests, braces, front ladder)
  const frameGeos = [
    // Back vertical posts reaching y = 2.4
    makeBox(0.08, 2.4, 0.08, cx - 0.24, 1.2, cz - 0.24),
    makeBox(0.08, 2.4, 0.08, cx - 0.24, 1.2, cz + 0.24),
    // Front vertical posts reaching armrest height y = 2.32
    makeBox(0.08, 2.32, 0.08, cx + 0.24, 1.16, cz - 0.24),
    makeBox(0.08, 2.32, 0.08, cx + 0.24, 1.16, cz + 0.24),
    // Armrest bars at y = 2.32
    makeBox(0.56, 0.06, 0.07, cx, 2.32, cz - 0.24),
    makeBox(0.56, 0.06, 0.07, cx, 2.32, cz + 0.24),
    // Seat support frame at y = 2.04
    makeBox(0.54, 0.06, 0.06, cx, 2.04, cz - 0.22),
    makeBox(0.54, 0.06, 0.06, cx, 2.04, cz + 0.22),
    makeBox(0.06, 0.06, 0.52, cx - 0.22, 2.04, cz),
    makeBox(0.06, 0.06, 0.52, cx + 0.22, 2.04, cz),
    // Lower structural cross-braces at y = 0.85 and y = 1.50
    makeBox(0.52, 0.05, 0.05, cx, 0.85, cz - 0.24),
    makeBox(0.52, 0.05, 0.05, cx, 0.85, cz + 0.24),
    makeBox(0.05, 0.05, 0.52, cx - 0.24, 0.85, cz),
    makeBox(0.52, 0.05, 0.05, cx, 1.50, cz - 0.24),
    makeBox(0.52, 0.05, 0.05, cx, 1.50, cz + 0.24),
    makeBox(0.05, 0.05, 0.52, cx - 0.24, 1.50, cz),
    // Footrest bar at y = 1.66
    makeBox(0.08, 0.05, 0.52, cx + 0.34, 1.66, cz),
  ];

  // Angled small ladder on the court-facing (+X) side
  for (const sideZ of [-0.20, 0.20]) {
    const rail = new THREE.BoxGeometry(0.05, 2.08, 0.05);
    rail.rotateZ(0.22);
    rail.translate(cx + 0.46, 1.02, cz + sideZ);
    frameGeos.push(rail);
  }
  for (let step = 1; step <= 5; step++) {
    const sy = step * 0.34;
    const sx = cx + 0.66 - step * 0.075;
    frameGeos.push(makeBox(0.07, 0.04, 0.42, sx, sy, cz));
  }

  const frameMesh = new THREE.Mesh(
    mergeGeometries(frameGeos),
    new THREE.MeshStandardMaterial({ color: HEX.frameGrey, roughness: 0.6, metalness: 0.2 }),
  );
  frameMesh.name = 'umpireChairFrame';
  frameMesh.castShadow = true;
  frameMesh.receiveShadow = true;
  group.add(frameMesh);

  // 2. Wooden seat (0.5 x 0.5 at y = 2.1, #a6713a) + wooden backrest
  const woodGeos = [
    makeBox(0.5, 0.07, 0.5, cx, 2.1, cz),
    makeBox(0.07, 0.36, 0.48, cx - 0.23, 2.34, cz),
    makeBox(0.24, 0.03, 0.16, cx + 0.14, 2.36, cz + 0.24),
  ];
  const woodMesh = new THREE.Mesh(
    mergeGeometries(woodGeos),
    new THREE.MeshStandardMaterial({ color: HEX.woodBrown, roughness: 0.78, metalness: 0.05 }),
  );
  woodMesh.name = 'umpireChairWood';
  woodMesh.castShadow = true;
  woodMesh.receiveShadow = true;
  group.add(woodMesh);

  // 3. Faceless Umpire Character (seated facing +X; plain skin sphere head with NO facial features)
  const headGeo = new THREE.SphereGeometry(0.14, 14, 12);
  headGeo.translate(cx - 0.02, 2.78, cz);
  const leftArm = makeBox(0.24, 0.08, 0.08, cx + 0.08, 2.38, cz - 0.22);
  const rightArm = makeBox(0.24, 0.08, 0.08, cx + 0.08, 2.38, cz + 0.22);
  const skinMesh = new THREE.Mesh(
    mergeGeometries([headGeo, leftArm, rightArm]),
    new THREE.MeshLambertMaterial({ color: HEX.umpireSkin }),
  );
  skinMesh.name = 'umpireSkin';
  skinMesh.castShadow = true;
  group.add(skinMesh);

  const torso = makeBox(0.26, 0.44, 0.34, cx - 0.04, 2.42, cz);
  const leftSleeve = makeBox(0.11, 0.16, 0.11, cx - 0.02, 2.48, cz - 0.21);
  const rightSleeve = makeBox(0.11, 0.16, 0.11, cx - 0.02, 2.48, cz + 0.21);
  const shirtMesh = new THREE.Mesh(
    mergeGeometries([torso, leftSleeve, rightSleeve]),
    new THREE.MeshLambertMaterial({ color: HEX.umpireShirt }),
  );
  shirtMesh.name = 'umpireShirt';
  shirtMesh.castShadow = true;
  group.add(shirtMesh);

  // Sun cap sitting cleanly on top of the head (above y = 2.86, never touching face area)
  const capCrown = new THREE.CylinderGeometry(0.135, 0.145, 0.08, 12);
  capCrown.translate(cx - 0.02, 2.89, cz);
  const capBrim = makeBox(0.16, 0.025, 0.22, cx + 0.09, 2.86, cz);
  const capMesh = new THREE.Mesh(
    mergeGeometries([capCrown, capBrim]),
    new THREE.MeshLambertMaterial({ color: HEX.umpireCap }),
  );
  capMesh.name = 'umpireCap';
  capMesh.castShadow = true;
  group.add(capMesh);

  // Seated legs & shoes
  const pantsGeos = [
    makeBox(0.34, 0.13, 0.14, cx + 0.11, 2.19, cz - 0.10),
    makeBox(0.34, 0.13, 0.14, cx + 0.11, 2.19, cz + 0.10),
    makeBox(0.13, 0.42, 0.13, cx + 0.27, 1.94, cz - 0.10),
    makeBox(0.13, 0.42, 0.13, cx + 0.27, 1.94, cz + 0.10),
    makeBox(0.19, 0.08, 0.13, cx + 0.31, 1.71, cz - 0.10),
    makeBox(0.19, 0.08, 0.13, cx + 0.31, 1.71, cz + 0.10),
  ];
  const pantsMesh = new THREE.Mesh(
    mergeGeometries(pantsGeos),
    new THREE.MeshLambertMaterial({ color: HEX.umpirePants }),
  );
  pantsMesh.name = 'umpirePants';
  pantsMesh.castShadow = true;
  group.add(pantsMesh);

  return group;
}

/** Create CanvasTexture banner reading "TENIS GERAK" for the opponent back fence. */
function createMainBannerTexture() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 192;
  const ctx = c.getContext('2d');

  // Deep royal blue backdrop with sunny yellow kid-friendly border
  ctx.fillStyle = '#1b4d89';
  ctx.fillRect(0, 0, c.width, c.height);

  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 14;
  ctx.strokeRect(12, 12, c.width - 24, c.height - 24);

  // Decorative tennis ball circles on left and right
  ctx.fillStyle = '#d9f24a';
  for (const bx of [92, c.width - 92]) {
    ctx.beginPath();
    ctx.arc(bx, c.height * 0.5, 34, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 84px "Trebuchet MS", "Arial Rounded MT Bold", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('TENIS GERAK', c.width * 0.5, c.height * 0.53);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Build 1.2 m perimeter fence (#2a6b45) at x = +-9.2, z = +-17.7 (posts ~every 2 m + panels + banners). */
function buildFence() {
  const group = new THREE.Group();
  group.name = 'fence';

  const fenceH = 1.2;
  const fenceGeos = [];

  // Opponent (-Z) and Player (+Z) back fences along x in [-9.2, +9.2] (18.4 m -> 10 spans of 1.84 m)
  const spansX = 10;
  const stepX = (RUNOFF_X * 2) / spansX;
  for (const fz of [-RUNOFF_Z, RUNOFF_Z]) {
    for (let i = 0; i <= spansX; i++) {
      const px = -RUNOFF_X + i * stepX;
      fenceGeos.push(makeBox(0.11, fenceH + 0.04, 0.11, px, (fenceH + 0.04) * 0.5, fz));
    }
    // Top rail, bottom rail, and solid infill panel
    fenceGeos.push(makeBox(RUNOFF_X * 2, 0.07, 0.08, 0, fenceH - 0.035, fz));
    fenceGeos.push(makeBox(RUNOFF_X * 2, 0.07, 0.08, 0, 0.08, fz));
    fenceGeos.push(makeBox(RUNOFF_X * 2, fenceH - 0.15, 0.045, 0, 0.60, fz));
  }

  // Left (-X) and Right (+X) side fences along z in [-17.7, +17.7] (35.4 m -> 18 spans of 1.967 m)
  const spansZ = 18;
  const stepZ = (RUNOFF_Z * 2) / spansZ;
  for (const fx of [-RUNOFF_X, RUNOFF_X]) {
    for (let i = 1; i < spansZ; i++) {
      const pz = -RUNOFF_Z + i * stepZ;
      fenceGeos.push(makeBox(0.11, fenceH + 0.04, 0.11, fx, (fenceH + 0.04) * 0.5, pz));
    }
    fenceGeos.push(makeBox(0.08, 0.07, RUNOFF_Z * 2, fx, fenceH - 0.035, 0));
    fenceGeos.push(makeBox(0.08, 0.07, RUNOFF_Z * 2, fx, 0.08, 0));
    fenceGeos.push(makeBox(0.045, fenceH - 0.15, RUNOFF_Z * 2, fx, 0.60, 0));
  }

  const fenceMesh = new THREE.Mesh(
    mergeGeometries(fenceGeos),
    new THREE.MeshLambertMaterial({ color: HEX.fenceGreen }),
  );
  fenceMesh.name = 'perimeterFence';
  fenceMesh.castShadow = true;
  fenceMesh.receiveShadow = true;
  group.add(fenceMesh);

  // Main "TENIS GERAK" banner centered on opponent back fence facing +Z
  const mainBannerGeo = new THREE.PlaneGeometry(5.6, 0.88);
  const mainBannerMat = new THREE.MeshLambertMaterial({ map: createMainBannerTexture() });
  const mainBanner = new THREE.Mesh(mainBannerGeo, mainBannerMat);
  mainBanner.name = 'mainBanner';
  mainBanner.position.set(0, 0.62, -RUNOFF_Z + 0.07);
  group.add(mainBanner);

  // Cheerful colorful geometric banners on back & side fences (1 single InstancedMesh draw call)
  const bannerSpecs = [
    { pos: [-5.8, 0.62, -RUNOFF_Z + 0.07], rotY: 0, colorIdx: 0 },
    { pos: [5.8, 0.62, -RUNOFF_Z + 0.07], rotY: 0, colorIdx: 1 },
    { pos: [-RUNOFF_X + 0.07, 0.62, -10.5], rotY: Math.PI * 0.5, colorIdx: 2 },
    { pos: [-RUNOFF_X + 0.07, 0.62, -4.0], rotY: Math.PI * 0.5, colorIdx: 3 },
    { pos: [-RUNOFF_X + 0.07, 0.62, 4.0], rotY: Math.PI * 0.5, colorIdx: 1 },
    { pos: [-RUNOFF_X + 0.07, 0.62, 10.5], rotY: Math.PI * 0.5, colorIdx: 0 },
    { pos: [RUNOFF_X - 0.07, 0.62, -10.5], rotY: -Math.PI * 0.5, colorIdx: 1 },
    { pos: [RUNOFF_X - 0.07, 0.62, -4.0], rotY: -Math.PI * 0.5, colorIdx: 2 },
    { pos: [RUNOFF_X - 0.07, 0.62, 4.0], rotY: -Math.PI * 0.5, colorIdx: 0 },
    { pos: [RUNOFF_X - 0.07, 0.62, 10.5], rotY: -Math.PI * 0.5, colorIdx: 3 },
  ];

  const sideBannerGeo = new THREE.PlaneGeometry(3.1, 0.78);
  const sideBannerMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const sideBanners = new THREE.InstancedMesh(sideBannerGeo, sideBannerMat, bannerSpecs.length);
  sideBanners.name = 'colorBanners';
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  for (let i = 0; i < bannerSpecs.length; i++) {
    const s = bannerSpecs[i];
    dummy.position.set(s.pos[0], s.pos[1], s.pos[2]);
    dummy.rotation.set(0, s.rotY, 0);
    dummy.updateMatrix();
    sideBanners.setMatrixAt(i, dummy.matrix);
    sideBanners.setColorAt(i, col.setHex(BANNER_COLORS[s.colorIdx]));
  }
  sideBanners.instanceMatrix.needsUpdate = true;
  if (sideBanners.instanceColor) sideBanners.instanceColor.needsUpdate = true;
  group.add(sideBanners);

  return group;
}

/** Build 3-tier bleachers (right x = +11..+16, back z = -20..-26), pastel spectators, and waving flags. */
function buildStandsAndCrowd() {
  const group = new THREE.Group();
  group.name = 'standsGroup';

  const lightGeos = []; // #b9c3cf seating decks
  const darkGeos = [];  // #8896a8 structural risers & walls
  const spectatorSeats = [];
  const rng = createRng(771234);

  // A. Opponent back bleachers: z in [-26, -20], x in [-10.2, +10.2] (3 tiers facing +Z)
  const backW = 20.4;
  for (let t = 0; t < 3; t++) {
    const zFront = -20.0 - t * 2.0;
    const zCenter = zFront - 1.0;
    const h = (t + 1) * 1.0;
    // Structural dark riser block + light concrete top deck slab
    darkGeos.push(makeBox(backW, h - 0.14, 2.0, 0, (h - 0.14) * 0.5, zCenter));
    lightGeos.push(makeBox(backW + 0.08, 0.14, 2.02, 0, h - 0.07, zCenter));

    // Populate spectator slots along this tier
    for (let x = -9.2; x <= 9.21; x += 0.76) {
      if (rng() < 0.72) {
        spectatorSeats.push({
          x: x + (rng() - 0.5) * 0.14,
          y: h + 0.30,
          z: zCenter + 0.12 + (rng() - 0.5) * 0.18,
          rotY: 0,
          phase: rng() * Math.PI * 2,
          speed: 1.8 + rng() * 1.6,
          colorHex: PASTEL_PALETTE[Math.floor(rng() * PASTEL_PALETTE.length)],
        });
      }
    }
  }
  // Low back parapet on opponent bleachers
  darkGeos.push(makeBox(backW + 0.08, 0.65, 0.25, 0, 3.325, -25.88));

  // B. Right-side bleachers: x in [+11, +16], z in [-15.5, +15.5] (3 tiers facing -X)
  const rightLen = 31.0;
  const tierDepthX = 5.0 / 3;
  for (let t = 0; t < 3; t++) {
    const xFront = 11.0 + t * tierDepthX;
    const xCenter = xFront + tierDepthX * 0.5;
    const h = (t + 1) * 0.92;
    darkGeos.push(makeBox(tierDepthX, h - 0.14, rightLen, xCenter, (h - 0.14) * 0.5, 0));
    lightGeos.push(makeBox(tierDepthX + 0.03, 0.14, rightLen + 0.08, xCenter, h - 0.07, 0));

    for (let z = -14.4; z <= 14.41; z += 0.82) {
      if (rng() < 0.68) {
        spectatorSeats.push({
          x: xCenter - 0.10 + (rng() - 0.5) * 0.16,
          y: h + 0.30,
          z: z + (rng() - 0.5) * 0.15,
          rotY: -Math.PI * 0.5,
          phase: rng() * Math.PI * 2,
          speed: 1.8 + rng() * 1.6,
          colorHex: PASTEL_PALETTE[Math.floor(rng() * PASTEL_PALETTE.length)],
        });
      }
    }
  }
  darkGeos.push(makeBox(0.24, 0.60, rightLen + 0.08, 15.88, 3.06, 0));

  const lightMesh = new THREE.Mesh(
    mergeGeometries(lightGeos),
    new THREE.MeshLambertMaterial({ color: HEX.standLight }),
  );
  lightMesh.name = 'standsDecks';
  lightMesh.castShadow = true;
  lightMesh.receiveShadow = true;
  group.add(lightMesh);

  const darkMesh = new THREE.Mesh(
    mergeGeometries(darkGeos),
    new THREE.MeshLambertMaterial({ color: HEX.standDark }),
  );
  darkMesh.name = 'standsRisers';
  darkMesh.castShadow = true;
  darkMesh.receiveShadow = true;
  group.add(darkMesh);

  // C. Instanced spectators (exact spec: 0.35 x 0.6 x 0.3 box, 6-color pastel palette, faceless)
  const specGeo = mergeGeometries([new THREE.CylinderGeometry(0.13, 0.2, 0.42, 8).translate(0, -0.05, 0), makeBox(0.34, 0.14, 0.42, 0, -0.23, 0.12), makeBox(0.1, 0.34, 0.12, -0.21, -0.03, 0.05), makeBox(0.1, 0.34, 0.12, 0.21, -0.03, 0.05)]); // badan duduk
  const specMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const spectators = new THREE.InstancedMesh(specGeo, specMat, spectatorSeats.length);
  spectators.name = 'spectators';
  spectators.castShadow = true;
  spectators.receiveShadow = true;

  // kepala polos dan rambut mengikuti gerak badan
  const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.14, 10, 8).translate(0, 0.32, 0), new THREE.MeshLambertMaterial({ color: 0xffffff }), spectatorSeats.length);
  const hairs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.155, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5).rotateX(-0.45).translate(0, 0.335, -0.012), new THREE.MeshLambertMaterial({ color: 0xffffff }), spectatorSeats.length);
  const SKIN = [0xf2c199, 0xd99a66, 0xa86b42, 0x7d4c2e], HAIR = [0x2b1d18, 0x4a2f20, 0xf5f7fa, 0xffd166, 0x24476b];
  group.add(heads, hairs);

  const col = new THREE.Color();
  const dummy = new THREE.Object3D();
  for (let i = 0; i < spectatorSeats.length; i++) {
    const s = spectatorSeats[i];
    dummy.position.set(s.x, s.y, s.z);
    dummy.rotation.set(0, s.rotY, 0);
    dummy.updateMatrix();
    spectators.setMatrixAt(i, dummy.matrix);
    spectators.setColorAt(i, col.setHex(s.colorHex));
    heads.setMatrixAt(i, dummy.matrix); hairs.setMatrixAt(i, dummy.matrix); heads.setColorAt(i, col.setHex(SKIN[(i * 7) % 4])); hairs.setColorAt(i, col.setHex(HAIR[(i * 11) % 5]));
  }
  spectators.instanceMatrix.needsUpdate = true;
  if (spectators.instanceColor) spectators.instanceColor.needsUpdate = true;
  group.add(spectators);

  // D. Decorative stadium flags along top of stands (animated gentle wave in update)
  const flagAnchors = [
    { x: -8.5, y: 3.65, z: -25.88, color: 0xff6b6b, phase: 0.0 },
    { x: -3.0, y: 3.65, z: -25.88, color: 0xffd166, phase: 1.2 },
    { x: 3.0, y: 3.65, z: -25.88, color: 0x4ecdc4, phase: 2.4 },
    { x: 8.5, y: 3.65, z: -25.88, color: 0xff9f43, phase: 3.6 },
    { x: 15.88, y: 3.36, z: -11.0, color: 0xff6b6b, phase: 0.8 },
    { x: 15.88, y: 3.36, z: 0.0, color: 0xffd166, phase: 2.0 },
    { x: 15.88, y: 3.36, z: 11.0, color: 0x4ecdc4, phase: 3.2 },
  ];

  const poleGeos = flagAnchors.map((f) => {
    const p = new THREE.CylinderGeometry(0.03, 0.03, 1.5, 6);
    p.translate(f.x, f.y + 0.75, f.z);
    return p;
  });
  const polesMesh = new THREE.Mesh(
    mergeGeometries(poleGeos),
    new THREE.MeshLambertMaterial({ color: HEX.lineWhite }),
  );
  polesMesh.name = 'flagPoles';
  group.add(polesMesh);

  // Flag cloth anchored at pole edge (x in [0..0.85]) so rotating Y waves from the pole
  const clothGeo = new THREE.BoxGeometry(0.85, 0.46, 0.03);
  clothGeo.translate(0.44, 0, 0);
  const flagsMesh = new THREE.InstancedMesh(
    clothGeo,
    new THREE.MeshLambertMaterial({ color: 0xffffff }),
    flagAnchors.length,
  );
  flagsMesh.name = 'flags';
  for (let i = 0; i < flagAnchors.length; i++) {
    const f = flagAnchors[i];
    dummy.position.set(f.x, f.y + 1.22, f.z);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    flagsMesh.setMatrixAt(i, dummy.matrix);
    flagsMesh.setColorAt(i, col.setHex(f.color));
  }
  flagsMesh.instanceMatrix.needsUpdate = true;
  if (flagsMesh.instanceColor) flagsMesh.instanceColor.needsUpdate = true;
  group.add(flagsMesh);

  function updateCrowd(elapsed) {
    for (let i = 0; i < spectatorSeats.length; i++) {
      const s = spectatorSeats[i];
      const wave = Math.sin(elapsed * s.speed + s.phase);
      const bob = Math.max(0, wave) * 0.045;
      const sway = Math.sin(elapsed * s.speed * 0.65 + s.phase) * 0.06;
      dummy.position.set(s.x, s.y + bob, s.z);
      dummy.rotation.set(0, s.rotY, sway);
      dummy.updateMatrix();
      spectators.setMatrixAt(i, dummy.matrix); heads.setMatrixAt(i, dummy.matrix); hairs.setMatrixAt(i, dummy.matrix);
    }
    spectators.instanceMatrix.needsUpdate = heads.instanceMatrix.needsUpdate = hairs.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < flagAnchors.length; i++) {
      const f = flagAnchors[i];
      const flutter = Math.sin(elapsed * 2.8 + f.phase) * 0.28;
      dummy.position.set(f.x, f.y + 1.22, f.z);
      dummy.rotation.set(0, flutter, Math.sin(elapsed * 1.9 + f.phase) * 0.05);
      dummy.updateMatrix();
      flagsMesh.setMatrixAt(i, dummy.matrix);
    }
    flagsMesh.instanceMatrix.needsUpdate = true;
  }

  return { group, updateCrowd };
}

/** Build BackSide gradient sky dome (#7ec8ff horizon -> #cfeaff upper sky -> #ffffff) + 5 drifting clouds. */
function buildSkyAndClouds() {
  const group = new THREE.Group();
  group.name = 'skyGroup';

  const skyGeo = new THREE.SphereGeometry(170, 24, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uHorizon: { value: new THREE.Color(HEX.horizonSky) },
      uUpper: { value: new THREE.Color(HEX.fogSky) },
      uZenith: { value: new THREE.Color(0xffffff) },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uHorizon;
      uniform vec3 uUpper;
      uniform vec3 uZenith;
      varying vec3 vWorldDir;
      void main() {
        float h = clamp(normalize(vWorldDir).y, 0.0, 1.0);
        // Smooth transition visible in broadcast view (h = 0..0.25) and overhead up to zenith
        float t1 = smoothstep(0.01, 0.24, h);
        float t2 = smoothstep(0.24, 0.85, h);
        vec3 col = mix(uHorizon, uUpper, t1);
        col = mix(col, uZenith, t2 * 0.7);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.name = 'skyDome';
  group.add(skyDome);

  // 5 low-poly white clouds (merged puff spheres per cloud, fog: false so they stay bright #ffffff)
  const cloudMat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0xbfd6ea, emissiveIntensity: 0.45, fog: false });
  const cloudConfigs = [
    { baseX: -19, y: 12.5, z: -56, scale: 1.25, speed: 0.55 },
    { baseX: -3, y: 14.2, z: -66, scale: 1.45, speed: 0.40 },
    { baseX: 16, y: 12.0, z: -52, scale: 1.15, speed: 0.62 },
    { baseX: 30, y: 15.5, z: -72, scale: 1.35, speed: 0.46 },
    { baseX: -34, y: 14.8, z: -62, scale: 1.20, speed: 0.50 },
  ];
  const puffLayout = [
    [0, 0, 0, 2.2],
    [-1.9, -0.25, 0.2, 1.65],
    [1.95, -0.2, -0.15, 1.75],
    [-0.85, 0.75, -0.2, 1.55],
    [0.95, 0.65, 0.25, 1.5],
  ];

  const clouds = cloudConfigs.map((cfg, idx) => {
    const puffs = puffLayout.map(([px, py, pz, r]) => {
      const s = new THREE.IcosahedronGeometry(r * cfg.scale, 1);
      s.scale(1.25, 0.78, 0.88);
      s.translate(px * cfg.scale, py * cfg.scale, pz * cfg.scale);
      return s;
    });
    const m = new THREE.Mesh(mergeGeometries(puffs), cloudMat);
    m.name = `cloud_${idx}`;
    m.position.set(cfg.baseX, cfg.y, cfg.z);
    group.add(m);
    return { mesh: m, ...cfg };
  });

  const SPAN = 110; // wraps smoothly between -55 and +55
  function updateClouds(elapsed) {
    for (let i = 0; i < clouds.length; i++) {
      const c = clouds[i];
      const raw = c.baseX + elapsed * c.speed;
      const wrapped = ((((raw + SPAN * 0.5) % SPAN) + SPAN) % SPAN) - SPAN * 0.5;
      c.mesh.position.x = wrapped;
    }
  }

  return { group, updateClouds };
}

/** Shared radial gradient material for soft circular blob shadows (alpha 0.35 center -> 0 edge). */
function getBlobShadowMaterial() {
  if (sharedBlobMaterial) return sharedBlobMaterial;
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size * 0.5, size * 0.5, 0, size * 0.5, size * 0.5, size * 0.5);
  g.addColorStop(0.0, 'rgba(0, 0, 0, 0.35)');
  g.addColorStop(0.55, 'rgba(0, 0, 0, 0.18)');
  g.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(c);
  sharedBlobMaterial = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  return sharedBlobMaterial;
}

/**
 * Fit broadcast camera for any aspect ratio (16:9, 4:3, 9:16 portrait) so that:
 * 1) Doubles court width (+-5.6 m) fits horizontally with >= 6% margin, and
 * 2) Both player baseline (z = +11.885) and opponent baseline (z = -11.885) stay clearly on-screen.
 * Deterministic and idempotent from CAMERA in constants.js.
 */
export function fitCamera(camera, aspect = camera.aspect || 16 / 9) {
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 16 / 9;
  camera.aspect = safeAspect;

  // Modest FOV boost on portrait aspects (capped so perspective never looks fish-eyed)
  const narrow = safeAspect < 1 ? Math.min(1, (1 - safeAspect) / 0.45) : 0;
  camera.fov = Math.min(62, CAMERA.fov + narrow * 8);

  const basePos = new THREE.Vector3(CAMERA.pos[0], CAMERA.pos[1], CAMERA.pos[2]);
  const look = new THREE.Vector3(CAMERA.look[0], CAMERA.look[1], CAMERA.look[2]);
  const rayOffset = basePos.clone().sub(look);

  const halfWWithMargin = 5.6 * 1.06; // +-5.6 m plus 6% margin
  const hl = COURT.halfL;             // 11.885 m
  const mustFitPoints = [
    new THREE.Vector3(halfWWithMargin, 0, hl),
    new THREE.Vector3(halfWWithMargin, 0, 0),
    new THREE.Vector3(halfWWithMargin, 0, -hl),
    new THREE.Vector3(0, 0, hl),
    new THREE.Vector3(0, 1.9, -hl),
  ];

  const projected = new THREE.Vector3();
  const fitsAtScale = (scale) => {
    camera.position.copy(look).addScaledVector(rayOffset, scale);
    camera.lookAt(look);
    camera.updateMatrixWorld();
    camera.updateProjectionMatrix();
    for (let i = 0; i < mustFitPoints.length; i++) {
      projected.copy(mustFitPoints[i]).project(camera);
      if (Math.abs(projected.x) > 1.0) return false;
      if (projected.y < -0.88 || projected.y > 0.88) return false;
    }
    return true;
  };

  if (!fitsAtScale(1.0)) {
    let lo = 1.0;
    let hi = 4.0;
    for (let iter = 0; iter < 24; iter++) {
      const mid = (lo + hi) * 0.5;
      if (fitsAtScale(mid)) hi = mid;
      else lo = mid;
    }
    fitsAtScale(hi);
  }
  return camera;
}

/** Create the full 3D tennis court, stadium environment, lighting, camera, and blob shadow factory. */
export function createCourt() {
  const group = new THREE.Group();
  group.name = 'courtEnvironment';

  group.add(buildFloor());
  group.add(buildCourtLines());

  const netApi = buildNet();
  group.add(netApi.mesh);

  group.add(buildUmpireChair());
  group.add(buildFence());

  const stands = buildStandsAndCrowd();
  group.add(stands.group);

  const sky = buildSkyAndClouds();
  group.add(sky.group);

  function setupLights(scene) {
    scene.fog = new THREE.Fog(HEX.fogSky, 50, 140);

    const hemi = new THREE.HemisphereLight(0xeaf5ff, 0x9fc79a, 2.1);
    hemi.name = 'courtHemiLight';
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xffefcf, 2.5);
    sun.name = 'courtSunLight';
    sun.position.set(8, 18, 10);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -16;
    sun.shadow.camera.right = 16;
    sun.shadow.camera.top = 26;
    sun.shadow.camera.bottom = -26;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 60;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.02;
    sun.target.position.set(0, 0, 0);
    scene.add(sun, sun.target);

    return { hemi, sun };
  }

  function setupCamera(camera) {
    camera.fov = CAMERA.fov;
    camera.position.set(CAMERA.pos[0], CAMERA.pos[1], CAMERA.pos[2]);
    camera.lookAt(CAMERA.look[0], CAMERA.look[1], CAMERA.look[2]);
    camera.updateProjectionMatrix();
    fitCamera(camera, camera.aspect || 16 / 9);
    return camera;
  }

  let elapsed = 0;
  function update(dt) {
    const safeDt = Number.isFinite(dt) ? dt : 0;
    elapsed += safeDt;
    stands.updateCrowd(elapsed);
    sky.updateClouds(elapsed);
    netApi._updateFromCourt(safeDt);
  }

  function blobShadow(radius = 0.4) {
    const geo = new THREE.CircleGeometry(radius, 24);
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, getBlobShadowMaterial());
    mesh.name = 'blobShadow';
    mesh.position.y = 0.01;
    mesh.renderOrder = 2;
    return mesh;
  }

  return {
    group,
    net: {
      mesh: netApi.mesh,
      ripple: netApi.ripple,
      update: netApi.update,
    },
    setupLights,
    setupCamera,
    update,
    blobShadow,
  };
}
