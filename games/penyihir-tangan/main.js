// Penyihir Tangan v2: orang pertama, dunia low poly. Tangan 3D menirukan tangan pemain.
//  - Tangan KIRI: telapak menghadap ke depan (ke kamera) = maju, punggung tangan = mundur.
//  - Tangan KANAN: pose menyiapkan sihir, melepas pose = melepaskan ke arah tangan.
//  - KEPALA: menoleh sedikit = berputar (joystick kepala), mendongak/menunduk = melihat atas/bawah.
import * as THREE from 'three';
import { classifyRight, leftMove, assignIdx, palmCenter, dedupeHands, isPalmUp, isPinch, palmUpScore } from './poses.js';
import { createPunch, inPunchReach, createShake, createBall, createFistLatch, handSpeed, BALLS, MOVES } from './moves.js';
import { createCleave, cutHits, CLEAVE } from './cleave.js';
import { rigJoints, aimFromJoints, aimSpear } from './handrig.js';
import { buildGolem } from './golem.js';
import { createVfx } from './vfx.js';
import { chargeState, crossedReady } from './vfx-core.js';
import { idlePose, walkPose, attackPose, attackGlow, ATTACK, hurtPose, HURT_T, deathPose, DEATH_T, spawnPose, SPAWN_T, addDelta } from './golem-anim.js';
import { faceRatios, createLook } from './look.js';
import { SPELLS, createCaster } from './spells.js';
import { synthHand } from './synth.js';
import { CameraSession, askCamera } from './cam-access.js';
import { lowLightTune } from './cam-light.js';

const Q = new URLSearchParams(location.search);
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rnd = (a, b) => a + Math.random() * (b - a);
const UA = navigator.userAgent || '';
const LITE = Q.get('lite') === '1' || (Q.get('lite') !== '0' && /Android/i.test(UA) && /\bTV\b|BRAVIA|SmartTV|AFT[A-Z0-9]+|Chromecast|MiBOX|Mi Box|GoogleTV|AndroidTV/i.test(UA));

// ------------------------------------------------------------------ renderer / dunia low poly
const canvas = $('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !LITE });
renderer.localClippingEnabled = true; // belahan golem hasil Cleave dipotong dengan bidang
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, LITE ? 1 : 1.5));
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
{ // langit gradasi (zenith biru tua → cakrawala pucat hangat) lewat tekstur kecil; kabut sewarna cakrawala agar menyatu
  const c = document.createElement('canvas'); c.width = 2; c.height = 128; const x = c.getContext('2d'), gr = x.createLinearGradient(0, 0, 0, 128);
  gr.addColorStop(0, '#4f86e8'); gr.addColorStop(.55, '#8fc0ff'); gr.addColorStop(.82, '#d6e8ff'); gr.addColorStop(1, '#ffe9c9'); x.fillStyle = gr; x.fillRect(0, 0, 2, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; scene.background = t;
}
scene.fog = new THREE.Fog('#e6e6d4', 24, 84); // kabut hangat sewarna cakrawala: jarak jauh memudar ke krem, bukan biru dingin
const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.05, 200); camera.rotation.order = 'YXZ'; camera.position.set(0, 1.7, 0);
scene.add(camera);
scene.add(new THREE.HemisphereLight('#d6e6ff', '#6e8f4a', 0.95));
const sun = new THREE.DirectionalLight('#ffd49a', 2.3); sun.position.set(-26, 16, 12); scene.add(sun);
const fill = new THREE.DirectionalLight('#8fb0ff', 0.35); fill.position.set(18, 8, -16); scene.add(fill); // isi dingin dari sisi berlawanan: sisi gelap tidak mati
const lam = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, flatShading: true, ...o });
const glow = (c) => new THREE.MeshBasicMaterial({ color: c });
const ARENA = 36;
{
  const gg = new THREE.RingGeometry(.001, ARENA + 14, 36, 12); const ground = new THREE.Mesh(gg, new THREE.MeshLambertMaterial({ vertexColors: true })); ground.rotation.x = -Math.PI / 2; scene.add(ground); // jaring polar rapat (bukan kipas 24 segitiga) + shading halus: bukit landai, warna per-titik
  const pos = gg.attributes.position, gcol = new Float32Array(pos.count * 3), cA = new THREE.Color('#5f9e4f'), cB = new THREE.Color('#86bd63'), cC = new THREE.Color('#4f8a46'), tmpc = new THREE.Color();
  for (let i = 0; i < pos.count; i++) { // sedikit bergelombang + warna rumput bervariasi (terang/gelap per area)
    { const rr = Math.hypot(pos.getX(i), pos.getY(i)); pos.setZ(i, rr < 3 ? 0 : (Math.sin(pos.getX(i) * .23) * Math.cos(pos.getY(i) * .19) * .5 + .15 * Math.sin(i * 12.9898)) * Math.min(1, (rr - 3) / 8)); }
    const n = (Math.sin(pos.getX(i) * .21) + Math.cos(pos.getY(i) * .17) + Math.sin((pos.getX(i) + pos.getY(i)) * .09)) / 3, h = (Math.sin(i * 78.233) * 43758.5453 % 1);
    tmpc.copy(n > 0 ? cB : cC).lerp(cA, 1 - Math.min(1, Math.abs(n) * 1.6)).multiplyScalar(0.94 + h * 0.1); gcol[i * 3] = tmpc.r; gcol[i * 3 + 1] = tmpc.g; gcol[i * 3 + 2] = tmpc.b;
  }
  gg.setAttribute('color', new THREE.BufferAttribute(gcol, 3)); gg.computeVertexNormals();
  const blobTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 2, 32, 32, 32); g.addColorStop(0, 'rgba(0,0,0,.55)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const BLOBS = [];
  // ---- dunia di-instance: tiap jenis benda = SATU draw call (bukan ratusan mesh terpisah). Warna per-instance lewat instanceColor.
  // instancing PER SEKTOR (12 irisan sudut): tiap jenis benda di sektor = 1 draw call, dan sektor di luar pandangan dilewati frustum culling.
  const SECT = 12, M4 = new THREE.Matrix4(), Q4 = new THREE.Quaternion(), E4 = new THREE.Euler(), V3 = new THREE.Vector3(), S3 = new THREE.Vector3(), CO = new THREE.Color();
  const mTrunk = lam('#ffffff'), mLeaf = lam('#ffffff'), mRock = lam('#ffffff'), mCry = lam('#ffffff', { emissive: '#222266', emissiveIntensity: .6 });
  const items = Array.from({ length: SECT }, () => ({ trunk: [], leaf1: [], leaf2: [], rock: [], cry: [] }));
  const sect = (x, z) => Math.floor(((Math.atan2(z, x) + Math.PI) / (Math.PI * 2)) * SECT) % SECT;
  for (let i = 0; i < 90; i++) {
    const a = Math.random() * Math.PI * 2, r = rnd(8, ARENA + 10), x = Math.cos(a) * r, z = Math.sin(a) * r, k = i % 6, S = items[sect(x, z)];
    if (k < 3) {
      const sc = rnd(.8, 1.7), ry = Math.random() * 6, col = ['#3f8f4f', '#4aa35a', '#2f7a4a'][i % 3]; BLOBS.push([x, z, 1.5 * sc]);
      S.trunk.push([x, .8 * sc, z, sc, sc, sc, ry, '#7a5a3a']); S.leaf1.push([x, 3 * sc, z, sc, sc, sc, ry, col]); S.leaf2.push([x, 4.1 * sc, z, .7 * sc, .7 * sc, .7 * sc, ry, '#4aa35a']);
    } else if (k < 5) { const sx = rnd(.6, 1.6); BLOBS.push([x, z, sx * 1.1]); S.rock.push([x, .3, z, sx, rnd(.5, 1.1), rnd(.6, 1.6), Math.random() * 6, '#8a8fa0']); }
    else S.cry.push([x, 1, z, 1, rnd(1.4, 2.4), 1, 0, ['#9b7bff', '#7fe7ff', '#ff7ab8'][i % 3]]);
  }
  const build = (geo, mat, list) => {
    if (!list.length) return; const m = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach(([x, y, z, sx, sy, sz, ry, col], i) => { E4.set(0, ry, 0); Q4.setFromEuler(E4); M4.compose(V3.set(x, y, z), Q4, S3.set(sx, sy, sz)); m.setMatrixAt(i, M4); m.setColorAt(i, CO.set(col)); });
    m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true; m.computeBoundingSphere(); scene.add(m); // frustumCulled tetap true → sektor tak terlihat dilewati
  };
  const trunk = new THREE.CylinderGeometry(.25, .35, 1.6, 5), leaf = new THREE.ConeGeometry(1.4, 3.2, 6), rock = new THREE.DodecahedronGeometry(1, 0), cry = new THREE.OctahedronGeometry(.7, 0);
  for (const S of items) { build(trunk, mTrunk, S.trunk); build(leaf, mLeaf, S.leaf1); build(leaf, mLeaf, S.leaf2); build(rock, mRock, S.rock); build(cry, mCry, S.cry); }
  const iCloud = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: '#ffffff', fog: false }), 24); iCloud.frustumCulled = false; scene.add(iCloud);
  for (let i = 0; i < 24; i++) { const a = Math.random() * 6.28, sc = rnd(3, 6); E4.set(0, 0, 0); Q4.setFromEuler(E4); M4.compose(V3.set(Math.cos(a) * rnd(40, 90), rnd(22, 38), Math.sin(a) * rnd(40, 90)), Q4, S3.set(sc, sc * .45, sc)); iCloud.setMatrixAt(i, M4); }
  iCloud.instanceMatrix.needsUpdate = true;
  { // bayangan kontak: satu InstancedMesh bidang gelap lembut di bawah tiap pohon/batu/kristal (menggantikan bayangan real-time yang mahal)
    const n = BLOBS.length, bm = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, fog: true }), Math.max(1, n));
    BLOBS.forEach(([x, z, r], i) => { E4.set(-Math.PI / 2, 0, 0); Q4.setFromEuler(E4); M4.compose(V3.set(x, .06, z), Q4, S3.set(r * 2.4, r * 2.4, 1)); bm.setMatrixAt(i, M4); });
    bm.count = n; bm.frustumCulled = false; bm.renderOrder = 1; scene.add(bm);
  }
}


// ------------------------------------------------------------------ rumput, bunga, kunang-kunang (suasana hangat; murah: instancing + goyang di vertex shader)
const worldT = { value: 0 }; let fireflies = null;
{
  const N = LITE ? 2600 : 7000, CL = LITE ? 70 : 150, per = Math.round(N / CL);
  const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-.07, 0, 0, .07, 0, 0, 0, 1, 0]), 3)); bg.setIndex([0, 1, 2]); bg.computeVertexNormals();
  const gm = new THREE.MeshLambertMaterial({ color: '#ffffff', side: THREE.DoubleSide, fog: true });
  gm.onBeforeCompile = (sh) => { sh.uniforms.uT = worldT; sh.vertexShader = 'uniform float uT;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  { float ph = uT * 1.7 + instanceMatrix[3].x * .6 + instanceMatrix[3].z * .45; transformed.x += sin(ph) * .16 * position.y * position.y; transformed.z += cos(ph * .8) * .1 * position.y * position.y; }'); };
  const grass = new THREE.InstancedMesh(bg, gm, CL * per); grass.frustumCulled = false;
  const fl = new THREE.InstancedMesh(new THREE.OctahedronGeometry(.07, 0), new THREE.MeshBasicMaterial({ color: '#ffffff' }), LITE ? 120 : 320); fl.frustumCulled = false;
  const M = new THREE.Matrix4(), Qn = new THREE.Quaternion(), En = new THREE.Euler(), Vp = new THREE.Vector3(), Sc = new THREE.Vector3(), C = new THREE.Color();
  const greens = ['#3f8f3a', '#58a844', '#7bbf4a', '#4a9a40', '#9ccc55'], fcol = ['#3b5bdb', '#4c6ef5', '#ffffff', '#ffd43b', '#f06595', '#e03131'];
  let gi = 0, fi = 0;
  for (let c = 0; c < CL; c++) {
    const a = Math.random() * 6.283, r = 2.5 + Math.sqrt(Math.random()) * (ARENA - 4), cx = Math.cos(a) * r, cz = Math.sin(a) * r, spread = rnd(.8, 2.2), tint = greens[c % greens.length], isFl = fi < fl.count && Math.random() < .55, fc = fcol[c % fcol.length];
    for (let i = 0; i < per; i++) {
      const aa = Math.random() * 6.283, rr = Math.random() * spread, h = rnd(.35, .85);
      En.set(0, Math.random() * 6.283, (Math.random() - .5) * .25); Qn.setFromEuler(En); M.compose(Vp.set(cx + Math.cos(aa) * rr, 0, cz + Math.sin(aa) * rr), Qn, Sc.set(1, h, 1));
      grass.setMatrixAt(gi, M); grass.setColorAt(gi++, C.set(tint).offsetHSL(0, 0, rnd(-.06, .06)));
    }
    if (isFl) for (let i = 0; i < 6 && fi < fl.count; i++) { const aa = Math.random() * 6.283, rr = Math.random() * spread; M.compose(Vp.set(cx + Math.cos(aa) * rr, rnd(.22, .5), cz + Math.sin(aa) * rr), Qn.identity(), Sc.setScalar(rnd(.8, 1.4))); fl.setMatrixAt(fi, M); fl.setColorAt(fi++, C.set(fc)); }
  }
  fl.count = fi; grass.instanceMatrix.needsUpdate = grass.instanceColor.needsUpdate = fl.instanceMatrix.needsUpdate = fl.instanceColor.needsUpdate = true; scene.add(grass, fl);
  // kunang-kunang: titik cahaya hangat melayang pelan
  const FN = LITE ? 20 : 48, fp = new Float32Array(FN * 3), seed = Array.from({ length: FN }, () => [rnd(-30, 30), rnd(.6, 3), rnd(-30, 30), Math.random() * 6.283]);
  const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.BufferAttribute(fp, 3));
  const pts = new THREE.Points(fg, new THREE.PointsMaterial({ color: '#ffe9a0', size: .16, transparent: true, opacity: .9, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); pts.frustumCulled = false; scene.add(pts);
  fireflies = (t) => { for (let i = 0; i < FN; i++) { const s = seed[i]; fp[i * 3] = s[0] + Math.sin(t * .5 + s[3]) * 1.2; fp[i * 3 + 1] = s[1] + Math.sin(t * .9 + s[3] * 2) * .4; fp[i * 3 + 2] = s[2] + Math.cos(t * .4 + s[3]) * 1.2; } fg.attributes.position.needsUpdate = true; };
}

// ------------------------------------------------------------------ tangan 3D (low poly) yang menirukan tangan pemain
const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [9, 10], [10, 11], [11, 12], [13, 14], [14, 15], [15, 16], [0, 17], [17, 18], [18, 19], [19, 20], [5, 9], [9, 13], [13, 17]];
const Y = new THREE.Vector3(0, 1, 0);
function makeHand(skin, glove) {
  const root = new THREE.Group(); root.visible = false; camera.add(root);
  // tulang & sendi di-instance: 1 draw call untuk 21 silinder + 1 untuk 21 bola (bukan 42 mesh per tangan)
  const segs = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 6), lam(skin), BONES.length), balls = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), lam(skin), 21);
  segs.frustumCulled = balls.frustumCulled = false; root.add(segs, balls);
  const palmGeo = new THREE.BufferGeometry(); palmGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(5 * 3), 3)); palmGeo.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4]);
  const palm = new THREE.Mesh(palmGeo, new THREE.MeshLambertMaterial({ color: glove, flatShading: true, side: THREE.DoubleSide })); palm.frustumCulled = false; root.add(palm);
  const J = Array.from({ length: 21 }, () => new THREE.Vector3()); let seen = false;
  const tip = new THREE.Group(); root.add(tip); // jangkar efek di telapak
  const M = new THREE.Matrix4(), Qa = new THREE.Quaternion(), Pa = new THREE.Vector3(), Sa = new THREE.Vector3(), Da = new THREE.Vector3(), Tj = new THREE.Vector3();
  return {
    root, J, tip, get seen() { return seen; },
    set(joints, dt) {
      if (!joints) { seen = false; root.visible = false; return; }
      const k = seen ? 1 - Math.exp(-dt / 0.07) : 1; // haluskan; muncul pertama = langsung
      joints.forEach((p, i) => J[i].lerp(Tj.set(p.x, p.y, p.z), k)); seen = true; root.visible = true;
      BONES.forEach(([a, b], i) => {
        const A = J[a], B = J[b]; Da.subVectors(B, A); const len = Da.length(); if (len < 1e-5) { Sa.set(0, 0, 0); M.compose(Pa.copy(A), Qa.identity(), Sa); segs.setMatrixAt(i, M); return; }
        Pa.addVectors(A, B).multiplyScalar(.5); Qa.setFromUnitVectors(Y, Da.normalize()); const w = .018 * (a >= 5 && a % 4 === 1 ? 1.15 : 1); Sa.set(w, len, .018); M.compose(Pa, Qa, Sa); segs.setMatrixAt(i, M);
      });
      for (let i = 0; i < 21; i++) { const r = i % 4 === 0 && i ? .017 : .02; Sa.set(r, r, r); M.compose(J[i], Qa.identity(), Sa); balls.setMatrixAt(i, M); }
      segs.instanceMatrix.needsUpdate = balls.instanceMatrix.needsUpdate = true;
      const pa = palm.geometry.attributes.position; [0, 5, 9, 13, 17].forEach((id, n) => pa.setXYZ(n, J[id].x, J[id].y, J[id].z)); pa.needsUpdate = true; palm.geometry.computeVertexNormals();
      tip.position.copy(J[9]);
    },
  };
}
const handL = makeHand('#f1c8a0', '#4a3fb0'), handR = makeHand('#f1c8a0', '#7a3fd0');

// ------------------------------------------------------------------ musuh: golem batu low poly (tanpa wajah)
const enemies = [];
function spawnEnemy(big, at = null) {
  const gm = buildGolem({ big }), g = gm.root, sc = big ? 1.45 : 0.95;
  g.scale.setScalar(sc); const a = Math.random() * Math.PI * 2; g.position.set(at ? at.x : P.x + Math.cos(a) * 30, 0, at ? at.z : P.z + Math.sin(a) * 30); scene.add(g);
  const e = { g, gm, sc, hp: big ? 14 : 5, max: big ? 14 : 5, speed: big ? 1.5 : 2.2 + Math.random() * .5, slow: 0, hit: 0, atk: 0, walk: Math.random(), dummy: !!at, big, r: big ? 1.5 : 1.0, state: 'spawn', st: 0, hurtT: 9, idleT: Math.random() * 6, dealt: false };
  gm.apply(spawnPose(0)); enemies.push(e);
}

// ------------------------------------------------------------------ efek & proyektil
const P = { x: 0, z: 0, yaw: 0, pitch: 0 };
const shots = [], fxs = [], strikes = [];
const tmpV = new THREE.Vector3(), tmpQ = new THREE.Quaternion();
const vfx = createVfx(scene, camera, { lite: LITE }); const VC = vfx.C; const tmpW = new THREE.Vector3(), tmpD = new THREE.Vector3();
function burst(pos, color, n = 12, spread = 5, life = .6) {
  for (let i = 0; i < n; i++) { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(.11, 0), glow(color)); m.position.copy(pos); scene.add(m); fxs.push({ m, v: new THREE.Vector3(rnd(-1, 1), rnd(.2, 1.4), rnd(-1, 1)).multiplyScalar(spread), life }); }
}
function ring(pos, color, r1, life = .5) {
  const m = new THREE.Mesh(new THREE.RingGeometry(.9, 1, 32), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .8, side: THREE.DoubleSide, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.copy(pos); m.position.y = .08; scene.add(m); fxs.push({ m, grow: r1 / life, life, ringLife: life, still: true });
}
const dying = [];
function damage(e, n, slow = 0) {
  if (e.state === 'dead') return;
  e.hp -= n; e.hit = .15; e.hurtT = 0; if (slow) e.slow = Math.max(e.slow, slow);
  if (e.hp <= 0) { burst(tmpV.copy(e.g.position).setY(1), e.big ? '#ff4d8a' : '#ffb04a', e.big ? 26 : 16, 6); e.state = 'dead'; e.st = 0; enemies.splice(enemies.indexOf(e), 1); dying.push(e); G.score += e.big ? 30 : 10; G.mana = Math.min(100, G.mana + 5); G.kills++; }
}
function area(center, radius, dmg, slow = 0, push = 0) {
  for (const e of enemies.slice()) {
    const d = Math.hypot(e.g.position.x - center.x, e.g.position.z - center.z);
    if (d < radius + e.r * .6) { damage(e, dmg, slow); if (push && enemies.includes(e)) { const k = push / Math.max(1, d); e.g.position.x += (e.g.position.x - center.x) * k; e.g.position.z += (e.g.position.z - center.z) * k; } }
  }
}
function worldDir(local) { return tmpV.set(local.x, local.y, local.z).applyQuaternion(camera.quaternion).normalize().clone(); }
// Titik jatuh di tanah: sinar dari tangan memotong tanah (tangan lebih turun = lebih dekat, lebih naik = lebih jauh, maks 30 m).
function groundPoint(origin, dir) {
  const eye = camera.position, flat = new THREE.Vector3(dir.x, 0, dir.z); if (flat.lengthSq() < 1e-6) flat.set(-Math.sin(P.yaw), 0, -Math.cos(P.yaw)); flat.normalize();
  let dist = 30; if (dir.y < -0.03) dist = Math.min(30, eye.y / -dir.y * Math.hypot(dir.x, dir.z));
  dist = Math.max(1.5, dist);
  const gp = new THREE.Vector3(eye.x, 0, eye.z).addScaledVector(flat, dist), r = Math.hypot(gp.x, gp.z); if (r > ARENA - 1) gp.multiplyScalar((ARENA - 1) / r);
  return gp;
}

// ------------------------------------------------------------------ input
const video = $('cam'), cam = new CameraSession(video, {}); cam.bindLifecycle && cam.bindLifecycle();
let seenL = 0, seenR = 0, handsM = null, faceM = null, lastVT = -1, lastTs = 0, frameN = 0;
async function loadModels() {
  if (handsM && faceM) return;
  const V = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14', vision = await import(V), files = await vision.FilesetResolver.forVisionTasks(V + '/wasm');
  const mk = async (cls, path, extra) => { const o = (delegate) => cls.createFromOptions(files, { baseOptions: { modelAssetPath: path, delegate }, runningMode: 'VIDEO', ...extra }); try { return await o('GPU'); } catch (_) { return await o('CPU'); } };
  handsM = await mk(vision.HandLandmarker, 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task', { numHands: 2, minHandDetectionConfidence: .5, minTrackingConfidence: .5 });
  faceM = await mk(vision.FaceLandmarker, 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task', { numFaces: 1 });
}
const inp = { src: 'demo', left: null, right: null, face: null, leftT: -9, rightT: -9 };
const HOLD = .25; // tangan hilang sesaat tidak langsung lenyap
// MediaPipe menganggap gambar sudah dicermin; kamera kita mentah, jadi label 'Left' = tangan KANAN pemain.
function handHint(hr) { const c = hr.handedness && hr.handedness[0] && hr.handedness[0][0]; return c ? (c.categoryName === 'Left' ? 'right' : 'left') : null; }
function readCam(now) {
  if (inp.src !== 'cam' || !handsM || video.readyState < 2 || video.currentTime === lastVT) return;
  lastVT = video.currentTime; lastTs = Math.max(now, lastTs + 1); frameN++;
  let hr; try { hr = handsM.detectForVideo(video, lastTs); } catch (_) { return; }
  const t0 = G.t, kp = dedupeHands(hr.landmarks || [], (hr.handedness || []).map((h) => (h && h[0] ? h[0].score : 0)));
  const lm = kp.map((i) => hr.landmarks[i]), wl = kp.map((i) => (hr.worldLandmarks || [])[i]);
  hr = { ...hr, handedness: kp.map((i) => (hr.handedness || [])[i]) };
  const a = assignIdx(lm, { left: inp.left && t0 - inp.leftT < 1 ? palmCenter(inp.left.img) : null, right: inp.right && t0 - inp.rightT < 1 ? palmCenter(inp.right.img) : null }, handHint(hr)), t = G.t; // SATU jam (G.t) untuk semua cap waktu input; sebelumnya performance.now vs G.t → tangan tak pernah dianggap hilang
  // tangan harus terlihat beberapa frame berturut-turut sebelum dipakai (kilatan deteksi sesaat diabaikan); sudah dipakai → langsung
  seenL = a.left >= 0 ? seenL + 1 : 0; seenR = a.right >= 0 ? seenR + 1 : 0;
  if (a.left >= 0 && (seenL >= 5 || t - inp.leftT < .4)) { inp.left = { img: lm[a.left], w: wl[a.left] }; inp.leftT = t; }
  if (a.right >= 0 && (seenR >= 3 || t - inp.rightT < .4)) { inp.right = { img: lm[a.right], w: wl[a.right] }; inp.rightT = t; }
  if (frameN % (LITE ? 3 : 2) === 0 && faceM) { try { const fr = faceM.detectForVideo(video, lastTs + 0.5); const r = faceRatios((fr.faceLandmarks || [])[0]); if (r) { inp.face = r; inp.faceT = t; } } catch (_) {} }
}
const keys = new Set(); let mouse = { x: .5, y: .5 };
addEventListener('keydown', (e) => keys.add(e.code)); addEventListener('keyup', (e) => keys.delete(e.code));
let mouseDown = false; addEventListener('pointerdown', () => { mouseDown = true; }); addEventListener('pointerup', () => { mouseDown = false; });
addEventListener('pointermove', (e) => { mouse = { x: e.clientX / innerWidth, y: e.clientY / innerHeight }; });

// ------------------------------------------------------------------ state
const G = { mode: 'menu', hp: 100, mana: 100, score: 0, wave: 0, kills: 0, toSpawn: 0, spawnT: 0, t: 0, wt: 0, freeze: false, shake: 0, calibT: 0, calib: [] };
const look = createLook(), caster = createCaster(), ball = createBall(), cleave = createCleave(), pun = createPunch(), latch = createFistLatch(), shX = createShake({ amp: .02, need: 2, win: 1 }), shY = createShake({ amp: .02, need: 2, win: 1 });
const vig = $('vig'); let vigK = 0, yawV = 0, mvT = 0, mvC = 0, mvCT = 0, pitchS = 0;
let mv = 0, rightSpeed = 0, prevRC = null, curPose = 'none', chargeFx = null;
const best = () => { try { return +(localStorage.getItem('penyihir:best') || 0); } catch { return 0; } };
const ui = { hud: $('hud'), hp: $('hp'), mana: $('mana'), score: $('score'), wave: $('wave'), spell: $('spell'), pip: $('pip'), toast: $('toast'), cross: $('cross') };
let toastT = 0; function toast(s, ms = 1300) { ui.toast.textContent = s; ui.toast.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => ui.toast.classList.remove('show'), ms); }
function startGame(src, practice = false) {
  inp.src = src; caster.reset(); resetMoves(); mv = 0; if (chargeFx) { camera.remove(chargeFx.g); chargeFx = null; }
  enemies.splice(0).forEach((e) => scene.remove(e.g)); dying.splice(0).forEach((e) => scene.remove(e.g)); vfx.clear(); novas.splice(0).forEach((n) => scene.remove(n.nv.g)); shots.splice(0).forEach((s) => scene.remove(s.g)); strikes.splice(0).forEach((s) => scene.remove(s.cl.g));
  G.practice = practice; Object.assign(G, { mode: src === 'cam' ? 'calib' : 'play', hp: 100, mana: 100, score: 0, wave: 0, kills: 0, toSpawn: 0, spawnT: 0, t: 0, wt: 0, freeze: false, calibT: 0, calib: [] });
  Object.assign(P, { x: 0, z: 0, yaw: 0, pitch: 0 }); inp.left = inp.right = inp.face = null;
  $('menu').hidden = true; $('over').hidden = true; ui.hud.hidden = false; ui.pip.style.display = src === 'cam' ? 'block' : 'none';
  $('guide').hidden = !practice; G.pT = 0; if (src === 'cam') toast('Hadap lurus ke layar… 2 detik', 2200); else begin();
}
function begin() { if (G.practice) { G.wave = 0; toast('Latihan: coba tiap pose, sasaran tidak menyerang', 3000); } else nextWave(); }
function nextWave() { G.wave++; G.toSpawn = 3 + G.wave * 2; G.spawnT = 1.5; toast(`Gelombang ${G.wave}`, 1400); }
function gameOver() { G.mode = 'over'; G.freeze = false; resetMoves(); ui.hud.hidden = true; if (G.score > best()) try { localStorage.setItem('penyihir:best', G.score); } catch {} $('final').textContent = G.score; $('best').textContent = best(); $('over-title').textContent = 'Kamu kalah!'; $('over').hidden = false; }

// ------------------------------------------------------------------ sihir
const SPELL_COL = { wind: '#bfffd8', spear: '#fff27a', sun: '#ffb02e', frost: '#9fe8ff', fire: '#ff8a2a', bolt: '#b8c6ff', water: '#6cc4ff' };
function startCharge(spell) {
  const g = new THREE.Group(), col = SPELL_COL[spell];
  const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(.05, 1), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false })); g.add(orb);
  const halo = new THREE.Mesh(new THREE.IcosahedronGeometry(.09, 1), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: .25, blending: THREE.AdditiveBlending, depthWrite: false })); g.add(halo);
  const light = new THREE.PointLight(col, 1.5, 3); g.add(light); camera.add(g);
  if (spell === 'spear') { const sp = vfx.makeThunderSpear(); sp.g.scale.setScalar(.36); sp.g.position.z = -.12; sp.g.children.forEach((c) => { if (c.isPointLight) c.intensity = 0; }); g.add(sp.g); g.userData.spear = sp; }
  if (spell === 'sun') { const mk = vfx.makeSunMarker(), cl = vfx.makeSunColumn(1.3); scene.add(mk.g, cl.g); g.userData.marker = mk; g.userData.column = cl; }
  chargeFx = { g, spell, orb, halo, light, prev: 0, pulse: 0 };
}
function endCharge() { if (!chargeFx) return; camera.remove(chargeFx.g); const u = chargeFx.g.userData; if (u.marker) scene.remove(u.marker.g); if (u.column) scene.remove(u.column.g); chargeFx = null; }
function handOrigin() { return camera.localToWorld(handR.J[8].clone()); }
// Arah bidik = arah tangan 3D yang tampil (sendi sudah dihaluskan), jadi bidikan cocok dengan apa yang terlihat di layar.
function aimRay(spear = false) {
  if (inp.src === 'demo') return { o: handOrigin(), d: camera.getWorldDirection(new THREE.Vector3()) };
  const a = (spear ? aimSpear : aimFromJoints)(handR.J), o = new THREE.Vector3(a.origin.x, a.origin.y, a.origin.z);
  return { o: camera.localToWorld(o), d: worldDir(a.dir) };
}
function currentAim() { return aimRay().d; }
const SPELL_HOT = { wind: '#ffffff', spear: '#ffffff', sun: '#fff2b0', frost: '#ffffff' };
const WIND_BIAS = { x: 0.07, y: 0.07 }; // ~4 derajat ke kiri dan ke bawah
let aimOverride = null; // hanya dipakai debug/tes: paksa titik & arah tembak lewat jalur release() yang sama
function release(spell, charge) {
  const S = SPELLS[spell]; G.mana = Math.max(0, G.mana - S.mana); ui.spell.textContent = `${S.icon} ${S.name}!`;
  const { o, d: dir } = aimOverride || aimRay(spell === 'spear'), power = clamp(charge, .2, 1.5), now = G.t;
  // letupan di tangan: tahap "charge release" (bara keluar, bola kecil, lalu hilang cepat)
  vfx.spawnOut(o, LITE ? 10 : 22, 3.2 + power * 1.2, VC[spell], VC[spell + 'Hot'], { life: .35, drag: 3.5, s0: .035 });
  if (spell === 'wind') {
    if (!aimOverride) { // koreksi bidikan Wind Cutter: sedikit ke kiri-bawah (dalam sumbu kamera)
      const r = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion), u = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
      dir.addScaledVector(r, -WIND_BIAS.x).addScaledVector(u, -WIND_BIAS.y).normalize();
    }
    const bl = vfx.makeWindBlade(power), g = bl.g; g.position.copy(o); g.lookAt(o.clone().add(dir)); scene.add(g);
    const rb = vfx.makeRibbon({ color: '#38d68a', hot: '#eafff6', life: .38, halfW: .1, cap: 36 });
    shots.push({ g, dir, speed: 34, life: 1.1, kind: 'wind', dmg: 2 + power * 1.5, hit: new Set(), vis: bl, rb, t: 0 });
  }
  if (spell === 'spear') {
    const sp = vfx.makeThunderSpear(), g = sp.g; g.position.copy(o); g.lookAt(o.clone().add(dir)); scene.add(g);
    const rb = vfx.makeRibbon({ color: '#ffd23a', hot: '#ffffff', life: .42, halfW: .07, cap: 36 });
    shots.push({ g, dir, speed: 52, life: 1.2, kind: 'spear', dmg: 9, hit: new Set(), vis: sp, rb, t: 0 });
  }
  if (spell === 'sun') {
    const gp = chargeFx && chargeFx.g.userData.target ? chargeFx.g.userData.target.clone() : groundPoint(o, dir);
    const cl = vfx.makeSunColumn(1.9); cl.g.position.copy(gp); scene.add(cl.g);
    strikes.push({ cl, at: gp, t: 0, delay: .6, done: false, dmg: 12 });
    vfx.spawnInward(gp.clone().setY(.4), 3.2, VC.sun, VC.sunHot, LITE ? 14 : 34, .55);
  }
  if (spell === 'frost') {
    const c = new THREE.Vector3(P.x, 0, P.z), nv = vfx.makeFrostNova(7); nv.g.position.copy(c); scene.add(nv.g); novas.push({ nv, t: 0, life: .9 });
    vfx.spawnOut(c.clone().setY(.4), LITE ? 20 : 46, 9, VC.frost, VC.frostHot, { life: .9, grav: 2, drag: 1.6, s0: .06, up: 2 }); area(c, 7, 3 + power, 3, 3.5); G.shake = .3;
  }
  if (spell !== 'frost') G.shake = Math.max(G.shake, .12);
}
const novas = [];
// dampak berpasangan per sihir: kilat putih singkat → cincin → serpihan → bekas bercahaya yang memudar
function impact(kind, at, big = false) {
  const col = VC[kind], hot = VC[kind + 'Hot'], k = big ? 1.4 : 1;
  vfx.spawnOut(at, (LITE ? 10 : 22) * k, 5 * k, col, hot, { life: .5, grav: 6, drag: 1.4, s0: .06 });
  const f = new THREE.Mesh(new THREE.IcosahedronGeometry(.5 * k, 1), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false })); f.position.copy(at); scene.add(f); fxs.push({ m: f, grow: 9 * k, life: .12, flash: true, still: true, ringLife: .12 });
  ring(tmpV.copy(at).setY(0), '#' + new THREE.Color(SPELL_COL[kind]).getHexString(), (big ? 4.2 : 2.6), .4);
}
// ------------------------------------------------------------------ gerakan tangan kanan: pukulan, bola elemen, Cleave
const cutCv = $('cut'), cutCx = cutCv.getContext('2d');
const diag = { pose: 'none', speed: 0, peak: 0, up: 0, ball: 'idle', fist: false }, halves = [], balls = { fx: null, vel: new THREE.Vector3(), prev: new THREE.Vector3(), has: false };
let handV = { x: 0, y: 0, z: 0 }, cutPos = null, cutMsg = 0;
function resetMoves() { latch.reset(); ball.reset(); cleave.reset(); pun.reset(); shX.reset(); shY.reset(); G.freeze = false; endBall(); cutCx.clearRect(0, 0, cutCv.width, cutCv.height); halves.splice(0).forEach((h) => scene.remove(h.g)); handV = { x: 0, y: 0, z: 0 }; balls.has = false; }
const _pc = [0, 5, 9, 13, 17];
function palmC(out) { out.set(0, 0, 0); for (const i of _pc) out.add(handR.J[i]); return out.multiplyScalar(1 / _pc.length); } // pusat telapak (pergelangan + pangkal 4 jari), bukan buku jari tengah
function endBall() { if (!balls.fx) return; camera.remove(balls.fx.g); balls.fx = null; }
function wasteCharge() { if (chargeFx) { caster.reset(); endCharge(); } }
function nearestInReach(r = MOVES.reach) { let best = null, bd = 1e9; for (const e of enemies) { if (!inPunchReach(P.x, P.z, P.yaw, e.g.position.x, e.g.position.z, e.r)) continue; const d = Math.hypot(e.g.position.x - P.x, e.g.position.z - P.z); if (d < bd) { bd = d; best = e; } } return best; }
function doPunch(sp, e) {
  const dir = tmpV.set(e.g.position.x - P.x, 0, e.g.position.z - P.z).normalize();
  damage(e, 1.6 + Math.min(1.5, (sp - MOVES.punchSpeed) * .6)); if (!enemies.includes(e)) { impact('wind', tmpD.copy(e.g.position).setY(1.2), false); G.shake = .3; return; }
  e.g.position.x += dir.x * .9; e.g.position.z += dir.z * .9; if (e.state === 'attack' && e.st < ATTACK.topT) { e.state = 'walk'; e.st = 0; } // pukulan mengganggu serangan yang masih menumpuk
  impact('wind', tmpD.copy(e.g.position).setY(1.2).addScaledVector(dir, -.5 * e.sc), false); G.shake = Math.max(G.shake, .28);
  const hs = handR.J[9]; vfx.spawnOut(camera.localToWorld(tmpW.copy(hs)), LITE ? 6 : 12, 3, VC.wind, VC.windHot, { life: .25, drag: 4, s0: .04 });
  ui.spell.textContent = '👊 Pukulan!';
}
// arah lemparan: bidik layar (tengah) + sedikit ayunan tangan, lalu ditarik lembut ke golem terdekat di dalam kerucut bantuan bidik
function throwAim(from) {
  camera.updateMatrixWorld(); const fwd = camera.getWorldDirection(new THREE.Vector3()), up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion), rt = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
  const sw = Math.hypot(handV.x, handV.y) || 1, k = clamp(Math.hypot(handV.x, handV.y) / 3, 0, 1) * .22; // ayunan menyamping/naik hanya menggeser sedikit
  const d = fwd.clone().addScaledVector(rt, handV.x / sw * k).addScaledVector(up, handV.y / sw * k).normalize();
  let best = null, bs = 0.08; // 1-cos(23°): kerucut bantuan ±23°
  for (const e of enemies) { const c = tmpD.set(e.g.position.x, e.g.position.y + 1.2 * e.sc, e.g.position.z).sub(from); const dist = c.length(); if (dist > 55 || dist < .5) continue; c.divideScalar(dist); const ang = 1 - c.dot(d); if (ang < bs) { bs = ang; best = c.clone(); } }
  if (best) d.lerp(best, .8).normalize(); // 80% menuju musuh
  return { d, target: !!best };
}
function throwBall(kind, sp) {
  const o = balls.fx ? camera.localToWorld(palmC(new THREE.Vector3())) : aimRay().o, { d: dir } = throwAim(o), S = BALLS[kind], power = clamp(.8 + (sp - MOVES.throwSpeed) * .25, .8, 1.5);
  G.mana = Math.max(0, G.mana - S.mana); ui.spell.textContent = `${S.icon} ${S.name}!`;
  const g = new THREE.Group(), vis = vfx.makeElementBall(kind); vis.g.scale.setScalar(.34 * power); vis.g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().negate()); g.add(vis.g); g.position.copy(o); scene.add(g);
  const rb = vfx.makeRibbon({ color: SPELL_COL[kind], hot: '#ffffff', life: .35, halfW: .11, cap: 36 });
  vfx.spawnOut(o, LITE ? 8 : 18, 3, VC[kind], VC[kind + 'Hot'], { life: .3, drag: 3.5, s0: .035 });
  shots.push({ g, dir, speed: kind === 'bolt' ? 40 : 28, life: 1.6, kind, dmg: kind === 'fire' ? 3 : kind === 'bolt' ? 3 : 2, hit: new Set(), vis, rb, t: 0, onHit: (e, at) => ballHit(kind, e, at, power) });
  G.shake = Math.max(G.shake, .12);
}
function ballHit(kind, e, at, power) {
  impact(kind, at, true);
  if (kind === 'fire') { area(at, 3.4 * power, 3.5 * power, 0, .8); for (const q of enemies) if (Math.hypot(q.g.position.x - at.x, q.g.position.z - at.z) < 3.4 * power + q.r * .6) q.burn = 3; G.shake = Math.max(G.shake, .3); }
  if (kind === 'bolt') { // lompat ke musuh terdekat berikutnya
    let from = e, left = 3; const used = new Set([e]);
    while (left-- > 0) { let n = null, bd = 9; for (const q of enemies) { if (used.has(q)) continue; const d = Math.hypot(q.g.position.x - from.g.position.x, q.g.position.z - from.g.position.z); if (d < bd) { bd = d; n = q; } } if (!n) break; used.add(n); const a = tmpV.copy(from.g.position).setY(1.3), b2 = tmpD.copy(n.g.position).setY(1.3); zap(a, b2); damage(n, 2.5); if (enemies.includes(n)) impact('bolt', b2.clone(), false); from = n; }
  }
  if (kind === 'water') { area(at, 2.6 * power, 1.5, 3.2, 1.6); for (const q of enemies) { if (q.burn > 0 && Math.hypot(q.g.position.x - at.x, q.g.position.z - at.z) < 2.6 * power + q.r) q.burn = 0; } vfx.spawnOut(at, LITE ? 10 : 24, 4, VC.water, VC.waterHot, { life: .6, grav: 5, drag: 1.2, s0: .06 }); }
}
function zap(a, b) { const n = 10; for (let i = 0; i <= n; i++) { const f = i / n; vfx.emitTrail(tmpW.set(a.x + (b.x - a.x) * f + rnd(-.25, .25), a.y + (b.y - a.y) * f + rnd(-.25, .25), a.z + (b.z - a.z) * f + rnd(-.25, .25)), 2, VC.bolt, VC.boltHot, .04, .25); } }

// layar → dunia: titik pinch (ruang aspek) ke NDC. Pusat telapak mentah (x dicermin) → x layar = (0.5 - c.x), y = (0.5 - c.y).
const toAspect = (c) => ({ x: (0.5 - c.x) * 2 * camera.aspect, y: (0.5 - c.y) * 2 });
const _sp = new THREE.Vector3();
function screenOf(worldPos) { _sp.copy(worldPos).project(camera); return { x: _sp.x * camera.aspect, y: _sp.y, z: _sp.z }; }
function freezeOn() { G.freeze = true; wasteCharge(); endBall(); ball.reset(); ui.spell.textContent = '🗡️ Cleave: pinch, geser, lepas = tebas'; }
function freezeOff() { G.freeze = false; cutPos = null; }
function cleaveFire(a, b) {
  G.mana = Math.max(0, G.mana - CLEAVE.mana); freezeOff();
  // titik layar → bidang potong dari mata: dua sinar (ujung garis) membentuk bidang
  camera.updateMatrixWorld(); const eye = camera.getWorldPosition(new THREE.Vector3());
  const ray = (p) => new THREE.Vector3(p.x / camera.aspect, p.y, .5).unproject(camera).sub(eye).normalize();
  const ra = ray(a), rb = ray(b), n = new THREE.Vector3().crossVectors(ra, rb).normalize();
  let cut = 0;
  for (const e of enemies.slice()) {
    const c = screenOf(tmpV.set(e.g.position.x, e.g.position.y + 1.4 * e.sc, e.g.position.z)), rad = Math.min(.9, (2.0 * e.sc) / Math.max(1.5, eye.distanceTo(e.g.position)) * 1.6);
    if (c.z > 1 || c.z < -1) continue;
    if (cutHits({ x: c.x, y: c.y }, rad * .9, a, b)) { cut++; splitGolem(e, n, eye); }
  }
  vfx.spawnOut(eye.clone().addScaledVector(ra, 2.2), LITE ? 8 : 18, 3, VC.wind, VC.windHot, { life: .3, s0: .04 });
  slashFx(a, b); G.shake = Math.max(G.shake, .3); ui.spell.textContent = cut ? `🗡️ Cleave! ${cut} terbelah` : '🗡️ Cleave! (tidak kena)';
}
// goresan putih di layar saat tebasan muncul
let slash = null; function slashFx(a, b) { slash = { a, b, t: 0 }; }
function splitGolem(e, n, eye) {
  const wasBig = e.big, pos = e.g.position.clone(), ry = e.g.rotation.y, sc = e.sc;
  if (wasBig) { damage(e, CLEAVE.damage); if (enemies.includes(e)) { e.hit = .3; impact('wind', tmpD.copy(pos).setY(1.4), true); return; } }
  else damage(e, 99);
  // golem asli sudah masuk daftar 'dying'; ganti dengan dua belahan visual yang dipotong bidang dari mata lewat garis, lalu terpental ke dua sisi
  const di = dying.indexOf(e); if (di >= 0) dying.splice(di, 1); scene.remove(e.g);
  for (const sign of [1, -1]) {
    const gm = buildGolem({ big: wasBig }), g = gm.root; g.scale.setScalar(sc); g.position.copy(pos); g.rotation.y = ry; scene.add(g);
    g.updateMatrixWorld(true); const nk = n.clone().multiplyScalar(-sign), pl = new THREE.Plane().setFromNormalAndCoplanarPoint(nk, eye), lpl = pl.clone().applyMatrix4(new THREE.Matrix4().copy(g.matrixWorld).invert()); // sisi positif (arah nk) dipertahankan
    g.traverse((o) => { if (o.isMesh && o.material) { o.material = o.material.clone(); o.material.clippingPlanes = [pl]; o.material.side = THREE.DoubleSide; } });
    gm.apply(deathPose(0)); gm.shadow.visible = false; halves.push({ g, gm, pl, lpl, nk, eye: eye.clone(), p0: pos.clone(), v: nk.clone().multiplyScalar(2.6).add(new THREE.Vector3(0, 2.2, 0)), spin: sign * rnd(.6, 1.4), t: 0 }); // terlempar MENJAUHI garis (ke sisi yang dipertahankan)
  }
  burst(tmpV.copy(pos).setY(1.2), '#ffffff', 14, 6, .5);
}
function updateHalf(h, dt) {
  h.t += dt; h.v.y -= 11 * dt; h.g.position.addScaledVector(h.v, dt);
  if (h.g.position.y < 0) { h.g.position.y = 0; h.v.y *= -.2; h.v.x *= .6; h.v.z *= .6; }
  if (h.g.position.y > .05) h.g.rotation.z += h.spin * dt;
  h.g.updateMatrixWorld(true); h.pl.copy(h.lpl).applyMatrix4(h.g.matrixWorld); // bidang potong dikunci ke belahan (ikut bergeser DAN berputar)
  { const k = Math.min(1, h.t / .7), e = k * k, P = deathPose(0), D = deathPose(.65); const lerp = (a, b) => a + (b - a) * e; // lengan & kaki lemas dan jatuh terkulai
    h.gm.apply({ ...P, alx: lerp(0, D.alx), arx: lerp(0, D.arx), alz: lerp(0, .6), arz: lerp(0, .6), ale: lerp(0, -.8), are: lerp(0, -.8), llh: lerp(0, -.7), lrh: lerp(0, -.5), llk: lerp(0, 1.1), lrk: lerp(0, 1) }); }
  if (h.t > 1.1) { const o = Math.max(0, 1 - (h.t - 1.1) / .6); h.g.traverse((m) => { if (m.isMesh && m.material) { m.material.transparent = true; m.material.opacity = o; } }); }
  if (h.t > 1.7) { scene.remove(h.g); halves.splice(halves.indexOf(h), 1); }
}
function drawCut() {
  const W = cutCv.width, H = cutCv.height, c = cutCx; c.clearRect(0, 0, W, H);
  const px = (p) => [(p.x / camera.aspect * .5 + .5) * W, (1 - (p.y * .5 + .5)) * H];
  if (G.freeze) {
    c.fillStyle = 'rgba(110,150,255,.12)'; c.fillRect(0, 0, W, H);
    const f = cleave.left / CLEAVE.maxFreeze; c.fillStyle = 'rgba(255,255,255,.7)'; c.fillRect(W * .5 - 90, 14, 180 * f, 4);
    if (cutPos) { const [x, y] = px(cutPos); c.strokeStyle = 'rgba(255,255,255,.8)'; c.lineWidth = 2; c.beginPath(); c.arc(x, y, 12, 0, 7); c.stroke(); }
    const a = cleave.a, b = cleave.b; if (a && b) { const [x1, y1] = px(a), [x2, y2] = px(b); c.lineCap = 'round'; c.strokeStyle = 'rgba(120,200,255,.35)'; c.lineWidth = 14; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); c.strokeStyle = '#fff'; c.lineWidth = 3; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); c.fillStyle = '#fff'; c.beginPath(); c.arc(x1, y1, 6, 0, 7); c.fill(); }
  }
  if (slash) { slash.t += 1 / 60; const k = 1 - slash.t / .28; if (k <= 0) slash = null; else { const [x1, y1] = px(slash.a), [x2, y2] = px(slash.b); c.lineCap = 'round'; c.strokeStyle = `rgba(255,255,255,${k})`; c.lineWidth = 10 * k + 2; c.shadowColor = '#9fe8ff'; c.shadowBlur = 24; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); c.shadowBlur = 0; } }
}

function startBall(kind) {
  endBall(); const g = new THREE.Group(), vis = vfx.makeElementBall(kind); vis.g.scale.setScalar(.075); g.add(vis.g); camera.add(g);
  balls.fx = { g, vis, kind, locked: false }; ui.spell.textContent = `${BALLS[kind].icon} ${BALLS[kind].name}: goyangkan tangan = ganti · kepal = kunci`;
}
function switchBall(kind) { const was = balls.fx && balls.fx.locked; startBall(kind); if (balls.fx) balls.fx.locked = !!was; vfx.spawnOut(camera.localToWorld(palmC(tmpW)), LITE ? 8 : 16, 2.2, VC[kind], VC[kind + 'Hot'], { life: .35, drag: 3, s0: .035 }); }
function handleCaster(dt) {
  const t = G.t; let pose = 'none';
  if (inp.src === 'demo') pose = keys.has('Digit1') ? 'wind' : keys.has('Digit2') ? 'spear' : keys.has('Digit3') ? 'sun' : keys.has('Digit4') ? 'frost' : keys.has('Digit5') ? 'point' : keys.has('Digit6') ? 'ballup' : 'open';
  else if (inp.right && t - inp.rightT < HOLD) { pose = classifyRight(inp.right.w, curPose); if (isPalmUp(inp.right.w, ball.state !== 'idle')) pose = 'ballup'; }
  curPose = pose;
  const rc = inp.right ? palmCenter(inp.right.img) : null;
  if (rc && prevRC && dt > 0) rightSpeed = rightSpeed * .6 + (Math.hypot(rc.x - prevRC.x, rc.y - prevRC.y) / dt) * .4; else rightSpeed *= .8; prevRC = rc;
  // kecepatan tangan di ruang kamera orang pertama (depan = -z), dihaluskan
  if (handR.seen && dt > 0) { const j = handR.J[9]; if (balls.has) { const k = .5; handV = { x: handV.x * (1 - k) + (j.x - balls.prev.x) / dt * k, y: handV.y * (1 - k) + (j.y - balls.prev.y) / dt * k, z: handV.z * (1 - k) + (j.z - balls.prev.z) / dt * k }; } balls.prev.copy(j); balls.has = true; } else { handV = { x: 0, y: 0, z: 0 }; balls.has = false; }
  if (inp.src === 'demo') handV = keys.has('Space') ? { x: 0, y: 0, z: -3.6 } : { x: 0, y: 0, z: 0 };
  const okHand = !!(inp.right && t - inp.rightT < HOLD);
  const speed3 = inp.src === 'demo' ? (keys.has('Space') ? 3 : 0) : handSpeed(handV), rawFist = pose === 'spear' || (inp.src === 'demo' && (keys.has('KeyF') || keys.has('Space')));
  const fist = latch.filter(rawFist, dt); // kepalan sisa setelah lempar/pukul diabaikan sampai tangan dibuka sekali
  diag.pose = pose; diag.speed = speed3; diag.peak = Math.max(diag.peak * Math.exp(-dt / 1.2), speed3); diag.up = inp.right ? palmUpScore(inp.right.w) : 0; diag.ball = ball.state; diag.fist = rawFist;

  // --- Cleave (membekukan dunia)
  {
    const demo = inp.src === 'demo', pinch = demo ? mouseDown : okHand && isPinch(inp.right.w, cleave.a != null), pos = demo ? { x: (mouse.x * 2 - 1) * camera.aspect, y: -(mouse.y * 2 - 1) } : okHand && rc ? toAspect(rc) : null;
    // titik pinch = tengah ujung jempol & telunjuk pada TANGAN 3D YANG TAMPIL (rig, sudah dihaluskan), diproyeksikan ke layar → garis mulai tepat di jari yang terlihat
    let pp = pos;
    if (inp.src !== 'demo' && handR.seen) { tmpW.copy(handR.J[4]).add(handR.J[8]).multiplyScalar(.5); camera.localToWorld(tmpW); const q = screenOf(tmpW); pp = { x: q.x, y: q.y }; }
    if (pinch && pp) cutPos = pp;
    const ev = cleave.update({ point: pose === 'point' && cleave.state === 'idle', pinch, pos: pp, lost: !okHand, fist: fist, mana: G.mana, dt });
    for (const e of ev) {
      if (e.type === 'enter') freezeOn();
      if (e.type === 'fire') cleaveFire(e.a, e.b);
      if (e.type === 'cancel') { freezeOff(); ui.spell.textContent = `Cleave batal (${e.reason})`; }
      if (e.type === 'short') ui.spell.textContent = 'Garis terlalu pendek, geser lebih jauh';
    }
    if (G.freeze) return; // tahap beku: hanya Cleave yang dibaca
  }

  // --- pukulan: kepalan melesat ke depan ke arah golem yang terjangkau
  const near = (G.mode === 'play' && !G.freeze) ? nearestInReach() : null, ph = pun.update(fist && okHand, handV, dt, !!near);
  if (ph && near) { wasteCharge(); doPunch(ph.speed, near); latch.arm(); }

  // --- bola elemen: telapak ke atas, goyang = ganti, kepal = kunci, ayun = lempar
  const sh = okHand && inp.right ? (shX.update(handV.x * 0 + (handR.seen ? handR.J[9].x : 0), t) | shY.update(handR.seen ? handR.J[9].y : 0, t)) : 0;
  const bev = ball.update({ palmUp: pose === 'ballup' && okHand && !fist, fist: fist && okHand, shake: !!sh, speed: speed3, fw: inp.src === 'demo' ? speed3 : -handV.z * MOVES.fwWeight, mana: G.mana, dt });
  for (const e of bev) {
    if (e.type === 'spawn') { wasteCharge(); startBall(e.element); }
    if (e.type === 'switch') { switchBall(e.element); }
    if (e.type === 'lock') { if (balls.fx) { balls.fx.locked = true; vfx.spawnOut(camera.localToWorld(palmC(tmpW)), LITE ? 6 : 12, 1.5, VC[e.element], VC[e.element + 'Hot'], { life: .25, drag: 4, s0: .03 }); } ui.spell.textContent = `${BALLS[e.element].icon} Terkunci: ayunkan tangan untuk melempar`; }
    if (e.type === 'throw') { throwBall(e.element, e.speed); endBall(); latch.arm(); }
    if (e.type === 'cancel') { endBall(); if (e.reason === 'mana') ui.spell.textContent = 'Mana tidak cukup'; }
  }
  if (balls.fx) { const f = balls.fx; palmC(f.g.position); if (!f.locked) f.g.position.y += .075; f.vis.update(G.wt, f.locked ? 1 : 0); f.g.scale.setScalar(f.locked ? .75 : 1); camera.localToWorld(tmpW.copy(f.g.position)); if (Math.random() < .6) vfx.spawnInward(tmpW, .2, VC[f.kind], VC[f.kind + 'Hot'], 1, .3); }
  const casterPose = ball.state !== 'idle' || (pose === 'spear' && latch.on) ? 'none' : pose; // kepalan sisa (kunci aktif) tidak boleh memulai Tombak Petir
  const ev = caster.update(casterPose, dt, G.mana, { speed: rightSpeed });
  for (const e of ev) {
    if (e.type === 'start') { startCharge(e.spell); ui.spell.textContent = `${SPELLS[e.spell].icon} ${SPELLS[e.spell].name}: lepas pose untuk melepaskan`; }
    if (e.type === 'release') { release(e.spell, e.charge); endCharge(); }
    if (e.type === 'cancel') { endCharge(); ui.spell.textContent = 'Terlalu singkat, tahan lebih lama'; }
  }
  if (chargeFx) {
    const f = chargeFx, ch = chargeState(caster.charge, SPELLS[f.spell].minCharge), c = clamp(caster.charge, 0, 1.5);
    f.g.position.copy(handR.J[9]).add(new THREE.Vector3(0, .02, -.06));
    if (f.spell === 'spear' && inp.src !== 'demo') { const sd = aimSpear(handR.J).dir; f.g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), new THREE.Vector3(sd.x, sd.y, sd.z)); }
    // tahap "charge": partikel tersedot ke telapak, makin deras seiring level
    camera.localToWorld(tmpW.copy(f.g.position));
    const sc = vfx.spawnCount(LITE ? ch.rate * .45 : ch.rate, dt, f.carry || 0); f.carry = sc.carry;
    vfx.spawnInward(tmpW, .22 + ch.level * .2, VC[f.spell], VC[f.spell + 'Hot'], sc.n, .4);
    // sinyal siap: denyut + kilat kecil tepat saat charge cukup untuk dilepas
    if (crossedReady(f.prev, caster.charge, SPELLS[f.spell].minCharge)) { f.pulse = 1; vfx.spawnOut(tmpW, LITE ? 8 : 16, 1.6, VC[f.spell], VC[f.spell + 'Hot'], { life: .3, drag: 4, s0: .03 }); }
    f.prev = caster.charge; f.pulse = Math.max(0, f.pulse - dt * 4);
    const base = .3 + ch.level * .5 + f.pulse * .6 + Math.sin(G.t * 20) * .04;
    f.orb.scale.setScalar(base); f.halo.scale.setScalar(base * (1.6 + f.pulse)); f.halo.material.opacity = .18 + ch.level * .25 + f.pulse * .35; f.light.intensity = 1 + ch.level * 2.5 + f.pulse * 3;
    if (f.g.userData.spear) f.g.userData.spear.update(G.t);
    if (f.spell === 'sun') {
      const ar = aimRay(), gp = groundPoint(ar.o, ar.d), old = f.g.userData.target; if (old) gp.lerp(old, .55); f.g.userData.target = gp;
      const mk = f.g.userData.marker, cl = f.g.userData.column; mk.g.position.copy(gp).setY(.07); mk.update(G.t, ch.level); cl.g.position.copy(gp); cl.set(.12 + ch.level * .2);
      if (Math.random() < .5) vfx.spawnInward(tmpV.copy(gp).setY(.3), 1.6, VC.sun, VC.sunHot, 1, .5);
    }
  } else if (inp.src !== 'demo' && !inp.right) ui.spell.textContent = 'Angkat tangan kanan untuk sihir';
}

// ------------------------------------------------------------------ loop
function resize() { const w = innerWidth, h = innerHeight; cutCv.width = w; cutCv.height = h; renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w / h < 1 ? 85 : 70; camera.updateProjectionMatrix(); vfx.setViewport(h * renderer.getPixelRatio(), camera.fov); }
addEventListener('resize', resize); resize();
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame); frameCount++;
  const dt = Math.min(.05, (now - last) / 1000); last = now; G.t += dt; const wd = G.freeze ? 0 : dt; G.wt += wd; // wd = waktu dunia (0 saat Cleave membekukan)
  readCam(now);
  if (G.mode === 'calib') calibrate(dt); else if (G.mode === 'play') tick(dt);
  worldT.value = G.t; if (fireflies) fireflies(G.t);
  vfx.update(wd, G.wt);
  for (const f of fxs.slice()) { f.life -= wd; if (f.ringLife) { const s = f.m.scale.x + f.grow * wd; f.m.scale.setScalar(s); f.m.material.opacity = clamp(f.life / f.ringLife, 0, 1) * (f.flash ? 1 : .8); } else if (!f.still) { f.v.y -= 9 * wd; f.m.position.addScaledVector(f.v, wd); } if (f.life <= 0) { scene.remove(f.m); fxs.splice(fxs.indexOf(f), 1); } }
  camera.rotation.set(P.pitch, P.yaw, 0);
  camera.position.set(P.x, 1.7, P.z);
  if (G.shake > 0) { G.shake -= dt; camera.position.x += rnd(-.04, .04) * G.shake * 2; camera.position.y += rnd(-.04, .04) * G.shake * 2; }
  { const v = clamp(Math.abs(mv) * .5 + Math.abs(yawV) * .35, 0, .75); vigK += (v - vigK) * (1 - Math.exp(-dt / .25)); vig.style.opacity = vigK.toFixed(2); }
  renderer.render(scene, camera);
  drawCut();
  if (inp.src === 'cam' && G.mode !== 'menu') drawPip();
}
function calibrate(dt) {
  G.calibT += dt; const f = inp.face;
  if (f && G.t - (inp.faceT || 0) < .3) G.calib.push({ ...f });
  ui.spell.textContent = f ? `Hadap lurus ke layar… ${Math.max(0, Math.ceil(2 - G.calibT))}` : 'Wajahmu belum terlihat, hadap kamera';
  if (G.calibT >= 2) { if (look.calibrate(G.calib)) { G.mode = 'play'; begin(); if (!G.practice) toast('Tangan kiri = gerak · Tangan kanan = sihir · Menoleh = putar', 3200); } else { G.calibT = 0; G.calib = []; } }
}
// ------------------------------------------------------------------ golem: mesin state + animasi bertahap
const _fr = new THREE.Frustum(), _pm = new THREE.Matrix4(), _bs = new THREE.Sphere(); let frustumFrame = -1;
function inView(e) { // seluruh golem = satu bola; di luar pandangan → tidak digambar & animasi rig dilewati (logika gerak tetap jalan)
  if (frustumFrame !== frameCount) { frustumFrame = frameCount; camera.updateMatrixWorld(); _pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); _fr.setFromProjectionMatrix(_pm); }
  _bs.center.set(e.g.position.x, e.g.position.y + 1.4 * e.sc, e.g.position.z); _bs.radius = 2.6 * e.sc; return _fr.intersectsSphere(_bs);
}
let frameCount = 0;
function updateGolem(e, dt) {
  const p = e.g.position, dx = P.x - p.x, dz = P.z - p.z, d = Math.hypot(dx, dz), gm = e.gm;
  e.slow = Math.max(0, e.slow - dt); e.hit = Math.max(0, e.hit - dt); e.hurtT += dt; e.idleT += dt; e.st += dt;
  if (e.burn > 0) { e.burn -= dt; e.burnT = (e.burnT || 0) + dt; if (inView(e)) vfx.emitTrail(tmpV.set(p.x, 1.1 * e.sc, p.z), LITE ? 0 : 1, VC.fire, VC.fireHot, .35 * e.sc, .45); if (e.burnT >= .5) { e.burnT = 0; damage(e, .7); if (e.state === 'dead') return; } }
  const turn = Math.atan2(dx, dz); let dy = turn - e.g.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); e.g.rotation.y += dy * Math.min(1, dt * (e.state === 'attack' ? 2 : 5));
  const slowK = e.slow > 0 ? .4 : 1;
  let pose;
  if (e.state === 'spawn') { pose = spawnPose(e.st); if (e.st >= SPAWN_T) { e.state = e.dummy ? 'idle' : 'walk'; e.st = 0; } }
  else if (e.dummy) { pose = idlePose(e.idleT); }
  else if (e.state === 'walk') {
    if (d > 2.4) { const v = e.speed * slowK * dt; p.x += dx / d * v; p.z += dz / d * v; e.walk += v / (e.big ? 3.2 : 2.5); }
    else { e.state = 'attack'; e.st = 0; e.dealt = false; }
    pose = walkPose(e.walk);
  } else if (e.state === 'attack') {
    const t = e.st * slowK; e.st += (slowK - 1) * dt; // melambat saat terkena es
    pose = attackPose(t);
    if (!e.dealt && t >= ATTACK.impactT) {
      e.dealt = true; const front = new THREE.Vector3(Math.sin(e.g.rotation.y), 0, Math.cos(e.g.rotation.y)).multiplyScalar(1.7 * e.sc).add(p);
      ring(front.setY(0), '#ffb04a', 3.2 * e.sc, .5); burst(front.clone().setY(.3), '#8a8fa0', 10, 4, .6);
      if (Math.hypot(P.x - front.x, P.z - front.z) < 3.2 * e.sc) { G.hp -= e.big ? 16 : 9; G.shake = .4; burst(tmpV.set(P.x, 1.2, P.z), '#ff4d6d', 8, 3); } else G.shake = Math.max(G.shake, .12);
    }
    if (t >= ATTACK.total) { e.state = 'walk'; e.st = 0; }
  }
  if (e.state !== 'spawn' && !e.dummy && e.hurtT < HURT_T) pose = addDelta(pose, hurtPose(e.hurtT), 1);
  else if (e.dummy && e.hurtT < HURT_T) pose = addDelta(pose, hurtPose(e.hurtT), 1);
  const vis = inView(e); e.g.visible = vis;
  if (vis) { gm.apply(pose); const glow = e.state === 'attack' ? attackGlow(e.st) : 0.2; gm.tint({ flash: e.hit > 0 ? 1 : 0, ice: e.slow > 0 ? Math.min(1, e.slow) : 0, glow }); }
}

function tick(dt) {
  const t = G.t;
  // --- kepala: menoleh = putar, dongak/tunduk = lihat atas/bawah
  if (inp.src === 'cam') { const fresh = inp.face && t - (inp.faceT || 0) < .5; const r = look.update(fresh ? inp.face : null, dt); yawV += (r.yawRate - yawV) * (1 - Math.exp(-dt / .22)); P.yaw += yawV * dt; pitchS += (r.pitch - pitchS) * (1 - Math.exp(-dt / .14)); P.pitch = pitchS; }
  else { yawV = 0; P.yaw -= clamp((mouse.x - .5) * 2, -1, 1) * Math.abs(mouse.x - .5) * 4 * dt * (Math.abs(mouse.x - .5) > .06 ? 1 : 0); P.pitch = clamp(-(mouse.y - .5) * 1.6, -.9, .9); }
  // --- tangan: sendi 3D
  let jl = null, jr = null, lm = { move: 0 };
  if (inp.src === 'demo') {
    const w = keys.has('KeyW'), s = keys.has('KeyS'), p = curPose;
    const L = synthHand({ side: 'left', mx: .22, palmToCamera: !s, cy: .6, tilt: 10, ext: w || s ? {} : { index: false, middle: false, ring: false, pinky: false } });
    const rp = { wind: 'wind', spear: null, sun: 'sun', frost: 'frost' }[p];
    const fistDemo = p === 'spear' || keys.has('KeyF') || keys.has('Space'), pointDemo = p === 'point';
    const R = synthHand({ side: 'right', mx: .78, cy: .58, tilt: 35, pinch: rp || null, ext: fistDemo ? { index: false, middle: false, ring: false, pinky: false } : pointDemo ? { middle: false, ring: false, pinky: false } : p === 'sun' ? { index: true } : {} });
    inp.left = { img: L.img, w: L.w }; inp.right = { img: R.img, w: R.w }; inp.leftT = inp.rightT = t;
    lm = { move: (w ? 1 : 0) - (s ? .6 : 0) };
  } else if (inp.left && t - inp.leftT < HOLD) lm = leftMove(inp.left.img, inp.left.w);
  const okL = inp.left && t - inp.leftT < .1, okR = inp.right && t - inp.rightT < HOLD;
  if (okL) jl = rigJoints(inp.left.img, inp.left.w); if (okR) jr = rigJoints(inp.right.img, inp.right.w);
  handL.set(okL ? jl : null, dt); handR.set(jr, dt);
  // --- gerak maju/mundur (tangan kiri)
  // tangan kiri tidak terlihat → berhenti (bukan meluncur terus)
  // perintah gerak harus stabil ±0.15 dtk sebelum dipakai (pose yang berkedip tidak membuat badan tersentak)
  if (!okL) { mv = 0; mvC = 0; mvCT = 0; } else { if (Math.sign(lm.move) === Math.sign(mvC) && Math.abs(lm.move - mvC) < .5) mvCT = 0; else { mvCT += dt; if (mvCT >= .15) { mvC = lm.move; mvCT = 0; } } mv += (mvC - mv) * (1 - Math.exp(-dt / .3)); }
  const sp = G.freeze ? 0 : 5 * mv; P.x += -Math.sin(P.yaw) * sp * dt; P.z += -Math.cos(P.yaw) * sp * dt;
  const rr = Math.hypot(P.x, P.z); if (rr > ARENA - 2) { P.x *= (ARENA - 2) / rr; P.z *= (ARENA - 2) / rr; }
  // --- sihir (tangan kanan)
  handleCaster(dt);
  const wdt = G.freeze ? 0 : dt; // waktu dunia: 0 selama Cleave membekukan
  G.mana = G.practice ? 100 : Math.min(100, G.mana + 8 * wdt);
  if (G.practice) {
    for (const el of $('guide').querySelectorAll('[data-p]')) el.classList.toggle('on', el.dataset.p === curPose);
    if (frameCount % 6 === 0) $('diag').textContent = `pose  ${diag.pose}${diag.fist ? ' (kepal)' : ''}\ntelapak↑ ${diag.up.toFixed(2)}  (masuk ≥0.60)\nkecepatan ${diag.speed.toFixed(2)}  puncak ${diag.peak.toFixed(2)}\nambang lempar/pukul ${MOVES.throwSpeed.toFixed(1)}\nbola ${diag.ball}  ·  kunci ${latch.on ? 'ya' : 'tidak'}`;
    G.pT -= wdt; const want = 5; if (enemies.length < want && G.pT <= 0) { const k = enemies.length, an = -Math.PI / 2 + (k - 2) * .5 + (Math.random() - .5) * .2, d = 9 + Math.random() * 12; spawnEnemy(k === 4, { x: P.x + Math.cos(an) * d, z: P.z + Math.sin(an) * d }); G.pT = .6; }
  }
  // --- musuh
  if (!G.practice && G.toSpawn > 0 && (G.spawnT -= wdt) <= 0) { spawnEnemy(G.wave >= 3 && Math.random() < .25); G.toSpawn--; G.spawnT = Math.max(.7, 2 - G.wave * .12); }
  if (!G.practice && G.toSpawn === 0 && enemies.length === 0) nextWave();
  if (!G.freeze) for (const e of enemies.slice()) updateGolem(e, dt);
  for (const e of dying.slice()) { e.st += wdt; e.gm.apply(deathPose(e.st)); e.gm.tint({ flash: 0, ice: 0, glow: 0 }); e.gm.shadow.material.opacity = Math.max(0, .28 * (1 - e.st / DEATH_T)); if (e.st >= DEATH_T) { scene.remove(e.g); dying.splice(dying.indexOf(e), 1); } }
  // --- proyektil
  for (const s of shots.slice()) {
    s.life -= wdt; s.t += wdt; s.g.position.addScaledVector(s.dir, s.speed * wdt); if (s.vis) s.vis.update(G.t);
    vfx.pushRibbon(s.rb, s.g.position, G.wt); vfx.emitTrail(s.g.position, LITE ? 1 : 2, VC[s.kind], VC[s.kind + 'Hot'], s.kind === 'spear' ? .12 : .18, .3);
    let dead = s.life <= 0 || s.g.position.y < 0;
    for (const e of enemies.slice()) {
      if (s.hit.has(e)) continue; const c = e.g.position, dd = Math.hypot(c.x - s.g.position.x, c.z - s.g.position.z, (c.y + 1) - s.g.position.y);
      if (dd < e.r + .6) {
        s.hit.add(e); damage(e, s.dmg); impact(s.kind, s.g.position.clone(), false);
        if (s.kind === 'spear') { area(s.g.position, 3, 4); impact('spear', s.g.position.clone(), true); G.shake = Math.max(G.shake, .25); dead = true; break; }
        if (s.onHit) { s.onHit(e, s.g.position.clone()); dead = true; break; }
      }
    }
    if (dead) { if (s.kind === 'spear') vfx.spawnOut(s.g.position, LITE ? 8 : 16, 5, VC.spear, VC.spearHot, { life: .4, drag: 2.5, s0: .05 }); vfx.dropRibbon(s.rb); scene.remove(s.g); shots.splice(shots.indexOf(s), 1); }
  }
  for (const s of strikes.slice()) {
    s.t += wdt; const k = clamp(s.t / s.delay, 0, 1);
    if (!s.done) { s.cl.set(.3 + k * .7); if (Math.random() < .6) vfx.spawnInward(tmpV.copy(s.at).setY(.3), 2.4 - k * 1.4, VC.sun, VC.sunHot, 1, .45); }
    if (!s.done && s.t >= s.delay) { s.done = true; area(s.at, 3.2, s.dmg, 0, 1.5); impact('sun', tmpD.copy(s.at).setY(.6), true); vfx.spawnOut(tmpD.copy(s.at).setY(.4), LITE ? 18 : 40, 9, VC.sun, VC.sunHot, { life: .9, grav: 5, drag: 1.2, s0: .07, up: 5 }); G.shake = .5; s.hitT = s.t; }
    if (s.done) { const q = (s.t - s.hitT) / .5; s.cl.set(Math.max(0, 1 - q)); }
    if (s.done && s.t - s.hitT >= .5) { scene.remove(s.cl.g); strikes.splice(strikes.indexOf(s), 1); }
  }
  for (const h of halves.slice()) updateHalf(h, wdt);
  for (const n of novas.slice()) { n.t += wdt; const k = clamp(n.t / n.life, 0, 1); n.nv.set(k, k < .55 ? 1 : 1 - (k - .55) / .45); if (n.t >= n.life) { scene.remove(n.nv.g); novas.splice(novas.indexOf(n), 1); } }
  ui.hp.style.width = `${clamp(G.hp, 0, 100)}%`; ui.mana.style.width = `${clamp(G.mana, 0, 100)}%`; ui.score.textContent = G.score; ui.wave.textContent = G.wave;
  if (G.practice) G.hp = 100; else if (G.hp <= 0) gameOver();
}
function drawPip() {
  const c = ui.pip.getContext('2d'), w = ui.pip.width, h = ui.pip.height;
  c.save(); c.translate(w, 0); c.scale(-1, 1); c.drawImage(video, 0, 0, w, h); c.restore(); c.fillStyle = 'rgba(0,0,0,.2)'; c.fillRect(0, 0, w, h);
  c.font = '700 12px sans-serif'; c.fillStyle = '#9fe8ff'; c.fillText('KIRI: GERAK', 6, 14); c.fillStyle = '#ffd36b'; c.fillText('KANAN: SIHIR', w - 82, 14);
  for (const [h2, col] of [[inp.left, '#9fe8ff'], [inp.right, '#ffd36b']]) if (h2 && G.t - (h2 === inp.left ? inp.leftT : inp.rightT) < .5) { const p = palmCenter(h2.img); c.fillStyle = col; c.beginPath(); c.arc(p.x * w, p.y * h, 7, 0, 7); c.fill(); }
}

// ------------------------------------------------------------------ menu
$('go-demo').onclick = () => startGame('demo');
$('go-practice').onclick = async () => {
  const r = await askCamera({ session: cam, afterOpen: async () => { await loadModels(); try { lowLightTune(cam.stream.getVideoTracks()[0]); } catch {} } });
  startGame(r === 'ok' ? 'cam' : 'demo', true);
};
{ const gd = $('guide'), tg = $('guide-toggle'), fold = (f) => { gd.classList.toggle('folded', f); tg.textContent = f ? 'Tampilkan' : 'Sembunyikan'; tg.setAttribute('aria-expanded', String(!f)); };
  tg.onclick = () => fold(!gd.classList.contains('folded')); fold(matchMedia('(max-width: 700px), (max-height: 520px)').matches); } // di HP mulai terlipat
$('exit-practice').onclick = () => { $('guide').hidden = true; ui.hud.hidden = true; $('menu').hidden = false; G.mode = 'menu'; G.practice = false; handL.set(null); handR.set(null); endCharge(); };
$('go-cam').onclick = async () => {
  const r = await askCamera({ session: cam, afterOpen: async () => { await loadModels(); try { lowLightTune(cam.stream.getVideoTracks()[0]); } catch {} } });
  startGame(r === 'ok' ? 'cam' : 'demo');
};
$('again').onclick = () => startGame(inp.src, false);
$('to-menu').onclick = () => { $('over').hidden = true; $('menu').hidden = false; G.mode = 'menu'; handL.set(null); handR.set(null); };
$('best').textContent = best();
requestAnimationFrame(frame);
if (Q.has('debug')) window.__game = { fire(spell, o, d, ch = 1) { aimOverride = { o: o.clone(), d: d.clone().normalize() }; try { release(spell, ch); } finally { aimOverride = null; } }, vfx, novas, renderer, dying, updateGolem, shots, G, P, inp, enemies, look, caster, startGame, handL, handR, camera, scene, synthHand, diag, screenOf, ball, cleave, halves, resetMoves, throwBall, doPunch, cleaveFire, nearestInReach, spawnEnemy, keys, get pose() { return curPose; }, get mv() { return mv; } };
