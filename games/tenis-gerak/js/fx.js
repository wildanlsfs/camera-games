import * as THREE from 'three';

const DUST_POOL_SIZE = 34;
const STAR_POOL_SIZE = 30; // DUST_POOL_SIZE + STAR_POOL_SIZE = 64 max particles
const POPUP_POOL_SIZE = 6;

const DUST_DURATION = 0.45; // 450 ms
const STAR_DURATION = 0.6;  // 600 ms
const POPUP_DURATION = 0.8; // 800 ms
const RING_PERIOD = 0.5;    // 500 ms
const RANGE_PULSE_DUR = 0.2; // 200 ms

const BASE_RANGE_COLOR = new THREE.Color(0x3aa0ff);
const PULSE_RANGE_COLOR = new THREE.Color(0xc8ecff);
const TMP_COLOR = new THREE.Color();

// Precomputed 10-direction Fibonacci sphere for smash star bursts
const FIB_DIRS = (() => {
  const dirs = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < 10; i++) {
    const y = 1 - (i / 9) * 1.65; // keep slightly upward-biased (-0.65 .. +1.0)
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = golden * i;
    dirs.push(Math.cos(theta) * r, y, Math.sin(theta) * r);
  }
  return dirs;
})();

let sharedFxGeos = null;

function getSharedFxGeos() {
  if (sharedFxGeos) return sharedFxGeos;

  const dustGeo = new THREE.SphereGeometry(0.055, 10, 8);

  // 5-pointed star ShapeGeometry (unit diameter 1.0 m so scale 0.15->0.35 = 15->35 cm)
  const starShape = new THREE.Shape();
  const outerR = 0.5;
  const innerR = 0.21;
  for (let i = 0; i < 10; i++) {
    const a = Math.PI * 0.5 + (i * Math.PI) / 5;
    const rad = i % 2 === 0 ? outerR : innerR;
    const px = Math.cos(a) * rad;
    const py = Math.sin(a) * rad;
    if (i === 0) starShape.moveTo(px, py);
    else starShape.lineTo(px, py);
  }
  starShape.closePath();
  const starGeo = new THREE.ShapeGeometry(starShape);

  const sweetOuterGeo = new THREE.RingGeometry(0.35, 0.45, 40);
  sweetOuterGeo.rotateX(-Math.PI / 2);

  const sweetInnerGeo = new THREE.RingGeometry(0.285, 0.32, 40);
  sweetInnerGeo.rotateX(-Math.PI / 2);

  sharedFxGeos = {
    dustGeo,
    starGeo,
    sweetOuterGeo,
    sweetInnerGeo,
  };
  return sharedFxGeos;
}

function createDashedRangeGeometry(initialRadius) {
  const dashes = 24;
  const slices = dashes * 2; // 24 filled segments alternating with 24 empty gaps
  const subPerSlice = 2;
  const thetaSegs = slices * subPerSlice;
  const innerR = Math.max(0.04, initialRadius - 0.04);
  const outerR = Math.max(0.08, initialRadius);

  const geo = new THREE.RingGeometry(innerR, outerR, thetaSegs, 1);
  geo.rotateX(-Math.PI / 2);

  // Filter index buffer once so only alternating segments are drawn
  const srcIdx = geo.getIndex().array;
  const kept = [];
  for (let s = 0; s < slices; s += 2) {
    const startQuad = s * subPerSlice;
    for (let q = 0; q < subPerSlice; q++) {
      const base = (startQuad + q) * 6;
      for (let k = 0; k < 6; k++) kept.push(srcIdx[base + k]);
    }
  }
  geo.setIndex(kept);

  const ringCount = thetaSegs + 1;
  const cosTable = new Float32Array(ringCount);
  const sinTable = new Float32Array(ringCount);
  for (let i = 0; i < ringCount; i++) {
    const a = (i / thetaSegs) * Math.PI * 2;
    cosTable[i] = Math.cos(a);
    sinTable[i] = Math.sin(a);
  }

  function updateRadius(r) {
    const ir = Math.max(0.04, r - 0.04);
    const or = Math.max(0.08, r);
    const pos = geo.attributes.position;
    const arr = pos.array;
    for (let i = 0; i < ringCount; i++) {
      const c = cosTable[i];
      const s = sinTable[i];
      const i0 = i * 3;
      arr[i0] = ir * c;
      arr[i0 + 1] = 0;
      arr[i0 + 2] = -ir * s;

      const i1 = (ringCount + i) * 3;
      arr[i1] = or * c;
      arr[i1 + 1] = 0;
      arr[i1 + 2] = -or * s;
    }
    pos.needsUpdate = true;
  }

  return { geo, updateRadius };
}

function toCssColor(color) {
  if (typeof color === 'number') {
    return '#' + TMP_COLOR.setHex(color).getHexString();
  }
  return color || '#ffd23a';
}

function drawPopupCanvas(slot, text, color) {
  if (!slot.ctx) return;
  const { canvas, ctx } = slot;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const label = String(text ?? '');
  if (!label) return;

  ctx.save();
  ctx.font = '900 86px "Arial Rounded MT Bold", "Nunito", "Trebuchet MS", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const measured = ctx.measureText(label).width;
  const maxW = w - 48;
  const sx = measured > maxW ? maxW / measured : 1;
  ctx.translate(w * 0.5, h * 0.52);
  ctx.scale(sx, 1);

  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;

  // Drop shadow
  ctx.lineWidth = 18;
  ctx.strokeStyle = 'rgba(10, 20, 36, 0.45)';
  ctx.strokeText(label, 0, 6);

  // Crisp dark cartoon outline
  ctx.strokeStyle = '#132238';
  ctx.strokeText(label, 0, 0);

  // Vibrant fill
  ctx.fillStyle = toCssColor(color);
  ctx.fillText(label, 0, 0);
  ctx.restore();

  slot.texture.needsUpdate = true;
}

/**
 * Create pooled visual effects manager (max 64 particles, zero per-frame allocations).
 * @param {THREE.Scene | THREE.Object3D} scene
 */
export function createFx(scene) {
  const geos = getSharedFxGeos();
  const root = new THREE.Group();
  root.name = 'fxRoot';
  if (scene && typeof scene.add === 'function') {
    scene.add(root);
  }

  // Deterministic Mulberry32 PRNG so ?t=<seconds> snapshots are 100% reproducible
  let rngState = 0x6d2b79f5;
  function nextRand() {
    rngState = (rngState + 0x6d2b79f5) | 0;
    let t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  // Preallocated dust particle pool (34 slots)
  const dustPool = new Array(DUST_POOL_SIZE);
  for (let i = 0; i < DUST_POOL_SIZE; i++) {
    const mat = new THREE.MeshStandardMaterial({
      color: 0xe8dcc0,
      emissive: 0x3b3529,
      emissiveIntensity: 0.35,
      roughness: 0.85,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geos.dustGeo, mat);
    mesh.visible = false;
    mesh.renderOrder = 3;
    root.add(mesh);
    dustPool[i] = {
      active: false,
      age: 0,
      x0: 0,
      z0: 0,
      dirX: 0,
      dirZ: 0,
      maxR: 0.3,
      maxH: 0.25,
      baseScale: 1,
      mesh,
      mat,
    };
  }

  // Preallocated smash star particle pool (30 slots -> total 64 particles)
  const starPool = new Array(STAR_POOL_SIZE);
  for (let i = 0; i < STAR_POOL_SIZE; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: i % 2 === 0 ? 0xffd23a : 0xffffff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geos.starGeo, mat);
    mesh.visible = false;
    mesh.renderOrder = 4;
    root.add(mesh);
    starPool[i] = {
      active: false,
      age: 0,
      x0: 0,
      y0: 0,
      z0: 0,
      dx: 0,
      dy: 0,
      dz: 0,
      dist: 0.7,
      rot0: 0,
      rotVel: 5,
      tiltX: 0,
      tiltY: 0,
      mesh,
      mat,
    };
  }

  // Preallocated popup canvas sprite pool (6 slots)
  const popupPool = new Array(POPUP_POOL_SIZE);
  for (let i = 0; i < POPUP_POOL_SIZE; i++) {
    let canvas = null;
    let ctx = null;
    let texture = null;
    if (typeof document !== 'undefined') {
      canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 160;
      ctx = canvas.getContext('2d');
      texture = new THREE.CanvasTexture(canvas);
    } else {
      texture = new THREE.DataTexture(new Uint8Array([255, 210, 58, 255]), 1, 1);
      texture.needsUpdate = true;
    }

    const mat = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      opacity: 0,
      depthTest: false,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.visible = false;
    sprite.renderOrder = 10;
    root.add(sprite);

    popupPool[i] = {
      active: false,
      age: 0,
      x0: 0,
      y0: 0,
      z0: 0,
      canvas,
      ctx,
      texture,
      mat,
      sprite,
    };
  }

  const sweetRings = [];
  const rangeRings = [];

  function allocSlot(pool) {
    let oldest = pool[0];
    for (let i = 0; i < pool.length; i++) {
      const s = pool[i];
      if (!s.active) return s;
      if (s.age > oldest.age) oldest = s;
    }
    return oldest;
  }

  function applyDustSlot(slot) {
    const p = Math.min(1, slot.age / DUST_DURATION);
    const easeOut = 1 - (1 - p) * (1 - p) * (1 - p);
    const r = 0.03 + slot.maxR * easeOut;
    const lift = Math.sin(p * Math.PI * 0.76);
    const y = 0.035 + slot.maxH * lift;
    const puffScale = slot.baseScale * (0.65 + 0.55 * Math.sin(p * Math.PI * 0.8));

    slot.mesh.position.set(slot.x0 + slot.dirX * r, y, slot.z0 + slot.dirZ * r);
    slot.mesh.scale.setScalar(puffScale);
    slot.mat.opacity = 0.92 * (1 - p * p);
  }

  function applyStarSlot(slot) {
    const p = Math.min(1, slot.age / STAR_DURATION);
    const easeOut = 1 - (1 - p) * (1 - p) * (1 - p);
    const d = 0.05 + slot.dist * easeOut;
    const scale = 0.15 + (0.35 - 0.15) * p;
    const alpha = p < 0.45 ? 1 : 1 - (p - 0.45) / 0.55;

    slot.mesh.position.set(
      slot.x0 + slot.dx * d,
      Math.max(0.08, slot.y0 + slot.dy * d),
      slot.z0 + slot.dz * d
    );
    slot.mesh.scale.setScalar(scale);
    slot.mesh.rotation.set(
      slot.tiltX * Math.sin(slot.age * 7),
      slot.tiltY * Math.cos(slot.age * 6),
      slot.rot0 + slot.rotVel * slot.age
    );
    slot.mat.opacity = Math.max(0, alpha);
  }

  function applyPopupSlot(slot) {
    const p = Math.min(1, slot.age / POPUP_DURATION);
    const pop = p < 0.14 ? 0.65 + (0.43 * p) / 0.14 : p < 0.26 ? 1.08 - (0.08 * (p - 0.14)) / 0.12 : 1.0;
    const alpha = p < 0.45 ? 1 : 1 - (p - 0.45) / 0.55;

    slot.sprite.position.set(slot.x0, slot.y0 + 0.8 * p, slot.z0);
    slot.sprite.scale.set(1.85 * pop, 0.58 * pop, 1);
    slot.mat.opacity = Math.max(0, alpha);
  }

  function dust(x = 0, z = 0, strength = 1) {
    const s = Math.min(1, Math.max(0, strength ?? 1));
    const count = Math.round(8 + 4 * s); // 8..12 particles
    const baseAngle = nextRand() * Math.PI * 2;
    const strengthScale = 0.82 + 0.18 * s;

    for (let i = 0; i < count; i++) {
      const slot = allocSlot(dustPool);
      const angle = baseAngle + (i / count) * Math.PI * 2 + (nextRand() - 0.5) * 0.35;
      slot.active = true;
      slot.age = 0;
      slot.x0 = x;
      slot.z0 = z;
      slot.dirX = Math.cos(angle);
      slot.dirZ = Math.sin(angle);
      slot.maxR = (0.24 + 0.06 * nextRand()) * strengthScale; // reaches ~0.30 m radius
      slot.maxH = (0.2 + 0.05 * nextRand()) * strengthScale;  // rises ~0.25 m
      slot.baseScale = 0.85 + 0.35 * nextRand();
      slot.mesh.visible = true;
      applyDustSlot(slot);
    }
  }

  function stars(x = 0, y = 1.2, z = 0, power = 1) {
    const pwr = Math.min(1.5, Math.max(0.35, power ?? 1));
    const yaw = nextRand() * Math.PI * 2;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);

    for (let i = 0; i < 10; i++) {
      const slot = allocSlot(starPool);
      const fx = FIB_DIRS[i * 3];
      const fy = FIB_DIRS[i * 3 + 1];
      const fz = FIB_DIRS[i * 3 + 2];

      slot.active = true;
      slot.age = 0;
      slot.x0 = x;
      slot.y0 = y;
      slot.z0 = z;
      slot.dx = fx * cosY - fz * sinY;
      slot.dy = fy;
      slot.dz = fx * sinY + fz * cosY;
      slot.dist = (0.52 + 0.16 * nextRand()) * (0.78 + 0.25 * pwr);
      slot.rot0 = nextRand() * Math.PI * 2;
      slot.rotVel = (i % 2 === 0 ? 1 : -1) * (5.2 + 2.4 * nextRand());
      slot.tiltX = (nextRand() - 0.5) * 0.55;
      slot.tiltY = (nextRand() - 0.5) * 0.55;
      slot.mat.color.setHex(i % 2 === 0 ? 0xffd23a : 0xffffff);
      slot.mesh.visible = true;
      applyStarSlot(slot);
    }
  }

  function ringSweetSpot(x = 0, z = 0) {
    const group = new THREE.Group();
    group.name = 'ringSweetSpot';
    group.position.set(x, 0.012, z);

    const outerMat = new THREE.MeshBasicMaterial({
      color: 0xffd23a,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const innerMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const outerMesh = new THREE.Mesh(geos.sweetOuterGeo, outerMat);
    const innerMesh = new THREE.Mesh(geos.sweetInnerGeo, innerMat);
    outerMesh.renderOrder = 2;
    innerMesh.renderOrder = 2;
    group.add(outerMesh);
    group.add(innerMesh);
    root.add(group);

    const state = {
      time: 0,
      group,
      outerMat,
    };
    sweetRings.push(state);

    return {
      group,
      setPos(nx, nz) {
        group.position.set(nx, 0.012, nz);
      },
      setVisible(b) {
        group.visible = Boolean(b);
      },
      setColor(hex) {
        outerMat.color.set(hex);
      },
    };
  }

  function rangeIndicator(radius = 1.35) {
    const { geo, updateRadius } = createDashedRangeGeometry(radius);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x3aa0ff,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'rangeIndicator';
    mesh.position.set(0, 0.01, 0);
    mesh.renderOrder = 1;
    root.add(mesh);

    let currentRadius = radius;
    const state = {
      pulseTimer: 0,
      mesh,
      mat,
    };
    rangeRings.push(state);

    return {
      mesh,
      setPos(nx, nz) {
        mesh.position.set(nx, 0.01, nz);
      },
      setRadius(r) {
        if (Math.abs(r - currentRadius) < 1e-4) return;
        currentRadius = r;
        updateRadius(r);
      },
      setVisible(b) {
        mesh.visible = Boolean(b);
      },
      pulse() {
        state.pulseTimer = RANGE_PULSE_DUR;
        mat.opacity = 0.95;
        mat.color.copy(PULSE_RANGE_COLOR);
      },
    };
  }

  function popup(text, x = 0, y = 1.4, z = 0, color = '#ffd23a') {
    const slot = allocSlot(popupPool);
    drawPopupCanvas(slot, text, color);
    slot.active = true;
    slot.age = 0;
    slot.x0 = x;
    slot.y0 = y;
    slot.z0 = z;
    slot.sprite.visible = true;
    applyPopupSlot(slot);
  }

  function update(dt) {
    if (!(dt > 0)) return;

    for (let i = 0; i < DUST_POOL_SIZE; i++) {
      const slot = dustPool[i];
      if (!slot.active) continue;
      slot.age += dt;
      if (slot.age >= DUST_DURATION - 1e-9) {
        slot.active = false;
        slot.mesh.visible = false;
      } else {
        applyDustSlot(slot);
      }
    }

    for (let i = 0; i < STAR_POOL_SIZE; i++) {
      const slot = starPool[i];
      if (!slot.active) continue;
      slot.age += dt;
      if (slot.age >= STAR_DURATION - 1e-9) {
        slot.active = false;
        slot.mesh.visible = false;
      } else {
        applyStarSlot(slot);
      }
    }

    for (let i = 0; i < POPUP_POOL_SIZE; i++) {
      const slot = popupPool[i];
      if (!slot.active) continue;
      slot.age += dt;
      if (slot.age >= POPUP_DURATION - 1e-9) {
        slot.active = false;
        slot.sprite.visible = false;
      } else {
        applyPopupSlot(slot);
      }
    }

    for (let i = 0; i < sweetRings.length; i++) {
      const r = sweetRings[i];
      if (!r.group.visible) continue;
      r.time += dt;
      const phase = (r.time / RING_PERIOD) * Math.PI * 2;
      const s = 1.0 + 0.15 * (0.5 - 0.5 * Math.cos(phase));
      r.group.scale.setScalar(s);
    }

    for (let i = 0; i < rangeRings.length; i++) {
      const rng = rangeRings[i];
      if (rng.pulseTimer > 0) {
        rng.pulseTimer = Math.max(0, rng.pulseTimer - dt);
        const k = rng.pulseTimer / RANGE_PULSE_DUR;
        rng.mat.opacity = 0.45 + 0.5 * k;
        rng.mat.color.lerpColors(BASE_RANGE_COLOR, PULSE_RANGE_COLOR, k);
      }
    }
  }

  return {
    dust,
    stars,
    ringSweetSpot,
    rangeIndicator,
    popup,
    update,
  };
}
