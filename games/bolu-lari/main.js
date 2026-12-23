import * as THREE from 'three';
import { sfx, unlock, setMuted, isMuted, music } from './audio.js';
import { camErrorInfo, createCamSession, pickFirstVideo } from './cam-access.js';
import { CAM_VIDEO, lowLightTune, LightMeter, DARK_HINT_ID, DIM_HINT_ID } from './cam-light.js';
import { isTvLike, liteOptions, BlankWatch, BLANK_HINT_ID, createDiag } from './device-mode.js';
import { createBolu } from './bolu.js';
import { createBoss, BOSS_CFG } from './boss-logic.js';
import { curve, curved } from './look.js';
import { SKY_HORIZON, addSky, addGround, makeScenery, makeClouds, makeObstacles, makeCoins, makeDust, makePowerUps, makeCloudBoots, makeJetpack, makeCakeEaters, makeShieldBubble } from './world.js';
import { SKINS, TRAILS, TOPPER_ICON, POWERS, UP_PRICES, UP_MAX, powerDuration, save, persist, skinById, trailById, isOwned, ownsTrail } from './skins.js';
import { LEVEL_MAX, xpNeed, daily, missionText, missionValue, newlyReached, endRun, nextUnlock, ACH, MEDAL, checkAchievements } from './progress.js';

// ---------------------------------------------------------------------------
// Konstanta
// ---------------------------------------------------------------------------
const LANE_X = [-2.3, 0, 2.3];
const PLAYER_Z = 0;
const SPAWN_Z = -95;
const GRAVITY = -30;
// Tempo per mode kontrol. Gerakan badan manusia jauh lebih lambat dari tombol, tapi yang dibutuhkan badan
// adalah WAKTU antar-rintangan, bukan lari yang pelan. Jadi mode kamera tetap terasa kencang, sedangkan
// jarak antar-baris dihitung dari waktu (gapT: detik, dari awal → kecepatan maks) supaya selalu ada
// ±1,5–2 detik untuk condong/lompat/jongkok lalu kembali tegak. Melayang juga sedikit lebih lama.
const TUNE = {
  keyboard: { base: 12, max: 26, accel: .3, gap: 18, jumpV: 11, gravity: -30, slide: .8, laneLerp: 11, distDiv: 2 },
  pose: { base: 13, max: 20, accel: .12, gapT: [2.1, 1.55], gapJitter: .4, jumpV: 10.5, gravity: -23, slide: 1, laneLerp: 9, distDiv: 1.8 },
};
/** Jarak (m) ke baris rintangan berikutnya, diundi sekali tiap baris. */
const nextGap = () => {
  if (!tune.gapT) return tune.gap + Math.random() * 10;
  const k = (state.speed - tune.base) / (tune.max - tune.base), [t0, t1] = tune.gapT;
  return state.speed * (t0 + (t1 - t0) * k + Math.random() * tune.gapJitter);
};
let tune = TUNE.keyboard;
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const $ = (id) => document.getElementById(id);
const ui = {
  start: $('start'), calib: $('calib'), over: $('over'), pause: $('pause'), hud: $('hud'), cam: $('cam'), shop: $('shop'),
  score: $('score'), coins: $('coins'), dist: $('dist'), best: $('best'), gesture: $('gesture'), toast: $('toast'), powers: $('powers'),
  final: $('final'), finalBest: $('final-best'), overTitle: $('over-title'), stars: $('stars'), earned: $('earned'), unlockHint: $('unlock-hint'),
  calibCount: $('calib-count'), calibBar: $('calib-bar'), calibHint: $('calib-hint'),
  pauseMsg: $('pause-msg'), camStatus: $('cam-status'), video: $('video'), poseCanvas: $('pose'), mute: $('btn-mute'),
  skinList: $('skin-list'), trailList: $('trail-list'), upList: $('up-list'), shopDone: $('btn-shop-done'),
  overProg: $('over-prog'), lvN: $('lv-n'), xpBar: $('xp-bar'), xpTxt: $('xp-txt'), missions: $('missions'), next: $('next-unlock'), ach: $('ach'), achList: $('ach-list'),
};

// ---------------------------------------------------------------------------
// Scene: dunia kartun (toon shading + garis tepi + bayangan)
// ---------------------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ canvas: $('game'), antialias: true, powerPreference: 'high-performance' });
// Resolusi: maks 1.5× lalu turun otomatis kalau perangkat tidak sanggup 50 fps (lihat adaptQuality)
let pixelRatio = Math.min(devicePixelRatio, 1.5);
renderer.setPixelRatio(pixelRatio);
// Ukuran mengikuti kotak CSS kanvas (position:fixed; inset:0). updateStyle=false supaya kanvas tidak
// pernah dikunci ke lebar piksel lama — di iOS, innerWidth sering basi sesaat setelah layar diputar.
const canvas = renderer.domElement;
const viewSize = () => [canvas.clientWidth || innerWidth, canvas.clientHeight || innerHeight];
renderer.setSize(...viewSize(), false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(SKY_HORIZON);
scene.fog = new THREE.Fog(SKY_HORIZON, 45, 260);

// Kamera: pose "main" (di belakang Bolu) dan pose "lemari" (dekat, Bolu menghadap kamera).
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 500);
const cam = { play: new THREE.Vector3(), playLook: new THREE.Vector3(), shop: new THREE.Vector3(), shopLook: new THREE.Vector3(), title: new THREE.Vector3(), titleLook: new THREE.Vector3(), blend: 0, menu: 1, look: new THREE.Vector3() };
// Layar tegak (HP): mundurkan kamera & lebarkan FOV supaya ketiga jalur tetap terlihat
function fitCamera() {
  const [w, h] = viewSize(), a = w / h, portrait = clamp((1.2 - a) / .7, 0, 1);
  camera.aspect = a; camera.fov = 55 + portrait * 17; camera.updateProjectionMatrix();
  cam.play.set(0, 3.3 + portrait * 1.2, 7.2 + portrait * 2.6); cam.playLook.set(0, 1.3, -10);
  // lemari: di layar lebar panel ada di kanan → Bolu digeser ke kiri; di HP panel di bawah → Bolu di atas
  const side = portrait > .5 ? 0 : 1.15;
  cam.shop.set(side, 1.9, 4.5 + portrait * 1.6); cam.shopLook.set(side, 1.0 - portrait * 1.6, 0);
  // menu: Bolu di sisi kanan layar lebar, di bagian atas layar HP
  const ms = portrait > .5 ? 0 : -1.5;
  cam.title.set(ms, 1.7 + portrait * .5, 5 + portrait * 3.2); cam.titleLook.set(ms, 1.15 - portrait * 2.9, 0);
  curve.uCurve.value = .0016 * (1 - portrait * .4); // kamera lebih mundur → lengkung dikurangi agar jarak pandang sama
}
fitCamera();
camera.position.copy(cam.play);

addSky(scene);
const ground = addGround(scene);
const scenery = makeScenery(scene);
const clouds = makeClouds(scene);
const dust = makeDust(scene);

// Bolu — maskot kue bolu (lihat bolu.js); bisa ganti skin
const shieldBubble = makeShieldBubble();
const boots = makeCloudBoots(), jetpack = makeJetpack();
boots.visible = false; jetpack.visible = false; jetpack.position.set(0, 1.05, -.62);
let bolu = null, player = null;
const boluCache = new Map(); // model tiap skin dibangun sekali, ganti skin berikutnya instan
function setSkin(id) {
  const pos = player ? player.position.clone() : new THREE.Vector3(0, 0, PLAYER_Z);
  if (bolu) { scene.remove(player); player.remove(shieldBubble, boots, jetpack); }
  if (!boluCache.has(id)) {
    const b = createBolu(skinById(id));
    b.root.traverse((o) => { if (o.isMesh && o.material.isMeshToonMaterial) o.castShadow = true; });
    boluCache.set(id, b);
  }
  bolu = boluCache.get(id); bolu.setMood('happy');
  player = bolu.root;
  player.position.copy(pos); player.add(shieldBubble, boots, jetpack); scene.add(player);
}
setSkin(save.skin);

// Jejak: emoji kecil (sprite dari kanvas) yang beterbangan di belakang Bolu
const trail = (() => {
  const texCache = new Map();
  const texOf = (icon) => {
    if (!texCache.has(icon)) {
      const c = document.createElement('canvas'); c.width = c.height = 64;
      const g = c.getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = '50px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif'; g.fillText(icon, 32, 36);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; texCache.set(icon, t);
    }
    return texCache.get(icon);
  };
  const mat = new THREE.SpriteMaterial({ transparent: true, depthWrite: false });
  const pool = Array.from({ length: 28 }, () => { const s = new THREE.Sprite(mat.clone()); s.visible = false; scene.add(s); return { s, life: 0, v: new THREE.Vector3() }; });
  let icon = null, acc = 0;
  return {
    set(id) { const t = trailById(id); icon = t.id === 'none' ? null : t.icon; if (icon) { const tex = texOf(icon); pool.forEach((p) => { p.s.material.map = tex; p.s.material.needsUpdate = true; }); } else pool.forEach((p) => { p.life = 0; p.s.visible = false; }); },
    update(dt, emit, pos, shop) {
      if (icon && emit && !REDUCED) {
        acc += dt;
        if (acc > (shop ? .16 : .07)) {
          acc = 0; const p = pool.find((q) => q.life <= 0);
          if (p) {
            p.life = .8; p.s.visible = true;
            if (shop) { // di lemari: beterbangan di samping Bolu (yang menghadap kamera) supaya terlihat
              const side = Math.random() < .5 ? -1 : 1;
              p.s.position.set(pos.x + side * (.85 + Math.random() * .5), .3 + Math.random() * 1.2, .4);
              p.v.set(side * (.2 + Math.random() * .4), .6 + Math.random() * .6, 0);
            } else {
              const side = Math.random() < .5 ? -1 : 1;           // dari sisi kiri/kanan, tidak menutupi badan Bolu
              p.s.position.set(pos.x + side * (.55 + Math.random() * .4), pos.y + .15 + Math.random() * .7, PLAYER_Z + .7);
              p.v.set(side * (.3 + Math.random() * .5), .3 + Math.random() * .6, 3 + Math.random() * 2);
            }
          }
        }
      }
      for (const p of pool) {
        if (p.life <= 0) continue;
        p.life -= dt; p.s.position.addScaledVector(p.v, dt);
        const k = Math.max(0, p.life / .8); p.s.scale.setScalar(.4 * Math.sin(Math.min(1, k * 1.4) * Math.PI * .5 + .2)); p.s.material.opacity = Math.min(1, k * 2);
        if (p.life <= 0) p.s.visible = false;
      }
    },
  };
})();
const setTrail = (id) => trail.set(id);
setTrail(save.trail);

// Rintangan (tumpukan peti / batu, batang kayu, gapura bendera), bintang & power-up — pool
const obstacles = makeObstacles(scene);
const coins = makeCoins(scene);
const powerUps = makePowerUps(scene);
const eaters = makeCakeEaters(scene);
// Boss Bolu Hitam: muncul tiap 1000 m. Logika di boss-logic.js; di sini hanya model, penanda jalur & efek.
const boss = createBoss();
const bossModel = createBolu({ body: '#26222f', belly: '#3d3849', limbs: '#16131d', cream: '#5a2d82', shoe: '#e63946', topper: 'horn', sprinkles: ['#e63946', '#7b61ff', '#ffffff'], hands: '#5a2d82' });
bossModel.root.traverse((o) => { if (o.isMesh && o.material.isMeshToonMaterial) o.castShadow = true; });
bossModel.root.scale.setScalar(1.7); bossModel.root.visible = false; bossModel.setMood('angry'); scene.add(bossModel.root);
const bossMark = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 14), new THREE.MeshBasicMaterial({ color: '#ff2d2d', transparent: true, opacity: .35, depthWrite: false }));
bossMark.rotation.x = -Math.PI / 2; bossMark.position.y = .06; bossMark.visible = false; scene.add(bossMark);
const bossUi = { box: document.getElementById('boss'), hp: document.getElementById('boss-hp'), tip: document.getElementById('boss-tip') };
function bossHide() { bossModel.root.visible = false; bossMark.visible = false; bossUi.box.hidden = true; }
function bossReset() { boss.reset(); bossHide(); bossModel.setMood('angry'); }

// Konfeti saat ambil bintang / rekor
const confetti = [];
{
  const geo = new THREE.PlaneGeometry(.16, .22);
  const mats = ['#ff8fab', '#ffd166', '#5bd77a', '#5ec8ff', '#ff9f43'].map((c) => curved(new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide })));
  for (let i = 0; i < 40; i++) { const m = new THREE.Mesh(geo, mats[i % 5]); m.visible = false; scene.add(m); confetti.push({ mesh: m, v: new THREE.Vector3(), life: 0 }); }
}
function burst(x, y, z, n = 14) {
  if (REDUCED) return;
  let k = 0;
  for (const c of confetti) { if (c.life > 0) continue; c.life = .9; c.mesh.visible = true; c.mesh.position.set(x, y, z); c.v.set((Math.random() - .5) * 6, 3 + Math.random() * 4, (Math.random() - .5) * 4); c.mesh.rotation.set(Math.random() * 3, Math.random() * 3, 0); if (++k >= n) break; }
}

// ---------------------------------------------------------------------------
// State & input
// ---------------------------------------------------------------------------
const state = {
  mode: 'start', speed: TUNE.keyboard.base, dist: 0, score: 0, coinsTaken: 0, targetLane: 1,
  vy: 0, y: 0, jumping: false, diving: false, slideOnLand: false, slide: 0, sliding: false, nextSpawnZ: SPAWN_Z, elapsed: 0, nextMilestone: 100,
  pw: { magnet: 0, shield: 0, double: 0, boots: 0, rocket: 0 }, air2: false, fly: 0, invuln: 0, overT: 0, shopFrom: 'start',
  best: Number((() => { try { return localStorage.getItem('bolu.best') || 0; } catch { return 0; } })()),
};
ui.best.textContent = state.best;
const input = { lane: 1, jump: false, duck: false, duckEdge: false, handsUp: false, source: 'keyboard' };

addEventListener('keydown', (e) => {
  if (e.repeat || state.mode === 'shop') return;
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '].includes(e.key)) e.preventDefault();
  if (e.key === 'ArrowLeft' || e.key === 'a') input.lane = Math.max(0, input.lane - 1);
  if (e.key === 'ArrowRight' || e.key === 'd') input.lane = Math.min(2, input.lane + 1);
  if (e.key === 'ArrowUp' || e.key === ' ' || e.key === 'w') { input.jump = true; input.handsUp = true; }
  if (e.key === 'ArrowDown' || e.key === 's') { input.duck = true; input.duckEdge = true; }
  if (e.key === 'Escape' || e.key === 'p') togglePause();
});
addEventListener('keyup', (e) => {
  if (e.key === 'ArrowDown' || e.key === 's') input.duck = false;
  if (e.key === 'ArrowUp' || e.key === ' ' || e.key === 'w') input.handsUp = false;
});
// Sentuh: geser kiri/kanan/atas/bawah
let touchStart = null;
addEventListener('touchstart', (e) => { if (e.target.closest('.overlay, button, #shop')) return; const t = e.touches[0]; touchStart = [t.clientX, t.clientY]; }, { passive: true });
addEventListener('touchend', (e) => {
  if (!touchStart) return; const t = e.changedTouches[0]; const dx = t.clientX - touchStart[0], dy = t.clientY - touchStart[1]; touchStart = null;
  if (Math.abs(dx) < 24 && Math.abs(dy) < 24) return;
  if (Math.abs(dx) > Math.abs(dy)) input.lane = Math.max(0, Math.min(2, input.lane + (dx > 0 ? 1 : -1)));
  else if (dy < 0) input.jump = true; else { input.duck = true; input.duckEdge = true; setTimeout(() => (input.duck = false), 500); }
}, { passive: true });

// ---------------------------------------------------------------------------
// Kamera + MediaPipe Pose
// ---------------------------------------------------------------------------
let landmarker = null, lastVideoTime = -1;
let meter = null;
// Mode ringan: hanya di Android TV / ?lite=1 (?lite=0 mematikan). Di perangkat lain semua nilai di bawah sama seperti sebelumnya.
const LITE = isTvLike(navigator.userAgent, new URLSearchParams(location.search));
const camVideo = LITE ? liteOptions.video : CAM_VIDEO;
const numPoses = LITE ? liteOptions.numPoses : 3;
const POSE_W = LITE ? liteOptions.poseW : 320;
const blankWatch = new BlankWatch();
const diag = createDiag(new URLSearchParams(location.search), { video: ui.video, meter: () => meter, blank: () => blankWatch.blank, info: () => ({ numPoses, delegate: 'GPU', lite: LITE, poseW: POSE_W }) });
// Pose input is always a small frame (720p capture would otherwise cost far more), brightened when the room is dark.
const poseSrc = document.createElement('canvas'); poseSrc.width = 320; poseSrc.height = 240;
const poseSrcCtx = poseSrc.getContext('2d');
function poseFrame() {
  const v = ui.video, w = POSE_W, h = Math.round(POSE_W * (v.videoHeight || 480) / (v.videoWidth || 640));
  if (poseSrc.width !== w || poseSrc.height !== h) { poseSrc.width = w; poseSrc.height = h; }
  const g = meter && !blankWatch.blank ? meter.gain : 1; // frame hitam: gain percuma
  if ('filter' in poseSrcCtx) poseSrcCtx.filter = g > 1.06 ? `brightness(${g.toFixed(2)}) contrast(1.08)` : 'none';
  poseSrcCtx.drawImage(v, 0, 0, w, h);
  return poseSrc;
}
function lightHint() { return !meter ? '' : blankWatch.blank ? BLANK_HINT_ID : meter.level === 'dark' ? DARK_HINT_ID : meter.level === 'dim' ? DIM_HINT_ID : ''; }
const pose = { track: null, lostSince: 0, others: 0, ok: false, midX: .5, shoulderY: .5, sw: .2, handsUp: false, baseX: .5, baseY: .5, baseSW: .2, samples: [], armed: true, noDuckUntil: 0, jumpFlash: 0 };
const pctx = ui.poseCanvas.getContext('2d');

const camEnv = (extra) => ({ secure: window.isSecureContext !== false, hasMediaDevices: !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia), ua: navigator.userAgent, ...extra });
const camSession = createCamSession({
  video: ui.video, firstVideo: LITE ? camVideo : pickFirstVideo(camVideo, navigator.userAgent),
  onStream: (stream) => {
    lowLightTune(stream.getVideoTracks()[0]).catch(() => {});
    meter = new LightMeter(ui.video); lastVideoTime = -1;
    ui.poseCanvas.width = ui.video.videoWidth || 640; ui.poseCanvas.height = ui.video.videoHeight || 480;
    ui.camStatus.textContent = 'kamera aktif';
  },
  onLost: (e) => { ui.camStatus.textContent = 'kamera terputus'; if (state.mode === 'play') togglePause(); showCamError(e); },
});
let modelPromise = null;
function loadModel() {
  return modelPromise || (modelPromise = (async () => {
    const vision = await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14');
    const files = await vision.FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm');
    const mk = (delegate) => vision.PoseLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task', delegate },
      runningMode: 'VIDEO', numPoses, // deteksi beberapa orang, lalu kunci ke pemain (lihat trackPlayer)
    });
    try { landmarker = await mk('GPU'); } catch (_) { landmarker = await mk('CPU'); } // GPU TV sering tidak didukung
  })().catch((e) => { modelPromise = null; throw Object.assign(e, { name: 'PoseLoadError' }); }));
}
// Dipanggil dari gestur (tap). Kamera diminta DULU (selagi gestur masih segar, penting di iOS), lalu model dimuat.
async function startCamera() {
  ui.camStatus.textContent = 'izinkan kamera ya…';
  await camSession.start();
  ui.camStatus.textContent = 'memuat…';
  await loadModel();
  ui.camStatus.textContent = 'kamera aktif'; input.source = 'pose';
}
function showCamError(e) {
  const info = camErrorInfo(e, camEnv());
  $('camerr-title').textContent = info.title; $('camerr-msg').textContent = info.msg;
  $('camerr-steps').innerHTML = info.steps.map((t) => `<li>${t}</li>`).join(''); $('camerr-steps').hidden = !info.steps.length;
  $('btn-cam-retry').hidden = !info.canRetry;
  show(ui.start, false); show($('camperm'), false); show($('camerr'), true);
}

function setPoseFrom(lm) {
  const nose = lm[0], ls = lm[11], rs = lm[12], lw = lm[15], rw = lm[16];
  pose.midX = (ls.x + rs.x) / 2; pose.shoulderY = (ls.y + rs.y) / 2;
  pose.sw = Math.hypot(ls.x - rs.x, ls.y - rs.y);
  pose.handsUp = lw.y < nose.y && rw.y < nose.y;
}

// ---------------------------------------------------------------------------
// Kunci pemain: hanya orang yang dikunci saat kalibrasi yang menggerakkan Bolu.
// Orang lain yang lewat (walau lebih dekat ke kamera) diabaikan.
// ---------------------------------------------------------------------------
const bodyOf = (lm) => ({ x: (lm[11].x + lm[12].x) / 2, y: (lm[11].y + lm[12].y) / 2, sw: Math.hypot(lm[11].x - lm[12].x, lm[11].y - lm[12].y) });
function trackPlayer(all, now) {
  const t = pose.track;
  if (!t) {
    // belum terkunci: pilih yang paling dekat ke kamera (bahu terlebar) dan paling di tengah
    let best = null, bs = -Infinity;
    for (const lm of all) { const f = bodyOf(lm), sc = f.sw - Math.abs(f.x - .5) * .25; if (sc > bs) { bs = sc; best = lm; } }
    if (best) { pose.track = bodyOf(best); pose.lostSince = 0; }
    return best;
  }
  // sudah terkunci: pilih yang posisi & ukuran badannya paling mirip dengan pemain di frame sebelumnya
  let best = null, bc = Infinity;
  for (const lm of all) {
    const f = bodyOf(lm), ratio = f.sw / t.sw;
    if (ratio < .65 || ratio > 1.55) continue;           // jauh lebih besar/kecil → orang lain
    const c = Math.hypot(f.x - t.x, f.y - t.y);
    if (c < bc) { bc = c; best = lm; }
  }
  const maxMove = pose.lostSince ? .2 : .12;              // pemain tidak bisa "teleport" antar-frame
  if (best && bc < maxMove) {
    const f = bodyOf(best); t.x = f.x; t.y = f.y; t.sw += (f.sw - t.sw) * .1; pose.lostSince = 0;
    return best;
  }
  if (!pose.lostSince) pose.lostSince = now;
  return null;
}

/** Proses satu frame deteksi (dipisah dari gambar agar bisa diuji). Mengembalikan landmark pemain atau null. */
function processFrame(all, now) {
  const lm = trackPlayer(all, now);
  pose.others = all.length - (lm ? 1 : 0);
  if (!lm) {
    pose.ok = false; input.duck = false; input.handsUp = false;
    // pemain hilang (tertutup orang lewat / keluar layar) terlalu lama → jeda, jangan ikuti orang lain
    if (state.mode === 'play' && input.source === 'pose' && now - pose.lostSince > 1500) { togglePause(); ui.pauseMsg.hidden = false; }
    return null;
  }
  pose.ok = true;
  setPoseFrom(lm);
  applyPose(now);
  return lm;
}

function drawSkeleton(lm, color, width, dots) {
  const W = ui.poseCanvas.width, H = ui.poseCanvas.height;
  pctx.lineWidth = width; pctx.strokeStyle = color; pctx.lineCap = 'round';
  const seg = (a, b) => { pctx.beginPath(); pctx.moveTo(lm[a].x * W, lm[a].y * H); pctx.lineTo(lm[b].x * W, lm[b].y * H); pctx.stroke(); };
  [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24]].forEach(([a, b]) => seg(a, b));
  if (!dots) return;
  pctx.fillStyle = '#ffd166';
  [0, 11, 12, 15, 16, 23, 24].forEach((i) => { pctx.beginPath(); pctx.arc(lm[i].x * W, lm[i].y * H, 6, 0, Math.PI * 2); pctx.fill(); });
}

function readPose(now) {
  if (!landmarker || ui.video.readyState < 2 || ui.video.currentTime === lastVideoTime) return;
  lastVideoTime = ui.video.currentTime;
  if (meter) { meter.sample(now); blankWatch.observe(meter, ui.video); }
  const t0 = diag ? performance.now() : 0;
  const res = landmarker.detectForVideo(poseFrame(), now);
  if (diag) diag.noteDetect(performance.now() - t0);
  const all = res.landmarks || [];
  const lm = processFrame(all, now);
  pctx.clearRect(0, 0, ui.poseCanvas.width, ui.poseCanvas.height);
  for (const o of all) if (o !== lm) drawSkeleton(o, 'rgba(255,255,255,.45)', 2, false); // orang lain: abu-abu
  if (!lm) { ui.camStatus.textContent = pose.track && all.length ? 'Itu bukan kamu — Bolu menunggumu 👀' : 'Bolu nggak lihat kamu 👀'; return; }
  drawSkeleton(lm, pose.jumpFlash > now ? '#ffd166' : '#5bd77a', 4, true);
  if (pose.others > 0 && state.mode === 'play') ui.camStatus.textContent += ' · tetap ikut kamu';
}

/** Ubah pose terkini (pose.midX/shoulderY/sw/handsUp) menjadi input game. */
function applyPose(now) {
  if (state.mode === 'calib') { pose.samples.push([pose.midX, pose.shoulderY, pose.sw]); return; }
  if (input.source !== 'pose') return;

  // Ambang relatif terhadap lebar bahu saat kalibrasi → sama peka dekat maupun jauh dari kamera.
  const S = pose.baseSW;
  const leanT = clamp(S * .32, .045, .09), leanH = leanT * .45;
  const jumpT = clamp(S * .2, .03, .07);     // badan naik (lompat sungguhan)
  const duckT = clamp(S * .5, .07, .16);     // bahu turun (jongkok)

  // Kamera menghadap pemain: condong ke KIRI pemain → x membesar di citra.
  const dx = pose.midX - pose.baseX;
  if (dx > leanT) input.lane = 0; else if (dx < -leanT) input.lane = 2; else if (Math.abs(dx) < leanT - leanH) input.lane = 1;

  // y citra mengecil saat badan naik
  const up = pose.baseY - pose.shoulderY;
  if (!pose.armed && up < jumpT * .4) pose.armed = true;                 // sudah turun lagi → siap lompat lagi
  let jumped = false;
  if (pose.armed && up > jumpT) { jumped = true; pose.armed = false; pose.noDuckUntil = now + 550; pose.jumpFlash = now + 300; }
  const duck = now > pose.noDuckUntil && -up > duckT;                     // abaikan tekukan lutut saat mendarat
  if (duck && !input.duck) input.duckEdge = true;
  input.duck = duck;
  if (jumped || (pose.handsUp && !input.handsUp)) input.jump = true;
  input.handsUp = pose.handsUp;
  // posisi netral pelan-pelan menyesuaikan kalau pemain bergeser maju/mundur
  if (Math.abs(up) < jumpT * .5) pose.baseY += (pose.shoulderY - pose.baseY) * .01;

  const lhs = lightHint();
  if (lhs && (blankWatch.blank || meter.level === 'dark')) { ui.camStatus.textContent = lhs; return; }
  ui.camStatus.textContent = jumped ? 'lompat! 🦘' : input.duck ? 'merunduk 🙇' : pose.handsUp ? 'tangan ke atas 🙌' : ['condong kiri ⬅️', 'tegak 🙂', 'condong kanan ➡️'][input.lane];
}

// ---------------------------------------------------------------------------
// Alur
// ---------------------------------------------------------------------------
const show = (el, on) => { el.hidden = !on; };
let toastTimer = 0;
function toast(msg, ms = 1100) { ui.toast.textContent = msg; ui.toast.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => ui.toast.classList.remove('show'), ms); }
function refreshWallet() { document.querySelectorAll('.wallet-n').forEach((el) => (el.textContent = save.wallet)); }
refreshWallet();

// statistik gerak satu putaran (untuk misi, XP, prestasi)
const run = { jumps: 0, ducks: 0, dives: 0, powers: 0, lanes: 0 };
const announced = new Set();
function resetRun() {
  Object.assign(run, { jumps: 0, ducks: 0, dives: 0, powers: 0, lanes: 0 }); announced.clear();
  Object.assign(state, { speed: tune.base, dist: 0, score: 0, coinsTaken: 0, targetLane: 1, vy: 0, y: 0, jumping: false, diving: false, slideOnLand: false, slide: 0, sliding: false, nextSpawnZ: SPAWN_Z, gap: 0, elapsed: 0, nextMilestone: 100, invuln: 0 });
  state.gap = nextGap();
  state.pw = { magnet: 0, shield: 0, double: 0, boots: 0, rocket: 0 };
  input.lane = 1; input.jump = false; input.duck = false; input.duckEdge = false;
  obstacles.forEach((o) => { o.active = false; o.mesh.visible = false; });
  coins.forEach((c) => { c.active = false; c.mesh.visible = false; });
  powerUps.forEach((p) => { p.active = false; p.mesh.visible = false; });
  bossReset();
  eaters.forEach((e) => { e.active = false; e.mesh.visible = false; }); state.nextEater = 14; state.air2 = false; state.fly = 0;
  player.position.set(0, 0, PLAYER_Z); bolu.setMood('happy');
  renderPowers();
}
function beginPlay() { tune = TUNE[input.source === 'pose' ? 'pose' : 'keyboard']; resetRun(); state.mode = 'play'; show(ui.hud, true); show(ui.over, false); show(ui.calib, false); show(ui.pause, false); show(ui.start, false); sfx.start(); music.stop(.05); music.paused = false; music.start(); toast('Ayo lari! 🏃'); }

let calibStart = 0;
function beginCalib() { state.mode = 'calib'; pose.samples = []; pose.track = null; pose.lostSince = 0; calibStart = performance.now(); show(ui.start, false); show(ui.calib, true); show(ui.cam, true); }
function tickCalib(now) {
  const t = (now - calibStart) / 1000;
  const n = Math.max(0, Math.ceil(3 - t));
  if (ui.calibCount.textContent !== String(n)) { ui.calibCount.textContent = n; sfx.tick(); }
  ui.calibBar.style.width = `${Math.min(100, t / 3 * 100)}%`;
  const lh = lightHint();
  ui.calibHint.textContent = (lh ? lh + ' ' : '') + (!pose.ok ? 'Berdiri di depan kamera, kepala sampai pinggang terlihat.' : pose.others ? 'Ada orang lain terlihat — Bolu mengunci yang paling dekat & di tengah 👍' : 'Mantap, Bolu lihat kamu! 👍');
  if (t >= 3) {
    if (pose.samples.length > 10) {
      const k = pose.samples.length, avg = (i) => pose.samples.reduce((s, p) => s + p[i], 0) / k;
      pose.baseX = avg(0); pose.baseY = avg(1); pose.baseSW = avg(2); pose.armed = true;
      beginPlay();
    } else { calibStart = now; pose.samples = []; }
  }
}

function gameOver() {
  bossHide();
  state.mode = 'over'; state.overT = 0; music.stop(.4); sfx.bump(); bolu.setMood('dizzy'); dust.puff(player.position.x, PLAYER_Z - .6, 8, .8);
  state.pw = { magnet: 0, shield: 0, double: 0, boots: 0, rocket: 0 }; renderPowers();
  const record = state.score > state.best;
  if (record) { state.best = state.score; try { localStorage.setItem('bolu.best', String(state.best)); } catch {} }
  // bintang masuk dompet; lalu misi, XP/level, dan prestasi
  save.wallet += state.coinsTaken; save.bestRun = Math.max(save.bestRun, state.score); persist();
  const res = endRun(runSnapshot());
  sessionSec += state.elapsed;
  renderOverProgress(res);
  const affordable = SKINS.find((s) => !isOwned(s) && s.price && s.price <= save.wallet) || TRAILS.find((t) => !ownsTrail(t) && t.price && t.price <= save.wallet);
  ui.unlockHint.hidden = !affordable;
  ui.unlockHint.textContent = affordable ? `Bintangmu cukup untuk ${affordable.icon ? 'jejak' : 'skin'} ${affordable.name} ${affordable.icon || TOPPER_ICON[affordable.topper]}!` : '';
  ui.earned.textContent = state.coinsTaken; refreshWallet(); renderProgress();
  if (res.levels.length) { sfx.cheer(); burst(player.position.x, 2, 0, 40); }

  ui.final.textContent = state.score; ui.finalBest.textContent = state.best; ui.best.textContent = state.best;
  const s = state.score; const n = s >= 600 ? 3 : s >= 250 ? 2 : s >= 80 ? 1 : 0;
  ui.stars.textContent = '★'.repeat(n) + '☆'.repeat(3 - n);
  ui.overTitle.textContent = record && s > 0 ? 'Rekor baru! 🎉' : n === 3 ? 'Keren banget! 🌟' : n >= 1 ? 'Hebat, coba lagi! 💪' : 'Aduh, nabrak! 😅';
  if (record && s > 0) { sfx.cheer(); burst(player.position.x, 2, 0, 40); }
  show(ui.over, true);
}

function runSnapshot() { return { dist: state.dist, coins: state.coinsTaken, score: state.score, sec: state.elapsed, ...run }; }
let sessionSec = 0, breakShownAt = 0;
function renderOverProgress(res) {
  const rows = [];
  rows.push(`<div class="xp-row"><b>+${res.xp} XP</b>${levelBar()}</div>`);
  for (const l of res.levels) rows.push(`<p class="gain lvup">⬆️ Naik ke <b>Level ${l.level}</b>! +${l.stars} ⭐${l.unlocks.map((u) => ` · ${u.kind === 'skin' ? 'skin' : 'jejak'} <b>${u.name}</b> ${u.icon || TOPPER_ICON[u.topper]} terbuka`).join('')}</p>`);
  for (const m of res.missions) rows.push(`<p class="gain">🎯 ${missionText(m)} · +${m.reward} ⭐</p>`);
  if (res.bonus) rows.push(`<p class="gain">🎁 Semua misi hari ini selesai! +${res.bonus} ⭐</p>`);
  for (const a of res.ach) rows.push(`<p class="gain">${MEDAL[a.tier]} Prestasi ${a.name} · +${a.stars} ⭐</p>`);
  // pengingat sehat: tiap 20 menit bergerak dalam satu sesi
  if (sessionSec - breakShownAt >= 20 * 60) { breakShownAt = sessionSec; rows.push(`<p class="gain rest">💧 Kamu sudah bergerak ${Math.round(sessionSec / 60)} menit. Istirahat & minum air dulu ya!</p>`); }
  ui.overProg.innerHTML = rows.join('');
}
const levelBar = () => {
  const max = save.level >= LEVEL_MAX, need = xpNeed(save.level), pct = max ? 100 : Math.min(100, save.xp / need * 100);
  return `<span class="lv">Lv ${save.level}</span><span class="bar xp"><i style="width:${pct}%"></i></span><small>${max ? 'MAKS' : `${save.xp}/${need}`}</small>`;
};
/** Kartu progres di layar awal: level, misi hari ini, hadiah berikutnya. */
function renderProgress() {
  const max = save.level >= LEVEL_MAX, need = xpNeed(save.level);
  ui.lvN.textContent = save.level; ui.xpBar.style.width = `${max ? 100 : Math.min(100, save.xp / need * 100)}%`;
  ui.xpTxt.textContent = max ? 'Level maksimal 🏆' : `${save.xp} / ${need} XP`;
  const D = daily();
  ui.missions.innerHTML = D.list.map((m) => {
    const v = Math.min(m.n, missionValue(m)), done = D.done.includes(m.id);
    return `<li class="${done ? 'done' : ''}"><span>${done ? '✅' : '🎯'} ${missionText(m)}</span><span class="bar"><i style="width:${v / m.n * 100}%"></i></span><small>${done ? 'selesai' : `${Math.floor(v).toLocaleString('id-ID')}/${m.n.toLocaleString('id-ID')} · +${m.reward}⭐`}</small></li>`;
  }).join('') + (D.bonus ? '<li class="done bonus">🎁 Semua misi selesai — sampai jumpa besok!</li>' : '');
  const nu = nextUnlock();
  ui.next.innerHTML = nu ? `Level ${nu.level}: ${nu.item.kind === 'skin' ? 'skin' : 'jejak'} <b>${nu.item.name}</b> ${nu.item.icon || TOPPER_ICON[nu.item.topper]}` : 'Semua hadiah level sudah terbuka 🏆';
}
function renderAch() {
  ui.achList.innerHTML = ACH.map((a) => {
    const t = save.ach[a.id] || 0, v = a.value(), goal = a.tiers[Math.min(t, a.tiers.length - 1)], done = t >= a.tiers.length;
    return `<li class="${done ? 'done' : ''}"><span class="ic">${a.icon}</span><div><b>${a.name} ${MEDAL[t] || ''}</b><span class="bar"><i style="width:${done ? 100 : Math.min(100, v / goal * 100)}%"></i></span><small>${done ? 'Emas! Semua tingkat selesai' : `${Math.floor(v).toLocaleString('id-ID')} / ${goal.toLocaleString('id-ID')} ${a.unit} · +${a.reward[t]} ⭐`}</small></div></li>`;
  }).join('') + `<li class="stat">📅 ${save.days} hari bermain · 🏃 ${Math.round(save.life.dist / 1000)} km · ⏱️ ${Math.round(save.life.playSec / 60)} menit bergerak</li>`;
}
function togglePause() {
  if (state.mode === 'play') { state.mode = 'pause'; show(ui.pause, true); music.pause(); }
  else if (state.mode === 'pause') {
    if (!ui.pauseMsg.hidden) { pose.track = null; pose.lostSince = 0; ui.pauseMsg.hidden = true; } // kunci ulang ke orang paling dekat & tengah
    state.mode = 'play'; show(ui.pause, false); last = performance.now(); music.resume();
  }
}
// Kembali ke layar awal dari jeda / game over: dunia dibersihkan, musik berhenti, kamera tetap menyala.
function goHome() {
  if (state.mode !== 'pause' && state.mode !== 'over') return;
  ui.pauseMsg.hidden = true;
  resetRun(); state.mode = 'start'; music.stop(.2); music.paused = false;
  show(ui.pause, false); show(ui.over, false); show(ui.hud, false); show(ui.calib, false); show(ui.start, true);
  renderProgress();
}
document.addEventListener('visibilitychange', () => { if (document.hidden && state.mode === 'play') togglePause(); });

// ---------------------------------------------------------------------------
// Power-up
// ---------------------------------------------------------------------------
let powersKey = '';
function renderPowers() {
  const active = Object.keys(state.pw).filter((k) => state.pw[k] > 0);
  const key = active.join();
  if (key !== powersKey) {
    powersKey = key;
    ui.powers.innerHTML = active.map((k) => `<div class="pw ${k}" data-k="${k}">${POWERS[k].icon} ${POWERS[k].name}<i></i></div>`).join('');
  }
  for (const el of ui.powers.children) { const k = el.dataset.k; el.lastChild.style.width = `${(state.pw[k] / powerDuration(save.up[k], k)) * 100}%`; }
  shieldBubble.visible = state.pw.shield > 0;
}
function grantPower(type) {
  if (type === 'boots') sfx.boing(); if (type === 'rocket') { sfx.rocket(); state.fly = 0; }
  state.pw[type] = powerDuration(save.up[type], type); if (state.mode === 'play') run.powers++;
  sfx.power(); toast(`${POWERS[type].icon} ${POWERS[type].name}!`); burst(player.position.x, 1.6, 0, 12);
  renderPowers();
}

// Spawner: selalu menyisakan jalan keluar
function spawnRow(z) {
  const r = Math.random();
  if (r < .45) { const n = Math.random() < .35 ? 2 : 1; [0, 1, 2].sort(() => Math.random() - .5).slice(0, n).forEach((lane) => placeObstacle('wall', lane, z)); }
  else if (r < .7) placeObstacle('low', 1, z);
  else if (r < .9) placeObstacle('high', 1, z);
  else { const lane = Math.floor(Math.random() * 3); for (let i = 0; i < 5; i++) placeCoin(lane, z - i * 1.7); return; }
  // di antara baris rintangan: kadang power-up, lebih sering deretan bintang
  if (state.elapsed > 5 && Math.random() < .13 && !powerUps.some((p) => p.active)) {
    const free = powerUps.filter((p) => state.pw[p.type] <= 0);
    if (free.length) { const p = free[Math.floor(Math.random() * free.length)]; p.active = true; p.mesh.visible = true; p.mesh.position.set(LANE_X[Math.floor(Math.random() * 3)], 1.25, z - 9); return; }
  }
  if (Math.random() < .65) { const lane = Math.floor(Math.random() * 3); for (let i = 0; i < 4; i++) placeCoin(lane, z - 8 - i * 1.7); }
}
function placeObstacle(type, lane, z) {
  const o = obstacles.find((x) => !x.active && x.type === type); if (!o) return;
  o.active = true; o.lane = lane; o.mesh.visible = true;
  o.mesh.position.set(type === 'wall' ? LANE_X[lane] : 0, 0, z);
}
function placeCoin(lane, z) { const c = coins.find((x) => !x.active); if (!c) return; c.active = true; c.mesh.visible = true; c.mesh.position.set(LANE_X[lane], 1.1, z); }

function tickPlay(dt) {
  state.elapsed += dt;
  state.speed = Math.min(tune.max, tune.base + state.elapsed * tune.accel);
  music.setTempo(116 + (state.speed - tune.base) / (tune.max - tune.base) * 28); // musik makin cepat bersama Bolu
  const dz = state.speed * dt; state.dist += dz;

  if (input.lane !== state.targetLane) { state.targetLane = input.lane; sfx.lane(); run.lanes++; }
  player.position.x += (LANE_X[state.targetLane] - player.position.x) * Math.min(1, dt * tune.laneLerp);

  // lompat — boleh langsung dari jongkok (jongkok dibatalkan)
  const bootsOn = state.pw.boots > 0, flying = state.pw.rocket > 0;
  const jumpReq = input.jump && !state.jumping;
  if (input.jump && !state.jumping && !flying) { state.vy = tune.jumpV * (bootsOn ? 1.3 : 1); state.jumping = true; state.diving = false; state.slideOnLand = false; state.slide = 0; state.air2 = false; bootsOn ? sfx.boing() : sfx.jump(); run.jumps++; }
  else if (input.jump && state.jumping && bootsOn && !state.air2 && !state.diving) { // sepatu awan: lompat lagi di udara
    state.air2 = true; state.vy = tune.jumpV * 1.15; sfx.boing(); run.jumps++; dust.puff(player.position.x, state.y * 0 + PLAYER_Z, 6, .6); burst(player.position.x, state.y + .2, 0, 10);
  }
  const jumpNow = jumpReq && !flying;
  input.jump = false;
  // merunduk saat di udara → menukik turun, lalu langsung jongkok begitu mendarat
  if (input.duckEdge && state.jumping && !state.diving) { state.diving = true; state.slideOnLand = true; state.vy = Math.min(state.vy, -tune.jumpV * 1.2); sfx.duck(); run.dives++; run.ducks++; }
  if (flying) {
    // roket: naik halus ke ketinggian jelajah, melayang di atas rintangan; di detik terakhir turun pelan
    const cruise = state.pw.rocket > 1.3 ? 4.2 : 0;
    state.y += (cruise - state.y) * Math.min(1, dt * (cruise ? 3.2 : 2.2)); if (!cruise && state.y < .35) { state.y = 0; state.pw.rocket = 0.0001; } state.vy = 0; state.jumping = state.y > 0; state.diving = false; state.slide = 0; state.slideOnLand = false; state.fly += dt;
    input.duckEdge = false;
  } else if (state.jumping) {
    state.vy += tune.gravity * (state.diving ? 2.2 : 1) * dt; state.y += state.vy * dt;
    if (state.y <= 0) {
      state.y = 0; state.jumping = false; state.diving = false; state.vy = 0; dust.puff(player.position.x, PLAYER_Z, 6, .6);
      if (state.slideOnLand) { state.slideOnLand = false; state.slide = tune.slide; }
    }
  } else if (input.duckEdge && state.slide <= 0) { state.slide = tune.slide; sfx.duck(); run.ducks++; }
  input.duckEdge = false;
  if (state.slide > 0) state.slide -= dt;
  const sliding = !state.jumping && (state.slide > 0 || input.duck);
  state.sliding = sliding;
  player.position.y = state.y;

  for (const k in state.pw) if (state.pw[k] > 0) {
    state.pw[k] = Math.max(0, state.pw[k] - dt);
    if (state.pw[k] === 0) { if (k === 'shield') toast('Perisai habis'); if (k === 'rocket') { state.invuln = Math.max(state.invuln, 1.0); toast('Roket habis, mendarat ✨'); } if (k === 'boots') state.air2 = false; }
  }
  // tampilan: sepatu awan di kaki, roket di punggung (api berkelip)
  boots.visible = state.pw.boots > 0; jetpack.visible = state.pw.rocket > 0;
  if (jetpack.visible) { const fl = .75 + Math.sin(state.elapsed * 40) * .25; for (const f of jetpack.userData.flames) f.scale.set(1, fl, 1); if (!REDUCED && Math.random() < .5) dust.puff(player.position.x, PLAYER_Z + .6, 1, .3); }
  if (boots.visible && state.jumping) boots.position.y = Math.sin(state.elapsed * 14) * .03; else boots.position.y = 0;
  state.invuln = Math.max(0, state.invuln - dt);
  renderPowers();
  shieldBubble.scale.setScalar(1 + Math.sin(state.elapsed * 6) * .03);
  shieldBubble.material.opacity = state.pw.shield > 0 && state.pw.shield < 2 ? (Math.sin(state.elapsed * 20) > 0 ? .38 : .12) : .38; // berkedip saat hampir habis

  ground.scroll(dz);
  // jalan pelan-pelan tampak berbelok kiri-kanan (visual saja; jalur permainan tetap lurus)
  curve.uBendX.value = Math.sin(state.dist * .016) * .0012;
  scenery.scroll(dz);
  clouds.scroll(dz, dt);
  state.nextSpawnZ += dz;
  if (state.nextSpawnZ > SPAWN_Z + state.gap && !eaters.some((x) => x.active) && !boss.active && state.dist < boss.nextAt - 60) { spawnRow(SPAWN_Z); state.nextSpawnZ = SPAWN_Z; state.gap = nextGap(); }

  const px = player.position.x, pyTop = state.y + (sliding ? 1.0 : 1.9);
  for (const o of obstacles) {
    if (!o.active) continue;
    o.mesh.position.z += dz;
    if (o.mesh.position.z > 9) { o.active = false; o.mesh.visible = false; continue; }
    if (Math.abs(o.mesh.position.z - PLAYER_Z) < .8 && state.invuln <= 0 && state.pw.rocket <= 0) {
      let hit = false;
      if (o.type === 'wall') hit = Math.abs(px - LANE_X[o.lane]) < 1.2 && state.y < 2.2;
      else if (o.type === 'low') hit = state.y < .6;
      else if (o.type === 'high') hit = pyTop > 1.65;
      if (hit && state.pw.shield > 0) { // perisai pecah, rintangan terpental
        state.pw.shield = 0; state.invuln = .6; o.active = false; o.mesh.visible = false;
        sfx.shieldPop(); burst(o.type === 'wall' ? LANE_X[o.lane] : px, 1.2, PLAYER_Z - .5, 24); dust.puff(px, PLAYER_Z - .8, 8, 1.2); toast('Perisai menyelamatkanmu! 🛡️');
        renderPowers(); continue;
      }
      if (hit) { gameOver(); return; }
    }
  }
  if (tickBoss(dt, px, jumpNow)) return;
  const magnet = state.pw.magnet > 0 || state.pw.rocket > 0, value = state.pw.double > 0 ? 2 : 1;
  for (const c of coins) {
    if (!c.active) continue;
    const p = c.mesh.position;
    p.z += dz; c.mesh.rotation.y += dt * 3;
    if (magnet && p.z > -22) { const k = Math.min(1, dt * 7); p.x += (px - p.x) * k; p.y += (state.y + 1.1 - p.y) * k; if (p.z < PLAYER_Z) p.z += (PLAYER_Z - p.z) * Math.min(1, dt * 3); }
    else p.y = 1.15 + Math.sin(state.elapsed * 5 + p.z * .4) * .12;
    if (p.z > 9) { c.active = false; c.mesh.visible = false; continue; }
    if (Math.abs(p.z - PLAYER_Z) < .9 && Math.abs(px - p.x) < .95 && Math.abs(p.y - (state.y + 1.1)) < 1.4) {
      c.active = false; c.mesh.visible = false; state.coinsTaken += value; sfx.coin(); burst(p.x, 1.2, 0, value > 1 ? 12 : 8);
      ui.coins.parentElement.classList.add('pulse'); setTimeout(() => ui.coins.parentElement.classList.remove('pulse'), 150);
    }
  }
  for (const pu of powerUps) {
    if (!pu.active) continue;
    const p = pu.mesh.position;
    p.z += dz; p.y = 1.3 + Math.sin(state.elapsed * 4) * .15;
    if (p.z > 9) { pu.active = false; pu.mesh.visible = false; continue; }
    if (Math.abs(p.z - PLAYER_Z) < 1 && Math.abs(px - p.x) < 1.1 && state.y < 2.6) { pu.active = false; pu.mesh.visible = false; grantPower(pu.type); }
  }
  // Pemakan Kue: monster kotak tanpa wajah datang dari depan di satu jalur. Hindari dengan pindah jalur (seperti dinding peti), atau lompat tinggi dengan Sepatu Awan / terbang dengan Roket.
  // Adil: tidak muncul kalau akan tiba bersamaan dengan baris rintangan (selisih < 1 dtk), dan selama ia berlari
  // baris rintangan baru ditahan, jadi selalu ada satu jalur yang aman.
  if (state.elapsed > 12 && !boss.active && state.dist < boss.nextAt - 90 && (state.nextEater -= dt) <= 0) {
    const vE = state.speed + 6 + state.speed * .35, tE = -SPAWN_Z / vE;
    const clash = obstacles.some((o) => o.active && Math.abs(-o.mesh.position.z / state.speed - tE) < 1.0);
    const e = clash ? null : eaters.find((x) => !x.active);
    state.nextEater = clash ? .4 : 9 + Math.random() * 6 - Math.min(4, state.elapsed / 40);
    if (e) { e.active = true; e.mesh.visible = true; e.lane = Math.floor(Math.random() * 3); e.mesh.position.set(LANE_X[e.lane], 0, SPAWN_Z); e.mesh.rotation.y = Math.PI; e.warned = false; sfx.nom(); toast('Pemakan Kue datang! 🍰', 1400); }
  }
  for (const e of eaters) {
    if (!e.active) continue;
    const ez = e.mesh.position;
    ez.z += dz + (6 + state.speed * .35) * dt;                                       // lebih cepat dari rintangan: lari ke arah Bolu
    e.phase += dt * 9; e.mesh.userData.body.position.y = Math.abs(Math.sin(e.phase)) * .22; e.mesh.userData.body.rotation.z = Math.sin(e.phase) * .06; // melompat-lompat
    if (ez.z > 9) { e.active = false; e.mesh.visible = false; continue; }
    if (Math.abs(ez.z - PLAYER_Z) < 1.1 && state.invuln <= 0 && state.pw.rocket <= 0 && Math.abs(px - ez.x) < 1.25 && state.y < 2.2) {
      if (state.pw.shield > 0) {
        state.pw.shield = 0; state.invuln = .6; e.active = false; e.mesh.visible = false;
        sfx.shieldPop(); burst(px, 1.2, PLAYER_Z - .5, 24); toast('Perisai menyelamatkanmu! 🛡️'); renderPowers(); continue;
      }
      gameOver(); return;
    }
  }
  for (const c of confetti) {
    if (c.life <= 0) continue; c.life -= dt; c.v.y += GRAVITY * .35 * dt;
    c.mesh.position.addScaledVector(c.v, dt); c.mesh.position.z += dz * .5; c.mesh.rotation.x += dt * 8; c.mesh.rotation.y += dt * 6;
    if (c.life <= 0) c.mesh.visible = false;
  }

  state.score = Math.floor(state.dist / tune.distDiv) + state.coinsTaken * 10;
  if ((state.missionT = (state.missionT || 0) + dt) > .5) {
    state.missionT = 0;
    for (const m of newlyReached(runSnapshot(), announced)) { announced.add(m.id); sfx.cheer(); toast(`🎯 Misi selesai: ${missionText(m)}!`, 1800); }
  }
  if (state.score >= state.nextMilestone) { toast(['Hebat! 🌟', 'Wow, terus! 🚀', 'Juara! 🏆'][Math.floor(Math.random() * 3)]); state.nextMilestone += 150; }
  ui.score.textContent = state.score; ui.dist.textContent = Math.floor(state.dist); ui.coins.textContent = state.coinsTaken;
  ui.gesture.textContent = sliding ? '🙇 MERUNDUK' : state.diving ? '⬇️ MENUKIK' : state.jumping ? '🦘 LOMPAT' : ['⬅️ KIRI', '🙂 TENGAH', '➡️ KANAN'][state.targetLane];
}

// Boss Bolu Hitam: aba-aba (jalur merah) → pukulan. Pindah jalur untuk menghindar; kalau meleset ia pusing, lompat untuk memukulnya.
function tickBoss(dt, px, jumped) {
  const nearLane = LANE_X.findIndex((x) => Math.abs(px - x) < 1.2);
  const lane = state.y >= 2.2 ? -1 : nearLane;
  const clear = !obstacles.some((o) => o.active) && !eaters.some((e) => e.active);
  const prot = state.pw.shield > 0 || state.pw.rocket > 0 || state.invuln > 0;
  const was = boss.phase;
  const ev = boss.update(dt, { dist: state.dist, lane, jumped, protectedNow: prot, clear });
  const R = bossModel.root;
  if (ev.includes('enter')) { R.visible = true; bossUi.box.hidden = false; bossModel.setMood('angry'); R.position.set(LANE_X[1], 0, -40); toast('⚫ Bolu Hitam datang! Hindari pukulannya!', 2000); sfx.nom(); }
  if (ev.includes('windup')) { bossMark.visible = true; bossModel.setMood('angry'); bossUi.tip.textContent = '⚠️ Pindah jalur!'; sfx.swish(); }
  if (ev.includes('punch')) { bossMark.visible = false; sfx.swish(); bossUi.tip.textContent = ''; }
  if (ev.includes('blocked')) { if (state.pw.shield > 0) { state.pw.shield = 0; state.invuln = Math.max(state.invuln, .6); renderPowers(); } sfx.shieldPop(); toast('Pukulan tertahan! 🛡️'); burst(px, 1.4, PLAYER_Z - .5, 20); }
  if (ev.includes('dodged')) { sfx.cheer(); bossModel.setMood('dizzy'); bossUi.tip.textContent = '💫 Lompat untuk memukul!'; toast('Meleset! Bolu Hitam pusing 💫', 1500); }
  if (ev.includes('recovered')) bossModel.setMood('angry');
  if (ev.includes('boss-hit')) { sfx.thud(); burst(R.position.x, 2.4, R.position.z, 18); bossModel.setMood('angry'); bossUi.tip.textContent = ''; }
  if (ev.includes('defeated')) { bossModel.setMood('dizzy'); state.coinsTaken += BOSS_CFG.reward; sfx.cheer(); burst(R.position.x, 2.5, R.position.z, 40); bossUi.tip.textContent = ''; toast(`Bolu Hitam kalah! +${BOSS_CFG.reward} ⭐`, 2200); }
  if (ev.includes('leave')) bossHide();
  if (ev.includes('hit-player')) { sfx.thud(); bossHide(); gameOver(); return true; }
  if (!boss.active) return false;
  // posisi & animasi
  const k = Math.min(1, dt * 6);
  let tx = LANE_X[boss.target] ?? 0, tz = -14, hop = 0;
  switch (boss.phase) {
    case 'enter': tx = LANE_X[1]; tz = -14; R.position.z += (tz - R.position.z) * Math.min(1, dt * 3); R.position.x += (tx - R.position.x) * k; break;
    case 'windup': R.position.x += (tx - R.position.x) * Math.min(1, dt * 8); R.position.z += (-14 - R.position.z) * k; R.position.y = Math.sin(boss.t * 22) * .08; R.rotation.z = Math.sin(boss.t * 30) * .06; break;
    case 'punch': R.position.x = tx; R.position.z += (PLAYER_Z - 1.6 - R.position.z) * Math.min(1, boss.punchProgress * 1.2 + dt * 6); R.rotation.z = 0; R.position.y = 0; break;
    case 'dizzy': R.position.x += (px - R.position.x) * Math.min(1, dt * 2.5); R.position.z += (-2.6 - R.position.z) * Math.min(1, dt * 3); R.rotation.z = Math.sin(boss.t * 5) * .14; R.position.y = 0; break;
    case 'hurt': R.position.z += (-9 - R.position.z) * Math.min(1, dt * 5); R.rotation.z = Math.sin(boss.t * 30) * .12; break;
    case 'defeated': R.position.z -= dt * 12; R.position.y += dt * 2; R.rotation.z += dt * 6; break;
  }
  if (boss.phase !== 'defeated') R.rotation.z = boss.phase === 'dizzy' || boss.phase === 'hurt' || boss.phase === 'windup' ? R.rotation.z : 0;
  bossMark.visible = boss.phase === 'windup' && Math.sin(boss.t * 18) > -.3;
  bossMark.position.set(LANE_X[boss.target] ?? 0, .06, -6);
  bossMark.material.opacity = .25 + Math.min(.4, boss.t * .35);
  bossModel.update(dt, { state: boss.phase === 'dizzy' || boss.phase === 'defeated' ? 'dizzy' : 'idle', speed: 0, vy: 0, lean: 0 });
  bossUi.hp.textContent = '❤'.repeat(Math.max(0, boss.hp)) + '🖤'.repeat(Math.max(0, BOSS_CFG.hp - boss.hp));
  return false;
}

// ---------------------------------------------------------------------------
// Lemari Bolu: skin & upgrade
// ---------------------------------------------------------------------------
let preview = save.skin, previewTrail = save.trail, shopTab = 'skins';
function openShop() {
  state.shopFrom = state.mode === 'over' ? 'over' : 'start';
  state.mode = 'shop'; preview = save.skin; previewTrail = save.trail;
  show(ui.start, false); show(ui.over, false); show(ui.hud, false); show(ui.shop, true);
  bolu.setMood('happy'); player.position.set(0, 0, PLAYER_Z); state.y = 0; state.jumping = false;
  renderShop();
}
function closeShop() {
  if (preview !== save.skin) setSkin(save.skin);
  previewTrail = save.trail; setTrail(save.trail);
  show(ui.shop, false);
  state.mode = state.shopFrom;
  if (state.shopFrom === 'over') { show(ui.over, true); show(ui.hud, true); refreshWallet(); ui.unlockHint.hidden = true; } else { show(ui.start, true); renderProgress(); }
}
function renderShop() {
  refreshWallet();
  show(ui.skinList, shopTab === 'skins'); show(ui.trailList, shopTab === 'trails'); show(ui.upList, shopTab === 'ups');
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t.dataset.tab === shopTab));
  ui.skinList.innerHTML = SKINS.map((s) => {
    const owned = isOwned(s), equipped = s.id === save.skin;
    const label = equipped ? 'Dipakai ✓' : owned ? 'Pakai' : s.level ? `Level ${s.level}` : `⭐ ${s.price}`;
    const cls = ['skin', s.id === preview ? 'sel' : '', owned ? '' : 'locked', !owned && (s.level || s.price > save.wallet) ? 'cant' : ''].join(' ');
    return `<button class="${cls}" data-id="${s.id}" style="--cream:${s.cream}"><span class="sw" style="background:${s.body}"><em>${TOPPER_ICON[s.topper]}</em></span><b>${s.name}</b><small>${owned ? '' : '🔒 '}${label}</small></button>`;
  }).join('');
  ui.trailList.innerHTML = TRAILS.map((t) => {
    const owned = ownsTrail(t), equipped = t.id === save.trail;
    const label = equipped ? 'Dipakai ✓' : owned ? 'Pakai' : t.level ? `Level ${t.level}` : `⭐ ${t.price}`;
    const cls = ['skin', 'trail', t.id === previewTrail ? 'sel' : '', owned ? '' : 'locked', !owned && (t.level || t.price > save.wallet) ? 'cant' : ''].join(' ');
    return `<button class="${cls}" data-trail="${t.id}"><span class="ti">${t.icon}</span><b>${t.name}</b><small>${owned ? '' : '🔒 '}${label}</small></button>`;
  }).join('');
  ui.upList.innerHTML = Object.entries(POWERS).map(([k, p]) => {
    const lv = save.up[k], price = UP_PRICES[lv];
    const btn = price == null ? '<button disabled>Maks</button>' : `<button data-up="${k}" ${price > save.wallet ? 'disabled' : ''}>⭐ ${price}</button>`;
    return `<div class="up"><span class="ic">${p.icon}</span><div><b>${p.name} · ${powerDuration(lv, k)} dtk</b><small>${p.desc}</small><div class="lv">${Array.from({ length: UP_MAX }, (_, i) => `<span class="${i < lv ? 'on' : ''}"></span>`).join('')}</div></div>${btn}</div>`;
  }).join('');
  // tombol utama: beli skin yang sedang dicoba, atau selesai
  const ps = skinById(preview), pt = trailById(previewTrail);
  const item = shopTab === 'skins' && !isOwned(ps) ? ps : shopTab === 'trails' && !ownsTrail(pt) ? pt : null;
  if (item) {
    ui.shopDone.textContent = item.level ? `Capai Level ${item.level} untuk membuka (sekarang Lv ${save.level})` : item.price <= save.wallet ? `Beli ${item.name} · ⭐ ${item.price}` : `Kurang ⭐ ${item.price - save.wallet}`;
    ui.shopDone.dataset.buy = item.level || item.price > save.wallet ? '' : (item.icon ? 'trail:' : 'skin:') + item.id;
    ui.shopDone.disabled = !ui.shopDone.dataset.buy;
  } else { ui.shopDone.textContent = 'Selesai'; ui.shopDone.dataset.buy = ''; ui.shopDone.disabled = false; }
}
ui.skinList.addEventListener('click', (e) => {
  const b = e.target.closest('.skin'); if (!b) return;
  const s = skinById(b.dataset.id);
  if (s.id !== preview) { preview = s.id; setSkin(s.id); burst(0, 1.6, 0, 10); }
  if (isOwned(s) && save.skin !== s.id) { save.skin = s.id; persist(); sfx.coin(); toast(`Bolu ${s.name} ${TOPPER_ICON[s.topper]}`); }
  renderShop();
});
ui.trailList.addEventListener('click', (e) => {
  const b = e.target.closest('[data-trail]'); if (!b) return;
  const t = trailById(b.dataset.trail);
  previewTrail = t.id; setTrail(t.id);
  if (ownsTrail(t) && save.trail !== t.id) { save.trail = t.id; persist(); sfx.coin(); toast(`Jejak ${t.name} ${t.icon}`); }
  renderShop();
});
ui.upList.addEventListener('click', (e) => {
  const b = e.target.closest('[data-up]'); if (!b) return;
  const k = b.dataset.up, price = UP_PRICES[save.up[k]];
  if (price == null || price > save.wallet) { sfx.nope(); return; }
  save.wallet -= price; save.up[k]++; persist(); sfx.buy(); toast(`${POWERS[k].icon} ${POWERS[k].name} level ${save.up[k] + 1}!`);
  renderShop();
});
ui.shopDone.addEventListener('click', () => {
  const [kind, id] = (ui.shopDone.dataset.buy || '').split(':');
  if (kind === 'skin') {
    const s = skinById(id);
    if (s.price > save.wallet) { sfx.nope(); return; }
    save.wallet -= s.price; save.owned.push(id); save.skin = id; persist();
    sfx.buy(); burst(0, 1.8, 0, 40); toast(`Skin ${s.name} jadi milikmu! ${TOPPER_ICON[s.topper]}`, 1600);
    const a = checkAchievements(); if (a.ach.length) setTimeout(() => toast(`${MEDAL[a.ach[0].tier]} Prestasi ${a.ach[0].name}! +${a.stars} ⭐`, 1800), 1700);
    renderShop(); return;
  }
  if (kind === 'trail') {
    const t = trailById(id);
    if (t.price > save.wallet) { sfx.nope(); return; }
    save.wallet -= t.price; save.ownedTrails.push(id); save.trail = id; persist();
    sfx.buy(); burst(0, 1.8, 0, 40); toast(`Jejak ${t.name} jadi milikmu! ${t.icon}`, 1600);
    renderShop(); return;
  }
  closeShop();
});
document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => { shopTab = t.dataset.tab; renderShop(); }));
$('btn-shop-close').addEventListener('click', closeShop);
addEventListener('keydown', (e) => { if (e.key === 'Escape' && state.mode === 'shop') closeShop(); });
// prestasi
$('btn-ach').addEventListener('click', () => { unlock(); renderAch(); show(ui.ach, true); });
$('btn-ach-close').addEventListener('click', () => show(ui.ach, false));
ui.ach.addEventListener('click', (e) => { if (e.target === ui.ach) show(ui.ach, false); });
renderProgress();
document.querySelectorAll('.open-shop').forEach((b) => b.addEventListener('click', () => { unlock(); openShop(); }));

// ---------------------------------------------------------------------------
// Kualitas adaptif: kalau rata-rata frame > 20 ms (≈ di bawah 50 fps), turunkan resolusi bertahap
// ---------------------------------------------------------------------------
const perf = { sum: 0, n: 0 };
function adaptQuality(dt) {
  if (document.hidden || dt >= .05) return; // abaikan frame saat tab disembunyikan / tersendat sekali
  perf.sum += dt; perf.n++;
  if (perf.n < 120) return;
  const avg = perf.sum / perf.n; perf.sum = 0; perf.n = 0;
  if (avg > .02 && pixelRatio > 1) {
    pixelRatio = Math.max(1, pixelRatio - .25);
    renderer.setPixelRatio(pixelRatio); resize();
  } else if (avg > .02 && renderer.shadowMap.enabled) {
    renderer.shadowMap.enabled = false; // pilihan terakhir untuk perangkat sangat lemah
    scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
  }
}

// ---------------------------------------------------------------------------
// Loop
// ---------------------------------------------------------------------------
let last = performance.now(), camY = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const raw = (now - last) / 1000, dt = Math.min(.05, raw); last = now;
  adaptQuality(raw);
  readPose(now);
  if (state.mode === 'calib') tickCalib(now);
  else if (state.mode === 'play') tickPlay(dt);
  else if (state.mode === 'over') {
    state.overT += dt;
    // lompat/angkat tangan untuk main lagi — beri jeda supaya lompatan yang menabrak tidak langsung memulai ulang
    if (input.jump && state.overT > 1.2) beginPlay();
    input.jump = false;
  } else input.jump = false;
  if (state.mode !== 'play') input.duckEdge = false;
  if (state.mode !== 'pause') {
    const st = state.mode === 'play' ? (state.jumping ? (state.diving ? 'dive' : 'air') : state.sliding ? 'slide' : 'run') : state.mode === 'over' ? 'dizzy' : 'idle';
    bolu.update(dt, { state: st, speed: state.speed, vy: state.vy, lean: (LANE_X[state.targetLane] - player.position.x) * .2 });
    dust.update(dt, st === 'run', player.position.x, PLAYER_Z);
    trail.update(dt, state.mode === 'play' ? st !== 'slide' : state.mode === 'shop', player.position, state.mode === 'shop');
    if (state.mode !== 'play') clouds.scroll(0, dt);
    for (const pu of powerUps) if (pu.active) pu.icon.rotation.y += dt * 2.5;
  }
  // kamera: ikuti Bolu saat main, mendekat saat di lemari
  cam.blend += ((state.mode === 'shop' ? 1 : 0) - cam.blend) * Math.min(1, dt * 5);
  cam.menu += ((state.mode === 'start' ? 1 : 0) - cam.menu) * Math.min(1, dt * 4);
  const follow = player.position.x * .35 * (1 - cam.blend);
  // kamera ikut naik saat Bolu terbang/melompat tinggi supaya tetap terlihat (halus, 55 % dari ketinggiannya)
  camY += ((state.mode === 'play' ? state.y * .55 : 0) - camY) * Math.min(1, dt * 6);
  camera.position.lerpVectors(cam.play, cam.shop, cam.blend); camera.position.lerp(cam.title, cam.menu); camera.position.x += follow; camera.position.y += camY;
  cam.look.lerpVectors(cam.playLook, cam.shopLook, cam.blend); cam.look.lerp(cam.titleLook, cam.menu); cam.look.x += follow; cam.look.y += camY * .8;
  camera.lookAt(cam.look);
  renderer.render(scene, camera);
}
requestAnimationFrame(loop);
if (new URLSearchParams(location.search).has('debug')) window.__game = { boss, bossModel, state, save, run, endRun, daily, renderProgress, gameOver, setTrail, grantPower, powerUps, eaters, boots, jetpack, openShop, pose, input, setPoseFrom, applyPose, processFrame, renderer, scene, setSkin, beginPlay, get pixelRatio() { return pixelRatio; }, music, get tune() { return tune; }, get player() { return player; } };

let lastSize = '';
function resize() {
  const [w, h] = viewSize(), key = `${w}x${h}x${pixelRatio}`;
  if (key === lastSize) return; lastSize = key;
  renderer.setSize(w, h, false); fitCamera();
}
// iOS Safari: event resize bisa datang sebelum tata letak selesai → ukur ulang lewat beberapa jalur
if (window.ResizeObserver) new ResizeObserver(resize).observe(canvas);
addEventListener('resize', resize);
addEventListener('orientationchange', () => { resize(); setTimeout(resize, 250); setTimeout(resize, 600); });
if (window.visualViewport) visualViewport.addEventListener('resize', resize);

// Tombol
ui.mute.textContent = isMuted() ? '🔇' : '🔊';
ui.mute.addEventListener('click', () => { setMuted(!isMuted()); ui.mute.textContent = isMuted() ? '🔇' : '🔊'; });
const btnMusic = $('btn-music');
btnMusic.classList.toggle('off', !music.on);
btnMusic.addEventListener('click', () => {
  unlock(); music.on = !music.on; btnMusic.classList.toggle('off', !music.on);
  if (music.on && state.mode === 'play') music.start();
  toast(music.on ? 'Musik nyala 🎵' : 'Musik mati');
});
// Tombol utama membuka layar pra-izin; kamera baru diminta saat "Izinkan Kamera" diketuk.
$('btn-start').addEventListener('click', () => { unlock(); show(ui.start, false); show($('camperm'), true); });
let camBusy = false;
async function requestCamera() {
  if (camBusy) return; camBusy = true;
  const btn = $('btn-allow'), retry = $('btn-cam-retry'); btn.disabled = true; btn.textContent = 'Menunggu izin…'; retry.disabled = true;
  try { await startCamera(); show($('camperm'), false); show($('camerr'), false); beginCalib(); }
  catch (e) { console.warn(e); camSession.stop(); showCamError(e); }
  finally { camBusy = false; btn.disabled = false; btn.textContent = '📷 Izinkan Kamera'; retry.disabled = false; }
}
$('btn-allow').addEventListener('click', () => { unlock(); requestCamera(); });
$('btn-cam-retry').addEventListener('click', () => { unlock(); show($('camerr'), false); show($('camperm'), true); requestCamera(); });
const noCam = () => { unlock(); show($('camperm'), false); show($('camerr'), false); input.source = 'keyboard'; beginPlay(); };
$('btn-cam-nocam').addEventListener('click', noCam); $('btn-perm-nocam').addEventListener('click', noCam);
$('btn-perm-back').addEventListener('click', () => { show($('camperm'), false); show(ui.start, true); });
$('btn-keys').addEventListener('click', () => { unlock(); input.source = 'keyboard'; show(ui.start, false); beginPlay(); });
$('btn-retry').addEventListener('click', () => { unlock(); beginPlay(); });
$('btn-resume').addEventListener('click', togglePause);
$('btn-pause').addEventListener('click', () => { if (state.mode === 'play') togglePause(); });
$('btn-home-pause').addEventListener('click', goHome);
$('btn-home-over').addEventListener('click', goHome);
