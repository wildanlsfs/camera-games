// Penyihir Tangan: arena fantasi 3D. Tangan KIRI = joystick (maju/mundur/samping), tangan KANAN = pola sihir.
import * as THREE from 'three';
import { SPELLS, handShape, createCaster, assignHands, createStick, palmPoint } from './gesture.js';
import { CameraSession, askCamera } from './cam-access.js';
import { lowLightTune } from './cam-light.js';

const Q = new URLSearchParams(location.search);
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const UA = navigator.userAgent || '';
const LITE = Q.get('lite') === '1' || (Q.get('lite') !== '0' && /Android/i.test(UA) && /\bTV\b|BRAVIA|SmartTV|AFT[A-Z0-9]+|Chromecast|MiBOX|Mi Box|GoogleTV|AndroidTV/i.test(UA));

// ------------------------------------------------------------------ scene
const canvas = $('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !LITE });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, LITE ? 1 : 1.5));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = !LITE;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#1a1240');
scene.fog = new THREE.Fog('#2a1a5e', 18, 60);
const camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 200);

scene.add(new THREE.HemisphereLight('#b8a8ff', '#2a3a2a', 1.1));
const moon = new THREE.DirectionalLight('#d8d0ff', 1.6); moon.position.set(-10, 20, 8); moon.castShadow = !LITE;
Object.assign(moon.shadow.camera, { left: -25, right: 25, top: 25, bottom: -25 }); moon.shadow.mapSize.set(1024, 1024);
scene.add(moon);
const toon = (c, o = {}) => new THREE.MeshToonMaterial({ color: c, ...o });
const glowMat = (c) => new THREE.MeshBasicMaterial({ color: c });

// tanah pulau melayang + tepi
const ARENA = 16;
const ground = new THREE.Mesh(new THREE.CylinderGeometry(ARENA + 1, ARENA - 2, 2, 40), toon('#4c8a5c'));
ground.position.y = -1; ground.receiveShadow = true; scene.add(ground);
const rim = new THREE.Mesh(new THREE.ConeGeometry(ARENA - 2, 9, 40), toon('#5b4a7a')); rim.position.y = -6.5; rim.rotation.x = Math.PI; scene.add(rim);
// lingkaran rune di lantai
const runes = new THREE.Mesh(new THREE.RingGeometry(3.2, 3.6, 48), new THREE.MeshBasicMaterial({ color: '#b18cff', transparent: true, opacity: .5, side: THREE.DoubleSide }));
runes.rotation.x = -Math.PI / 2; runes.position.y = 0.02; scene.add(runes);
// kristal yang dilindungi (tengah)
const crystal = new THREE.Group();
const cr = new THREE.Mesh(new THREE.OctahedronGeometry(1.1, 0), toon('#7fe7ff', { emissive: '#2a8fb0', emissiveIntensity: .8 }));
cr.scale.y = 1.7; cr.position.y = 2.2; cr.castShadow = true; crystal.add(cr);
const crLight = new THREE.PointLight('#7fe7ff', 18, 14); crLight.position.y = 2.4; crystal.add(crLight);
const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.5, .8, 8), toon('#8a7ca8')); pedestal.position.y = .4; crystal.add(pedestal);
scene.add(crystal);
// pohon jamur & pilar di pinggir (dekorasi)
const rnd = (a, b) => a + Math.random() * (b - a);
for (let i = 0; i < 14; i++) {
  const a = (i / 14) * Math.PI * 2 + rnd(-.1, .1), r = ARENA - rnd(.5, 2);
  const g = new THREE.Group(); g.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
  if (i % 3 === 0) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(.5, .6, rnd(3, 5), 6), toon('#9b8fc0')); p.position.y = p.geometry.parameters.height / 2; p.castShadow = true; g.add(p);
    const o = new THREE.Mesh(new THREE.SphereGeometry(.35, 10, 8), glowMat('#ffd36b')); o.position.y = p.geometry.parameters.height + .4; g.add(o);
  } else {
    const h = rnd(1.4, 2.6);
    const st = new THREE.Mesh(new THREE.CylinderGeometry(.18, .25, h, 8), toon('#f4ead8')); st.position.y = h / 2; g.add(st);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(rnd(.8, 1.2), 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), toon(i % 2 ? '#ff6fa8' : '#9b6bff', { emissive: i % 2 ? '#5a1035' : '#2a1060', emissiveIntensity: .5 }));
    cap.position.y = h; cap.castShadow = true; g.add(cap);
  }
  scene.add(g);
}
// bintang
{
  const n = 400, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, e = Math.random() * 1.2 + .1, r = 90; pos.set([Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, Math.sin(a) * Math.cos(e) * r], i * 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: '#fff', size: .5, fog: false })));
}

// penyihir (tanpa wajah: kepala bulat polos, topi runcing, jubah)
const wizard = new THREE.Group();
{
  const robe = new THREE.Mesh(new THREE.ConeGeometry(.75, 1.9, 14), toon('#5b3fd6')); robe.position.y = .95; robe.castShadow = true; wizard.add(robe);
  const head = new THREE.Mesh(new THREE.SphereGeometry(.38, 16, 12), toon('#f1c8a0')); head.position.y = 2.15; wizard.add(head);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(.62, .62, .06, 20), toon('#3a2596')); brim.position.y = 2.42; wizard.add(brim);
  const hat = new THREE.Mesh(new THREE.ConeGeometry(.4, 1.1, 16), toon('#3a2596')); hat.position.y = 3.0; hat.rotation.z = .15; wizard.add(hat);
  const star = new THREE.Mesh(new THREE.OctahedronGeometry(.12), glowMat('#ffd36b')); star.position.set(.05, 2.95, .35); wizard.add(star);
  const staff = new THREE.Mesh(new THREE.CylinderGeometry(.05, .05, 2.2, 6), toon('#8a5a3a')); staff.position.set(.6, 1.2, .25); wizard.add(staff);
  const orb = new THREE.Mesh(new THREE.SphereGeometry(.2, 12, 10), glowMat('#b18cff')); orb.position.set(.6, 2.35, .25); wizard.add(orb); wizard.userData.orb = orb;
}
scene.add(wizard);
const shield = new THREE.Mesh(new THREE.SphereGeometry(1.7, 24, 16), new THREE.MeshBasicMaterial({ color: '#8fd8ff', transparent: true, opacity: .28, depthWrite: false }));
shield.position.y = 1.2; shield.visible = false; wizard.add(shield);
// penanda bidik
const reticle = new THREE.Mesh(new THREE.RingGeometry(.45, .6, 32), new THREE.MeshBasicMaterial({ color: '#ffd36b', transparent: true, opacity: .85, side: THREE.DoubleSide, depthWrite: false }));
reticle.rotation.x = -Math.PI / 2; reticle.position.y = .05; scene.add(reticle);

// ------------------------------------------------------------------ musuh: slime bayangan (tanpa wajah)
const enemyGeo = new THREE.SphereGeometry(.7, 16, 12);
const enemies = [];
function spawnEnemy(kind) {
  const big = kind === 'besar';
  const m = new THREE.Mesh(enemyGeo, toon(big ? '#3b1d5e' : '#2c1f4a', { emissive: big ? '#5a1d8a' : '#3a1d6a', emissiveIntensity: .45 }));
  m.scale.setScalar(big ? 1.6 : 1); m.scale.y *= .8; m.castShadow = true;
  const ang = Math.random() * Math.PI * 2;
  m.position.set(Math.cos(ang) * (ARENA - 1), .55 * m.scale.y, Math.sin(ang) * (ARENA - 1));
  const crown = new THREE.Mesh(new THREE.ConeGeometry(.25, .5, 5), glowMat(big ? '#ff4d8a' : '#a46bff')); crown.position.y = .75; m.add(crown);
  scene.add(m);
  enemies.push({ m, hp: big ? 6 : 2, max: big ? 6 : 2, speed: big ? 1.1 : 1.8 + Math.random() * .6, slow: 0, phase: Math.random() * 6, big });
}

// ------------------------------------------------------------------ proyektil & efek
const shots = [], fxs = [];
function fire(kind, from, dir) {
  const isIce = kind === 'es';
  const mesh = isIce ? new THREE.Mesh(new THREE.ConeGeometry(.22, 1.2, 8), glowMat('#bff4ff')) : new THREE.Mesh(new THREE.SphereGeometry(.32, 12, 10), glowMat('#ff8a3a'));
  if (isIce) { mesh.rotation.x = Math.PI / 2; const q = new THREE.Group(); q.add(mesh); q.lookAt(dir); }
  const g = new THREE.Group(); g.add(mesh); g.position.copy(from);
  g.lookAt(from.clone().add(dir));
  const light = new THREE.PointLight(isIce ? '#9fe8ff' : '#ff7a2a', 6, 5); g.add(light);
  scene.add(g);
  shots.push({ g, dir: dir.clone().normalize(), speed: isIce ? 20 : 16, life: 1.6, kind, pierced: new Set() });
}
function burst(pos, color, n = 12, spread = 4) {
  for (let i = 0; i < n; i++) {
    const p = new THREE.Mesh(new THREE.SphereGeometry(.09, 6, 4), glowMat(color)); p.position.copy(pos); scene.add(p);
    fxs.push({ m: p, v: new THREE.Vector3(rnd(-1, 1), rnd(.3, 1.4), rnd(-1, 1)).multiplyScalar(spread), life: .6 });
  }
}
function bolt(target) {
  const pts = []; const top = target.clone(); top.y = 14;
  for (let i = 0; i <= 8; i++) { const p = top.clone().lerp(target, i / 8); if (i && i < 8) { p.x += rnd(-.6, .6); p.z += rnd(-.6, .6); } pts.push(p); }
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: '#fff7a0' }));
  scene.add(line); fxs.push({ m: line, life: .25, still: true });
  burst(target, '#fff7a0', 10, 5);
}

// ------------------------------------------------------------------ input: tangan (MediaPipe Hand Landmarker)
const video = $('cam');
const cam = new CameraSession(video, {});
cam.bindLifecycle && cam.bindLifecycle();
let hands = null, lastVT = -1, lastTs = 0;
const handSrc = document.createElement('canvas'), handCtx = handSrc.getContext('2d');
async function loadHands() {
  if (hands) return;
  const V = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
  const vision = await import(V);
  const files = await vision.FilesetResolver.forVisionTasks(V + '/wasm');
  const mk = (delegate) => vision.HandLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task', delegate },
    runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: .5, minTrackingConfidence: .5,
  });
  try { hands = await mk('GPU'); } catch (_) { hands = await mk('CPU'); }
}
const inp = { left: null, right: null, src: 'demo' };
function readHands(now) {
  if (inp.src !== 'cam' || !hands || video.readyState < 2 || video.currentTime === lastVT) return;
  lastVT = video.currentTime; lastTs = Math.max(now, lastTs + 1);
  const w = LITE ? 256 : 320, h = Math.round(w * (video.videoHeight || 480) / (video.videoWidth || 640));
  if (handSrc.width !== w) { handSrc.width = w; handSrc.height = h; }
  handCtx.drawImage(video, 0, 0, w, h);
  let res; try { res = hands.detectForVideo(handSrc, lastTs); } catch (_) { return; }
  const a = assignHands(res.landmarks || []);
  inp.left = a.left; inp.right = a.right;
}

// tanpa kamera: mouse membidik, WASD/panah bergerak, klik = api, 2 = es, 3 = petir, spasi = perisai
const keys = new Set(); let mouse = { x: .5, y: .5 }, demoCast = null;
addEventListener('keydown', (e) => { keys.add(e.code); if (e.code === 'Digit2') demoCast = 'es'; if (e.code === 'Digit3') demoCast = 'petir'; if (e.code === 'Digit1') demoCast = 'api'; });
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('pointermove', (e) => { mouse = { x: e.clientX / innerWidth, y: e.clientY / innerHeight }; });
canvas.addEventListener('pointerdown', () => { if (inp.src === 'demo') demoCast = 'api'; });

// ------------------------------------------------------------------ game state
const stick = createStick();
const caster = createCaster();
const G = { mode: 'menu', hp: 100, mana: 100, score: 0, wave: 0, toSpawn: 0, spawnT: 0, t: 0, aim: { x: .5, y: .5 }, shake: 0, crystalHp: 100 };
const best = () => { try { return +(localStorage.getItem('penyihir:best') || 0); } catch { return 0; } };
const ui = { hud: $('hud'), hp: $('hp'), mana: $('mana'), score: $('score'), wave: $('wave'), spell: $('spell'), pip: $('pip'), toast: $('toast') };
let toastT = 0;
function toast(s, ms = 1200) { ui.toast.textContent = s; ui.toast.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => ui.toast.classList.remove('show'), ms); }
function startGame(src) {
  inp.src = src; stick.reset(); caster.reset();
  enemies.splice(0).forEach((e) => scene.remove(e.m)); shots.splice(0).forEach((s) => scene.remove(s.g));
  Object.assign(G, { mode: 'play', hp: 100, mana: 100, score: 0, wave: 0, toSpawn: 0, spawnT: 0, t: 0 });
  wizard.position.set(0, 0, 5); nextWave();
  $('menu').hidden = true; $('over').hidden = true; ui.hud.hidden = false; ui.pip.style.display = src === 'cam' ? 'block' : 'none';
}
function nextWave() { G.wave++; G.toSpawn = 3 + G.wave * 2; G.spawnT = 1.5; toast(`Gelombang ${G.wave}`, 1400); }
function gameOver() {
  G.mode = 'over'; ui.hud.hidden = true;
  if (G.score > best()) try { localStorage.setItem('penyihir:best', G.score); } catch {}
  $('final').textContent = G.score; $('best').textContent = best(); $('over-title').textContent = G.score >= best() && G.score > 0 ? 'Rekor baru! ✨' : 'Kristal hancur!'; $('over').hidden = false;
}

// titik bidik layar -> titik di lantai
const ray = new THREE.Raycaster(), floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), aimWorld = new THREE.Vector3();
function aimToWorld(a) {
  ray.setFromCamera(new THREE.Vector2(a.x * 2 - 1, -(a.y * 2 - 1)), camera);
  if (!ray.ray.intersectPlane(floor, aimWorld)) aimWorld.set(wizard.position.x, 0, wizard.position.z - 6);
  return aimWorld;
}
function nearestEnemyTo(p, maxD = 4) { let b = null, bd = maxD; for (const e of enemies) { const d = e.m.position.distanceTo(p); if (d < bd) { bd = d; b = e; } } return b; }

function cast(id) {
  const s = SPELLS[id]; if (G.mana < s.mana) return;
  G.mana -= s.mana; ui.spell.textContent = `${s.icon} ${s.name}`;
  const from = wizard.position.clone().add(new THREE.Vector3(0, 1.6, 0));
  const target = aimToWorld(G.aim).clone(); const lock = nearestEnemyTo(target, 3.5); // bantuan bidik: kunci ke musuh terdekat
  const to = lock ? lock.m.position.clone() : target; to.y = .8;
  if (id === 'api' || id === 'es') fire(id, from, to.sub(from));
  if (id === 'petir') {
    const hit = enemies.slice(); if (!hit.length) { toast('⚡'); }
    for (const e of hit) { bolt(e.m.position.clone()); damage(e, 4); }
    G.shake = .5; flashScreen();
  }
}
let flash = 0; function flashScreen() { flash = 1; }
function damage(e, n) {
  e.hp -= n; e.m.scale.multiplyScalar(1.08);
  if (e.hp <= 0) {
    burst(e.m.position, e.big ? '#ff4d8a' : '#b18cff', e.big ? 24 : 14); scene.remove(e.m); enemies.splice(enemies.indexOf(e), 1);
    G.score += e.big ? 30 : 10; G.mana = Math.min(100, G.mana + 6);
  }
}

// ------------------------------------------------------------------ loop
function resize() {
  const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h;
  camera.fov = w / h < 1 ? 70 : 55; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (now - last) / 1000); last = now; G.t += dt;
  readHands(now);
  if (G.mode === 'play') tick(dt);
  // kamera ikut penyihir dari belakang-atas
  const wp = wizard.position;
  camera.position.lerp(new THREE.Vector3(wp.x * .6, 11, wp.z + 12), Math.min(1, dt * 4));
  if (G.shake > 0) { G.shake -= dt; camera.position.x += rnd(-.2, .2) * G.shake * 2; camera.position.y += rnd(-.2, .2) * G.shake * 2; }
  camera.lookAt(wp.x * .7, 0, wp.z - 3);
  cr.rotation.y += dt * .8; cr.position.y = 2.2 + Math.sin(G.t * 2) * .15; runes.rotation.z += dt * .2;
  wizard.userData.orb.material.color.setHSL((G.t * .2) % 1, .8, .7);
  for (const f of fxs.slice()) {
    f.life -= dt; if (!f.still) { f.v.y -= 9 * dt; f.m.position.addScaledVector(f.v, dt); }
    if (f.life <= 0) { scene.remove(f.m); fxs.splice(fxs.indexOf(f), 1); }
  }
  if (flash > 0) { flash -= dt * 3; scene.background.setRGB(.1 + flash * .6, .07 + flash * .6, .25 + flash * .4); } else scene.background.set('#1a1240');
  renderer.render(scene, camera);
  if (inp.src === 'cam' && G.mode === 'play') drawPip();
}
function tick(dt) {
  // --- tangan kiri: gerak
  let mx = 0, mz = 0;
  if (inp.src === 'cam') {
    const s = stick.update(inp.left ? palmPoint(inp.left) : null, G.t); mx = s.x; mz = -s.y;
  } else {
    mx = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    mz = (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0);
  }
  const sp = 6.5;
  wizard.position.x += mx * sp * dt; wizard.position.z += mz * sp * dt;
  const r = Math.hypot(wizard.position.x, wizard.position.z); if (r > ARENA - 2.5) wizard.position.multiplyScalar((ARENA - 2.5) / r);
  if (Math.hypot(wizard.position.x, wizard.position.z) < 2) { const k = 2 / Math.max(.01, Math.hypot(wizard.position.x, wizard.position.z)); wizard.position.x *= k; wizard.position.z *= k; }
  wizard.position.y = Math.abs(Math.sin(G.t * 9)) * .08 * (mx || mz ? 1 : 0);
  wizard.rotation.z = -mx * .12;

  // --- tangan kanan: bidik + pola sihir
  let shieldOn = false;
  if (inp.src === 'cam') {
    if (inp.right) {
      const p = palmPoint(inp.right); G.aim.x += (p.x - G.aim.x) * .35; G.aim.y += (p.y - G.aim.y) * .35;
      const o = caster.update(handShape(inp.right), G.t, G.mana);
      if (o.cast) cast(o.cast); shieldOn = o.shield;
      if (o.charge > 0 && !o.cast) ui.spell.textContent = `⚡ Mengisi petir ${Math.round(o.charge * 100)}%${o.charge >= 1 ? ', buka tangan!' : ''}`;
      else if (o.shape === 'tunjuk') ui.spell.textContent = '🔥 Bola Api';
      else if (o.shape === 'dua') ui.spell.textContent = '❄️ Tombak Es';
      else if (o.shape === 'buka') ui.spell.textContent = '🛡️ Perisai';
    } else { caster.update('none', G.t, G.mana); ui.spell.textContent = inp.left ? 'Angkat tangan kanan untuk sihir' : 'Angkat kedua tangan'; }
  } else {
    G.aim.x = mouse.x; G.aim.y = mouse.y; shieldOn = keys.has('Space') && G.mana > 0;
    if (demoCast) { cast(demoCast); demoCast = null; }
  }
  shield.visible = shieldOn; if (shieldOn) { G.mana = Math.max(0, G.mana - 14 * dt); shield.material.opacity = .22 + Math.sin(G.t * 10) * .06; }
  else G.mana = Math.min(100, G.mana + 9 * dt);
  const aw = aimToWorld(G.aim); reticle.position.set(aw.x, .05, aw.z); reticle.rotation.z += dt * 2;
  wizard.rotation.y = Math.atan2(aw.x - wizard.position.x, aw.z - wizard.position.z) + Math.PI;

  // --- musuh
  if (G.toSpawn > 0 && (G.spawnT -= dt) <= 0) { spawnEnemy(G.wave >= 3 && Math.random() < .2 ? 'besar' : 'kecil'); G.toSpawn--; G.spawnT = Math.max(.5, 1.6 - G.wave * .1); }
  if (G.toSpawn === 0 && enemies.length === 0) nextWave();
  for (const e of enemies.slice()) {
    const p = e.m.position;
    // incar penyihir bila dekat, kalau tidak incar kristal
    const toW = wizard.position.clone().sub(p); toW.y = 0;
    const target = toW.length() < 5 ? wizard.position : crystal.position;
    const dir = target.clone().sub(p); dir.y = 0; const dist = dir.length(); dir.normalize();
    e.slow = Math.max(0, e.slow - dt);
    p.addScaledVector(dir, e.speed * (e.slow > 0 ? .4 : 1) * dt);
    e.phase += dt * 8; e.m.scale.y = (e.big ? 1.6 : 1) * (.75 + Math.abs(Math.sin(e.phase)) * .15);
    e.m.material.color.set(e.slow > 0 ? '#5a7ac0' : e.big ? '#3b1d5e' : '#2c1f4a');
    if (target === crystal.position && dist < 1.8) { G.hp -= (e.big ? 20 : 10); burst(p, '#7fe7ff', 10); scene.remove(e.m); enemies.splice(enemies.indexOf(e), 1); G.shake = .3; continue; }
    if (target === wizard.position && dist < 1.3) {
      if (shieldOn) { burst(p, '#8fd8ff', 10); p.addScaledVector(dir, -3); G.mana = Math.max(0, G.mana - 8); }
      else { G.hp -= (e.big ? 12 : 6); burst(p, '#ff4d6d', 8); p.addScaledVector(dir, -2.5); G.shake = .25; }
    }
  }
  // --- proyektil
  for (const s of shots.slice()) {
    s.life -= dt; s.g.position.addScaledVector(s.dir, s.speed * dt);
    let dead = s.life <= 0;
    for (const e of enemies.slice()) {
      if (s.pierced.has(e)) continue;
      if (e.m.position.distanceTo(s.g.position) < (e.big ? 1.3 : .9)) {
        if (s.kind === 'es') { s.pierced.add(e); e.slow = 2.5; damage(e, 1.5); burst(s.g.position, '#bff4ff', 6, 3); }
        else { damage(e, 2); burst(s.g.position, '#ff8a3a', 10, 3); dead = true; break; }
      }
    }
    if (dead) { scene.remove(s.g); shots.splice(shots.indexOf(s), 1); }
  }
  ui.hp.style.width = `${clamp(G.hp, 0, 100)}%`; ui.mana.style.width = `${clamp(G.mana, 0, 100)}%`;
  ui.score.textContent = G.score; ui.wave.textContent = G.wave;
  if (G.hp <= 0) gameOver();
}

// PiP: kamera + titik tangan (bukan skeleton penuh), garis tengah pembagi kiri=gerak / kanan=sihir
function drawPip() {
  const c = ui.pip.getContext('2d'), w = ui.pip.width, h = ui.pip.height;
  c.save(); c.translate(w, 0); c.scale(-1, 1); c.drawImage(video, 0, 0, w, h); c.restore();
  c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(0, 0, w, h);
  c.strokeStyle = 'rgba(255,255,255,.5)'; c.setLineDash([4, 4]); c.beginPath(); c.moveTo(w / 2, 0); c.lineTo(w / 2, h); c.stroke(); c.setLineDash([]);
  c.font = '700 12px sans-serif'; c.fillStyle = '#9fe8ff'; c.fillText('GERAK', 8, 16); c.fillStyle = '#ffd36b'; c.fillText('SIHIR', w - 46, 16);
  const n = stick.neutral; if (n && inp.left) { c.strokeStyle = '#9fe8ff'; c.lineWidth = 2; c.beginPath(); c.arc(n.x * w, n.y * h, 14, 0, 7); c.stroke(); }
  for (const [lm, col] of [[inp.left, '#9fe8ff'], [inp.right, '#ffd36b']]) if (lm) { const p = palmPoint(lm); c.fillStyle = col; c.beginPath(); c.arc(p.x * w, p.y * h, 7, 0, 7); c.fill(); }
}

// ------------------------------------------------------------------ menu
$('go-demo').onclick = () => startGame('demo');
$('go-cam').onclick = async () => {
  const r = await askCamera({ session: cam, afterOpen: async () => { await loadHands(); try { lowLightTune(cam.stream.getVideoTracks()[0]); } catch {} } });
  if (r === 'ok') { startGame('cam'); toast('Tangan kiri = gerak · Tangan kanan = sihir', 2600); } else startGame('demo');
};
$('again').onclick = () => startGame(inp.src);
$('to-menu').onclick = () => { $('over').hidden = true; $('menu').hidden = false; G.mode = 'menu'; };
$('best').textContent = best();
requestAnimationFrame(frame);
if (Q.has('debug')) window.__game = { G, enemies, inp, cast, startGame, stick, caster, wizard };
