import * as THREE from 'three';

const BALL_RADIUS = 0.11;
const MAX_TRAIL = 14;

let sharedBallRes = null;

function createBlobTexture() {
  if (typeof document !== 'undefined') {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.5);
    g.addColorStop(0, 'rgba(10, 18, 32, 1)');
    g.addColorStop(0.62, 'rgba(10, 18, 32, 0.72)');
    g.addColorStop(1, 'rgba(10, 18, 32, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
  }
  const data = new Uint8Array([10, 18, 32, 255]);
  const tex = new THREE.DataTexture(data, 1, 1);
  tex.needsUpdate = true;
  return tex;
}

function getSharedBallResources() {
  if (sharedBallRes) return sharedBallRes;

  const sphereGeo = new THREE.SphereGeometry(BALL_RADIUS, 16, 12);
  const outlineGeo = new THREE.SphereGeometry(BALL_RADIUS * 1.095, 16, 12);
  const seamGeo = new THREE.TorusGeometry(BALL_RADIUS, 0.004, 8, 36);
  const shadowGeo = new THREE.CircleGeometry(0.16, 24);
  shadowGeo.rotateX(-Math.PI / 2);

  const ballMat = new THREE.MeshStandardMaterial({
    color: 0xd9f24a,
    emissive: 0x4a5a10,
    emissiveIntensity: 0.35,
    roughness: 0.42,
    metalness: 0.02,
  });

  const outlineMat = new THREE.MeshBasicMaterial({
    color: 0x1a2608,
    side: THREE.BackSide,
  });

  const seamMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0x303030,
    emissiveIntensity: 0.25,
    roughness: 0.38,
  });

  const shadowTex = createBlobTexture();

  sharedBallRes = {
    sphereGeo,
    outlineGeo,
    seamGeo,
    shadowGeo,
    ballMat,
    outlineMat,
    seamMat,
    shadowTex,
  };
  return sharedBallRes;
}

/**
 * Create the 3D tennis ball view with curved white seams, 14-point fading ribbon trail,
 * and height-responsive ground blob shadow.
 */
export function createBallView() {
  const res = getSharedBallResources();

  // Root container stays at world origin so ball, ground shadow, and world-space trail move independently
  const group = new THREE.Group();
  group.name = 'ballView';

  const ballHolder = new THREE.Group();
  ballHolder.name = 'ball';

  const coreMesh = new THREE.Mesh(res.sphereGeo, res.ballMat);
  ballHolder.add(coreMesh);

  // Crisp dark rim keeps yellow-green high-contrast over blue court, green outer area, and bright sky
  const outlineMesh = new THREE.Mesh(res.outlineGeo, res.outlineMat);
  ballHolder.add(outlineMesh);

  // Two rotated white Tori forming visible tennis seam curves
  const seamA = new THREE.Mesh(res.seamGeo, res.seamMat);
  seamA.position.z = 0.034;
  seamA.scale.set(0.975, 0.975, 1);
  seamA.rotation.set(0.28, 0.22, 0);
  coreMesh.add(seamA);

  const seamB = new THREE.Mesh(res.seamGeo, res.seamMat);
  seamB.position.z = -0.034;
  seamB.scale.set(0.975, 0.975, 1);
  seamB.rotation.set(-0.28, -0.22, Math.PI * 0.5);
  coreMesh.add(seamB);

  coreMesh.rotation.set(0.35, 0.55, 0.2);

  group.add(ballHolder);
  group.userData.ball = ballHolder;

  // Ground blob shadow: scale 1.0 -> 0.4 and opacity 0.55 -> 0.15 for y = 0 -> 4
  const shadowMat = new THREE.MeshBasicMaterial({
    map: res.shadowTex,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  const shadow = new THREE.Mesh(res.shadowGeo, shadowMat);
  shadow.name = 'ballShadow';
  shadow.position.set(0, 0.008, 0);
  shadow.renderOrder = 1;
  group.add(shadow);

  // 14-point camera-facing ribbon trail (zero per-frame allocations)
  const ptsX = new Float32Array(MAX_TRAIL);
  const ptsY = new Float32Array(MAX_TRAIL);
  const ptsZ = new Float32Array(MAX_TRAIL);
  let ptCount = 0;
  let idleTime = 0;
  let pushedSinceUpdate = false;
  let fadeFactor = 1;

  const trailPositions = new Float32Array(MAX_TRAIL * 2 * 3);
  const trailColors = new Float32Array(MAX_TRAIL * 2 * 4);
  const trailIndices = [];
  for (let i = 0; i < MAX_TRAIL - 1; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    trailIndices.push(a, b, c, c, b, d);
  }

  const trailGeo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(trailPositions, 3);
  const colAttr = new THREE.BufferAttribute(trailColors, 4);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  colAttr.setUsage(THREE.DynamicDrawUsage);
  trailGeo.setAttribute('position', posAttr);
  trailGeo.setAttribute('color', colAttr);
  trailGeo.setIndex(trailIndices);
  trailGeo.setDrawRange(0, 0);

  const trailMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const trailMesh = new THREE.Mesh(trailGeo, trailMat);
  trailMesh.name = 'ballTrail';
  trailMesh.frustumCulled = false;
  trailMesh.visible = false;
  trailMesh.renderOrder = 2;
  group.add(trailMesh);

  const camPos = new THREE.Vector3(0, 6.6, 17.4);

  function rebuildTrailGeometry() {
    if (ptCount < 2 || fadeFactor <= 0.001) {
      trailMesh.visible = false;
      trailGeo.setDrawRange(0, 0);
      return;
    }
    trailMesh.visible = true;
    const denom = ptCount - 1;

    for (let i = 0; i < ptCount; i++) {
      const px = ptsX[i];
      const py = ptsY[i];
      const pz = ptsZ[i];

      let tx, ty, tz;
      if (i === 0) {
        tx = ptsX[1] - px;
        ty = ptsY[1] - py;
        tz = ptsZ[1] - pz;
      } else if (i === denom) {
        tx = px - ptsX[i - 1];
        ty = py - ptsY[i - 1];
        tz = pz - ptsZ[i - 1];
      } else {
        tx = ptsX[i + 1] - ptsX[i - 1];
        ty = ptsY[i + 1] - ptsY[i - 1];
        tz = ptsZ[i + 1] - ptsZ[i - 1];
      }

      const vx = camPos.x - px;
      const vy = camPos.y - py;
      const vz = camPos.z - pz;

      // Cross product S = T x V
      let sx = ty * vz - tz * vy;
      let sy = tz * vx - tx * vz;
      let sz = tx * vy - ty * vx;
      const sLen = Math.hypot(sx, sy, sz);
      if (sLen > 1e-6) {
        const inv = 1 / sLen;
        sx *= inv;
        sy *= inv;
        sz *= inv;
      } else {
        sx = 1;
        sy = 0;
        sz = 0;
      }

      const u = i / denom; // 0 = oldest tail, 1 = newest head near ball
      const halfW = 0.008 + 0.082 * u;
      const alpha = 0.5 * u * fadeFactor;

      const vIdx = i * 6;
      trailPositions[vIdx] = px + sx * halfW;
      trailPositions[vIdx + 1] = py + sy * halfW;
      trailPositions[vIdx + 2] = pz + sz * halfW;
      trailPositions[vIdx + 3] = px - sx * halfW;
      trailPositions[vIdx + 4] = py - sy * halfW;
      trailPositions[vIdx + 5] = pz - sz * halfW;

      const cIdx = i * 8;
      trailColors[cIdx] = 1;
      trailColors[cIdx + 1] = 1;
      trailColors[cIdx + 2] = 1;
      trailColors[cIdx + 3] = alpha;
      trailColors[cIdx + 4] = 1;
      trailColors[cIdx + 5] = 1;
      trailColors[cIdx + 6] = 1;
      trailColors[cIdx + 7] = alpha;
    }

    trailGeo.setDrawRange(0, (ptCount - 1) * 6);
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
  }

  trailMesh.onBeforeRender = (_renderer, _scene, camera) => {
    if (ptCount >= 2 && camera) {
      camera.getWorldPosition(camPos);
      rebuildTrailGeometry();
    }
  };

  const trail = {
    push(x, y, z) {
      if (ptCount > 0) {
        const lx = ptsX[ptCount - 1];
        const ly = ptsY[ptCount - 1];
        const lz = ptsZ[ptCount - 1];
        const d2 = (x - lx) * (x - lx) + (y - ly) * (y - ly) + (z - lz) * (z - lz);
        if (d2 < 1e-8) {
          pushedSinceUpdate = true;
          idleTime = 0;
          fadeFactor = 1;
          return;
        }
      }

      if (ptCount < MAX_TRAIL) {
        ptsX[ptCount] = x;
        ptsY[ptCount] = y;
        ptsZ[ptCount] = z;
        ptCount++;
      } else {
        for (let i = 0; i < MAX_TRAIL - 1; i++) {
          ptsX[i] = ptsX[i + 1];
          ptsY[i] = ptsY[i + 1];
          ptsZ[i] = ptsZ[i + 1];
        }
        ptsX[MAX_TRAIL - 1] = x;
        ptsY[MAX_TRAIL - 1] = y;
        ptsZ[MAX_TRAIL - 1] = z;
      }

      pushedSinceUpdate = true;
      idleTime = 0;
      fadeFactor = 1;
      rebuildTrailGeometry();
    },

    update(dt) {
      if (pushedSinceUpdate) {
        pushedSinceUpdate = false;
        return;
      }
      if (ptCount < 2 || !(dt > 0)) return;
      idleTime += dt;
      if (idleTime > 0.25) {
        fadeFactor = Math.max(0, 1 - (idleTime - 0.25) / 0.35);
        if (fadeFactor <= 0) {
          this.clear();
        } else {
          rebuildTrailGeometry();
        }
      }
    },

    clear() {
      ptCount = 0;
      idleTime = 0;
      pushedSinceUpdate = false;
      fadeFactor = 1;
      trailMesh.visible = false;
      trailGeo.setDrawRange(0, 0);
    },
  };

  let spinX = 7.5;
  let spinY = 3.2;
  let spinZ = 0;
  let isVisible = true;

  function setPosition(x, y, z) {
    ballHolder.position.set(x, y, z);

    // Subtle far-court visual scale compensation so ball stays >= 8 px diameter at z = -11 on 720p broadcast
    const farScale = z < 0 ? 1 + Math.min(1.25, -z / 11) * 0.56 : 1;
    ballHolder.scale.setScalar(farScale);

    // Shadow follows (x, z) on court and shrinks/fades with height y (0 -> 4 m)
    const h = Math.min(1, Math.max(0, y / 4));
    const shadowScale = 1.0 - 0.6 * h;
    const shadowOpacity = 0.55 - 0.4 * h;
    shadow.position.set(x, 0.008, z);
    shadow.scale.setScalar(shadowScale);
    shadowMat.opacity = shadowOpacity;
  }

  function setSpin(wx = 0, wy = 0, wz = 0) {
    if (wx && typeof wx === 'object') {
      spinX = wx.x ?? 0;
      spinY = wx.y ?? 0;
      spinZ = wx.z ?? 0;
    } else if (arguments.length === 1) {
      spinX = wx;
      spinY = wx * 0.35;
      spinZ = 0;
    } else {
      spinX = wx;
      spinY = wy;
      spinZ = wz;
    }
  }

  function update(dt) {
    if (!(dt > 0)) return;
    coreMesh.rotation.x += spinX * dt;
    coreMesh.rotation.y += spinY * dt;
    coreMesh.rotation.z += spinZ * dt;
    trail.update(dt);
  }

  function setVisible(b) {
    isVisible = Boolean(b);
    group.visible = isVisible;
    shadow.visible = isVisible;
  }

  setPosition(0, BALL_RADIUS, 0);

  return {
    group,
    setPosition,
    setSpin,
    trail,
    shadow,
    update,
    setVisible,
  };
}
