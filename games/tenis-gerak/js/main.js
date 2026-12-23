// main.js - Tenis Gerak: wiring of render, input (pose / keyboard / pointer), match sim and HUD.
import * as THREE from 'three';
import { COURT } from './constants.js';
import { createCourt } from './court.js';
import { createCharacter } from './character.js';
import { createBallView } from './ball-view.js';
import { createFx } from './fx.js';
import { hud } from './hud.js';
import { createMatch } from './match.js';
import { display } from './scoring.js';
import { createMover, createSwingDetector, bodyFromLandmarks, assistX } from './motion.js';
import { predictBounce } from './physics.js';
import { sfx, unlock, setMuted } from './audio.js';
import { lowLightTune } from './cam-light.js';
import { CameraSession, askCamera } from './cam-access.js';
import { armsFromLandmarks, fakeLandmarks } from './livearm.js';
import { zoneFromInput } from './aim.js';

const Q = new URLSearchParams(location.search);
const DEBUG = Q.has('debug');
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ------------------------------------------------------------------ renderer / scene
const canvas = $('game');
// TV / ?lite=1: render ringan (tanpa antialias, piksel 1x). ?lite=0 memaksa mode penuh.
const UA = navigator.userAgent || '';
const LITE = Q.get('lite') === '1' || (Q.get('lite') !== '0' && /Android/i.test(UA) && (/\bTV\b|BRAVIA|SmartTV|AFT[A-Z0-9]+|Chromecast|MiBOX|Mi Box|Large Screen|GoogleTV|AndroidTV/i.test(UA)));
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !LITE && !Q.has('lite'), powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(52, 16 / 9, 0.1, 400);
const court = createCourt();
scene.add(court.group); court.setupLights(scene);
const ballView = createBallView(); scene.add(ballView.group); if (ballView.shadow) scene.add(ballView.shadow);
const fx = createFx(scene);
const chars = [
  createCharacter({ shirt: 0x3aa0ff, shorts: 0x1f4f9a, cap: 0xffffff, hand: 'right', racketFrame: 0xe23a3a }),
  createCharacter({ shirt: 0xff8a3a, shorts: 0xa84a12, cap: 0xffffff, hand: 'right', racketFrame: 0x2a9d5c }),
];
chars.forEach((c, i) => { scene.add(c.root); c.root.rotation.y = i === 0 ? 0 : Math.PI; });
const rangeRing = fx.rangeIndicator ? fx.rangeIndicator(2.3) : null;
const aimRing = fx.ringSweetSpot ? fx.ringSweetSpot(0, -6) : null;
if (aimRing) aimRing.setVisible(false);
const aimBig = new THREE.Mesh(new THREE.RingGeometry(0.85, 1.05, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }));
aimBig.rotation.x = -Math.PI / 2; aimBig.position.y = 0.02; aimBig.visible = false; scene.add(aimBig);

function resize() {
  const vv = window.visualViewport, w = Math.round((vv && vv.width) || window.innerWidth), h = Math.round((vv && vv.height) || window.innerHeight);
  document.documentElement.style.setProperty('--app-h', h + 'px');
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, LITE ? 1 : 1.75));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  court.setupCamera(camera);
  if (court.fitCamera) court.fitCamera(camera, camera.aspect);
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize); window.addEventListener('orientationchange', () => setTimeout(resize, 200));
if (window.visualViewport) window.visualViewport.addEventListener('resize', resize);
resize();

// ------------------------------------------------------------------ settings
const S = { level: 'mudah', hand: 'right', twoPlayer: false, source: 'keyboard', muted: false };
try { Object.assign(S, JSON.parse(localStorage.getItem('tenis-gerak') || '{}'), { source: 'keyboard' }); } catch {}
const persist = () => { try { localStorage.setItem('tenis-gerak', JSON.stringify({ level: S.level, hand: S.hand, twoPlayer: S.twoPlayer })); } catch {} };

// ------------------------------------------------------------------ input: pose
const pose = { ok: false, body: null, lastSeen: 0, landmarker: null, stream: null, lm: null };
const movers = [createMover(), createMover()];
const mover = movers[0];
const swingDets = [createSwingDetector(), createSwingDetector()];
const swingDet = swingDets[0];
const slots = [{ body: null, lastSeen: -9, lm: null }, { body: null, lastSeen: -9, lm: null }];
const nowS = () => performance.now() / 1000;
const fresh = (i, w = 1.5) => !!slots[i].body && nowS() - slots[i].lastSeen < w;
let calibrated = false;
const video = $('cam');
let pendingSwing = null;       // swing buffered until the ball is in reach (auto-swing window)
const SWING_BUFFER = 0.4;

function feedBody(b, t, slot = 0, lm = null) {
  const sl = slots[slot]; sl.body = b; sl.lastSeen = nowS(); sl.armLm = lm;
  if (slot === 0) { pose.body = b; pose.ok = true; pose.lastSeen = nowS(); }
  if (S.source !== 'pose' && !calibrated) S.source = 'pose';
  // pergelangan tangan tak terlihat jelas (gelap/di luar frame) → jangan hitung ayunan palsu
  const sw = (b.wVis ?? 1) < 0.3 ? null : swingDets[slot].update(b.wx, b.wy, b.sx, b.sy, b.sw, t, slot === 0 ? S.hand : 'right');
  if (sw && game.running) onPlayerSwing(S.twoPlayer ? slot : 0, { ...sw, fromPose: true });
  if (sw && slot === 0) hud.setSwingPower && hud.setSwingPower(sw.power);
  return sw;
}
// Injected pose: body measures (+ optional elbow `ex,ey` / `lm`). Without `lm`, a plausible arm is synthesized from the wrist so the live arm can be tested.
window.__injectPose = (b) => {
  const t = b.t ?? performance.now() / 1000; S.source = 'pose'; const body = { cx: 0.5, sx: 0.5, sy: 0.4, sw: 0.2, wx: 0.5, wy: 0.6, ...b };
  let lm = b.lm || null;
  if (!lm && !b.noArm) {
    const half = body.sw / 2, rs = [body.sx + half, body.sy], ls = [body.sx - half, body.sy];
    const ex = b.ex ?? (rs[0] + (body.wx - rs[0]) * 0.5), ey = b.ey ?? (rs[1] + (body.wy - rs[1]) * 0.5 + 0.03);
    lm = fakeLandmarks({ rs, ls, rElbow: [ex, ey], rWrist: [body.wx, body.wy] });
  }
  return feedBody(body, t, b.slot || 0, lm);
};
window.__injectLandmarks = (lm, slot = 0) => { S.source = 'pose'; slots[slot].lm = lm; return feedBody(bodyFromLandmarks(lm, slot === 0 ? S.hand : 'right'), performance.now() / 1000, slot, lm); };

const camSession = new CameraSession(video, { onLost: () => { pose.stream = null; } });
camSession.bindLifecycle();
async function loadModel() {
  if (pose.landmarker) return;
  const base = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
  const vision = await import(base);
  const files = await vision.FilesetResolver.forVisionTasks(base + '/wasm');
  const mk = (delegate) => vision.PoseLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task', delegate },
    runningMode: 'VIDEO', numPoses: 1,
  });
  // GPU sering gagal di browser TV: otomatis pakai CPU supaya tetap bisa main.
  try { pose.landmarker = await mk('GPU'); pose.delegate = 'GPU'; } catch (e) { pose.landmarker = await mk('CPU'); pose.delegate = 'CPU'; }
}
function onStream() {
  pose.stream = camSession.stream;
  lowLightTune(pose.stream.getVideoTracks()[0]).catch(() => {});
  S.source = 'pose';
}
let lastVT = -1;
const poseCanvas = document.createElement('canvas'); poseCanvas.width = 320; poseCanvas.height = 240;
function pollPose(t) {
  if (!pose.landmarker || video.readyState < 2 || video.currentTime === lastVT) return;
  lastVT = video.currentTime;
  const ctx = poseCanvas.getContext('2d'); ctx.drawImage(video, 0, 0, 320, 240);
  let res; try { res = pose.landmarker.detectForVideo(poseCanvas, performance.now()); } catch { return; }
  const all = res.landmarks || [];
  if (!all.length) { slots[0].lm = slots[1].lm = null; pose.lm = null; return; }
  const cxOf = (lm) => (lm[11].x + lm[12].x) / 2, wOf = (lm) => Math.hypot(lm[11].x - lm[12].x, lm[11].y - lm[12].y);
  if (S.twoPlayer) {
    // mirrored view: person standing on the viewer's left (raw x large) is slot 0 (blue side), the other is slot 1
    const ppl = all.slice().sort((a, b) => cxOf(b) - cxOf(a)).slice(0, 2);
    const asg = ppl.length === 2 ? [ppl[0], ppl[1]] : (cxOf(ppl[0]) > 0.5 ? [ppl[0], null] : [null, ppl[0]]);
    asg.forEach((lm, i) => { slots[i].lm = lm; if (lm) feedBody(bodyFromLandmarks(lm, i === 0 ? S.hand : 'right'), t, i); });
    pose.lm = slots[0].lm; return;
  }
  let best = all[0], bw = 0;
  for (const lm of all) { const w = wOf(lm) - Math.abs(cxOf(lm) - 0.5) * 0.3; if (w > bw) { bw = w; best = lm; } }
  pose.lm = slots[0].lm = best; feedBody(bodyFromLandmarks(best, S.hand), t);
}

// ------------------------------------------------------------------ PiP drawing
const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24]];
function drawPipSlot(c, slot) {
  if (!c) return; const g = c.getContext('2d'); const w = c.width = c.clientWidth || 240, h = c.height = Math.round(w * 0.75);
  g.fillStyle = '#16324a'; g.fillRect(0, 0, w, h);
  if (video.readyState >= 2 && pose.stream) { g.save(); g.translate(w, 0); g.scale(-1, 1); g.globalAlpha = 0.85; g.drawImage(video, 0, 0, w, h); g.restore(); g.globalAlpha = 1; }
  // centre zone line (calibrated body centre) and dead zone
  const cal = movers[slot].state; const zx = (cal.init ? cal.cx : 0.5) * w;
  g.save(); g.setLineDash([6, 6]); g.strokeStyle = 'rgba(255,255,255,.65)'; g.lineWidth = 2; g.beginPath(); g.moveTo(zx, 0); g.lineTo(zx, h); g.stroke(); g.restore();
  g.strokeStyle = slot === 0 ? '#ffe066' : '#ffb06a'; g.lineWidth = 4; g.lineCap = 'round'; g.fillStyle = slot === 0 ? '#3aa0ff' : '#ff8a3a';
  const sl = slots[slot];
  if (fresh(slot, 1.0)) {
    if (sl.lm) { for (const [a, b] of BONES) { const A = sl.lm[a], B = sl.lm[b]; g.beginPath(); g.moveTo((1 - A.x) * w, A.y * h); g.lineTo((1 - B.x) * w, B.y * h); g.stroke(); } }
    else { // skeleton synthesized from the body measures (also used by injected poses)
      const b = sl.body, s = b.sw * w / 2, sx = b.sx * w, sy = b.sy * h, hipY = sy + 0.32 * h;
      g.beginPath(); g.moveTo(sx - s, sy); g.lineTo(sx + s, sy); g.moveTo(sx - s, sy); g.lineTo(b.cx * w - s * 0.8, hipY); g.lineTo(b.cx * w + s * 0.8, hipY); g.lineTo(sx + s, sy);
      g.moveTo(sx, sy); g.lineTo(sx, sy - 0.12 * h); g.moveTo(sx + s, sy); g.lineTo(b.wx * w, b.wy * h); g.stroke();
      g.beginPath(); g.arc(sx, sy - 0.16 * h, 0.07 * h, 0, 7); g.stroke();
      g.beginPath(); g.arc(b.wx * w, b.wy * h, 6, 0, 7); g.fill();
    }
  }
}
let lastPipStatus = '';
function drawPip() {
  drawPipSlot(hud.pipCanvas, 0);
  if (S.twoPlayer) drawPipSlot(hud.pipCanvas2, 1);
  const ok = fresh(0, 1.0) && (!S.twoPlayer || fresh(1, 1.0));
  const st = ok ? 'ok' : pose.stream || slots[0].body ? 'lost' : 'noCam';
  if (st !== lastPipStatus) { lastPipStatus = st; hud.setPipStatus && hud.setPipStatus(st); }
}

// ------------------------------------------------------------------ input: keyboard
const keys = new Set();
const kb = { x: [0, 0], z: [10.2, -10.2] };
addEventListener('keydown', (e) => {
  if (e.repeat) { keys.add(e.code); return; }
  keys.add(e.code); unlock();
  if (!game.running) return;
  if (e.code === 'Space') { e.preventDefault(); onPlayerSwing(0, keySwing(0)); }
  if (e.code === 'Enter' && S.twoPlayer) onPlayerSwing(1, keySwing(1));
  if (e.code === 'Escape' || e.code === 'KeyP') pause();
});
addEventListener('keyup', (e) => keys.delete(e.code));
function keySwing(side) {
  const left = side === 0 ? (keys.has('ArrowLeft') || keys.has('KeyA')) : keys.has('KeyJ');
  const right = side === 0 ? (keys.has('ArrowRight') || keys.has('KeyD')) : keys.has('KeyL');
  const power = (side === 0 ? keys.has('ShiftLeft') || keys.has('ShiftRight') : keys.has('KeyK')) ? 0.9 : 0.5;
  return { power, aim: right ? 0.8 : left ? -0.8 : 0, stroke: null };
}
// pointer / touch: drag horizontally to move, tap/flick to swing
let ptr = null;
canvas.addEventListener('pointerdown', (e) => { unlock(); ptr = { x: e.clientX, y: e.clientY, t: performance.now(), mx: e.clientX }; if (game.running && S.source !== 'pose') kb.mouse = true; });
canvas.addEventListener('pointermove', (e) => { if (!ptr || !game.running) return; kb.mouseX = (e.clientX / innerWidth - 0.5) * 2 * COURT.halfW * 1.15; });
canvas.addEventListener('pointerup', (e) => {
  if (!ptr) return; const dx = e.clientX - ptr.x, dt = performance.now() - ptr.t; ptr = null;
  if (game.running && S.source !== 'pose') onPlayerSwing(0, { power: clamp(0.4 + Math.abs(dx) / innerWidth * 2, 0.3, 1), aim: clamp(dx / 200, -1, 1), stroke: null });
});

// ------------------------------------------------------------------ game state
const game = { running: false, paused: false, t: 0, match: null, slow: 0, resultShown: false, shownPopupFor: -1 };
let matchSeed = Q.has('seed') ? +Q.get('seed') : (Math.random() * 1e9) | 0;

function startMatch() {
  hud.showScreen(null);
  const m = createMatch({ level: S.level, seed: matchSeed++, twoPlayer: S.twoPlayer, gamesToWin: 3, tune: DEBUG && Q.has('reach') ? { reachH: +Q.get('reach') } : undefined });
  try { pose.landmarker && pose.landmarker.setOptions({ numPoses: S.twoPlayer ? 2 : 1 }); } catch {}
  m.p[0].hand = S.hand; m.p[1].hand = 'right';
  game.match = m; game.running = true; game.paused = false; game.resultShown = false; game.slow = 0; pendingSwing = null;
  swingDets.forEach((d) => d.reset());
  if (S.source === 'pose') [0, 1].forEach((i) => { const b = slots[i].body; movers[i].calibrate(b ? b.cx : (S.twoPlayer ? (i === 0 ? 0.75 : 0.25) : 0.5), b ? b.sw : 0.2); });
  hud.setSplitDivider && hud.setSplitDivider(S.twoPlayer && S.source === 'pose'); hud.setPipVisible && hud.setPipVisible(S.source === 'pose');
  m.startMatch();
  chars[0] = swapHand(0, S.hand);
  refreshScore(); hud.setHandedness && hud.setHandedness(S.hand);
  hud.toast && hud.toast('Servis: angkat tangan lalu ayunkan!', 2400, 'info');
  window.__tg.match = m;
}
function swapHand(i, hand) {
  const old = chars[i]; if (old.handKey === hand) return old;
  scene.remove(old.root);
  const c = createCharacter(i === 0 ? { shirt: 0x3aa0ff, shorts: 0x1f4f9a, cap: 0xffffff, hand, racketFrame: 0xe23a3a } : { shirt: 0xff8a3a, shorts: 0xa84a12, cap: 0xffffff, hand, racketFrame: 0x2a9d5c });
  c.handKey = hand; scene.add(c.root); return c;
}

function onPlayerSwing(side, sw) {
  const m = game.match; if (!m || game.paused) return;
  const p = m.p[side];
  const b = m.ball;
  // stroke from where the ball is relative to the player (forehand = dominant side)
  const dom = (side === 0 ? S.hand : 'right') === 'right' ? 1 : -1;
  const sideSign = side === 0 ? 1 : -1;             // opponent faces the other way
  const stroke = sw.stroke || ((b.x - p.x) * dom * sideSign >= 0 ? 'forehand' : 'backhand');
  // aim = a COARSE zone: held arrow / flick gives an explicit direction, otherwise the contact position decides (see aim.js)
  const explicit = sw.fromPose ? 0 : (sw.aim ?? 0);
  const full = { power: sw.power ?? 0.5, aim: explicit, stroke };
  if (m.canHit(side) || m.phase === 'serve') { doSwing(side, full); return; }
  // not in reach yet: animate + buffer (auto-swing window) so exact timing is not required
  playSwingAnim(side, full);
  pendingSwing = { side, sw: full, until: game.t + SWING_BUFFER, animated: true };
}
function doSwing(side, sw) {
  const m = game.match;
  const wasServe = m.phase === 'serve';
  const ok = m.swing(side, sw);
  if (ok) { playSwingAnim(side, wasServe ? { ...sw, stroke: 'serve' } : sw); pendingSwing = null; }
  else if (!m.p[side].swingAt || game.t - (m.p[side].swingAt || 0) > 0) playSwingAnim(side, sw);
}
function playSwingAnim(side, sw) {
  const c = chars[side]; const name = sw.stroke === 'serve' ? 'serve' : sw.stroke;
  c.play(name, { power: sw.power });
  if (c.seek && c.contactMs) try { c.seek(name, Math.max(0, c.contactMs - 60)); } catch {}
  sfx.swish && sfx.swish();
}

// ------------------------------------------------------------------ events -> feedback
function onEvent(e) {
  const m = game.match;
  if (e.type === 'hit') { sfx.hit(e.power); fx.stars && e.power > 0.8 && fx.stars(e.x, e.y, e.z, e.power); ballView.trail && ballView.trail.clear && 0; if (e.side === 0) hud.setSwingPower && hud.setSwingPower(e.power); }
  else if (e.type === 'bounce') { sfx.bounce(); fx.dust && fx.dust(e.x, e.z, 0.6); }
  else if (e.type === 'net') { sfx.net(); court.net.ripple(0.8); hud.bigMessage && hud.bigMessage('JARING!', 700); }
  else if (e.type === 'fault') { sfx.fault(); hud.bigMessage && hud.bigMessage(e.double ? 'DOUBLE FAULT' : 'FAULT', 1000); }
  else if (e.type === 'out') { sfx.fault(); hud.bigMessage && hud.bigMessage('OUT', 900); }
  else if (e.type === 'whiff') { /* swing in the air: animation already played */ }
  else if (e.type === 'point') {
    const win = e.winner === 0 || S.twoPlayer;
    sfx.point(e.winner === 0); if (e.winner === 0 || S.twoPlayer) sfx.cheer();
    hud.bigMessage && hud.bigMessage(S.twoPlayer ? (e.winner === 0 ? 'POIN BIRU!' : 'POIN ORANYE!') : e.winner === 0 ? 'POIN!' : 'Lawan dapat poin', 1100);
    chars[e.winner].play('win'); chars[1 - e.winner].play('lose');
    if (e.hits >= 6 || e.why === 'ace') game.slow = 0.9;
    if (e.why === 'ace' && fx.popup) fx.popup('ACE!', m.ball.x, 1.5, m.ball.z, '#ffd23a');
    refreshScore();
    if (e.over) setTimeout(showResult, 1600);
  }
  else if (e.type === 'serve-ready') { chars[0].play('idle'); chars[1].play('idle'); refreshScore(); }
}
function refreshScore() {
  const m = game.match; if (!m) return; const d = display(m.score, S.twoPlayer ? ['BIRU', 'ORANYE'] : ['KAMU', 'LAWAN']);
  hud.setScore({ players: S.twoPlayer ? ['BIRU', 'ORANYE'] : ['KAMU', 'LAWAN'], games: m.score.games.slice(), points: d.pts, server: m.score.server, setTarget: m.score.gamesToWin, status: d.status });
}
function showResult() {
  const m = game.match; if (!m || game.resultShown || !m.score.over) return; game.resultShown = true; game.running = false;
  const win = m.score.winner === 0; const r = m.stats.rallies;
  hud.setResult({ win, score: `${m.score.games[0]} - ${m.score.games[1]}`, stats: { pukulan: m.stats.hits[0], ace: m.stats.aces[0], rataRally: r.length ? +(r.reduce((a, b) => a + b, 0) / r.length).toFixed(1) : 0 } });
  hud.showScreen('scr-result'); win ? sfx.win() : sfx.lose();
  game.resultShown = true;
}
function pause() { if (!game.running) return; game.paused = true; hud.showScreen('scr-pause'); }

// ------------------------------------------------------------------ simulation tick
const FIX = 1 / 120;
function control(dt) {
  const m = game.match; const t = game.t;
  const cam = S.source === 'pose';
  if (cam && fresh(0)) {
    const r = movers[0].update(slots[0].body.cx, slots[0].body.sw, dt);
    let tx = r.x;
    // bantuan gerak: bola sedang datang → karakter ditarik pelan ke titik jatuhnya (1 pemain saja)
    if (!S.twoPlayer && m.phase === 'rally' && m.lastHitter === 1 && m.ball.z < 6) {
      if (t - (control.pbT ?? -9) > 0.08) { control.pbT = t; const pb = predictBounce(m.ball, 2.5); control.pb = pb && pb.side === 0 ? pb : null; }
      if (control.pb) tx = assistX(r.x, control.pb.x);
    } else control.pb = null;
    m.setTarget(0, tx, r.z);
  }
  else {
    let dx = 0, dz = 0;
    if (S.twoPlayer) { dx = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0); dz = (keys.has('KeyS') ? 1 : 0) - (keys.has('KeyW') ? 1 : 0); }
    else { dx = (keys.has('ArrowRight') || keys.has('KeyD') ? 1 : 0) - (keys.has('ArrowLeft') || keys.has('KeyA') ? 1 : 0); dz = (keys.has('ArrowDown') || keys.has('KeyS') ? 1 : 0) - (keys.has('ArrowUp') || keys.has('KeyW') ? 1 : 0); }
    const p = m.p[0];
    if (ptr && kb.mouseX !== undefined && !dx && !S.twoPlayer) m.setTarget(0, kb.mouseX, p.tz); else m.setTarget(0, p.tx + dx * 8 * dt, p.tz + dz * 5 * dt);
  }
  if (S.twoPlayer) {
    const p = m.p[1];
    if (cam && fresh(1)) { const r = movers[1].update(slots[1].body.cx, slots[1].body.sw, dt); m.setTarget(1, r.x, -r.z); }
    else {
      const dx = (keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0), dz = (keys.has('ArrowDown') ? 1 : 0) - (keys.has('ArrowUp') ? 1 : 0);
      m.setTarget(1, p.tx + dx * 8 * dt, p.tz + dz * 5 * dt);
    }
  }
  // buffered swing fires as soon as the ball enters reach
  if (pendingSwing) {
    if (t > pendingSwing.until) pendingSwing = null;
    else if (m.canHit(pendingSwing.side)) { const ps = pendingSwing; pendingSwing = null; const ok = m.swing(ps.side, ps.sw); if (ok) { chars[ps.side].play(ps.sw.stroke, { power: ps.sw.power }); } }
  }
}
function step(dt) {
  const m = game.match; if (!m || !game.running || game.paused) return;
  game.t += dt;
  control(dt);
  const evs = m.tick(dt);
  for (const e of evs) onEvent(e);
  if (m.phase === 'point' && m.pointTimer > 1.7 && !m.score.over) { m.nextPoint(); refreshScore(); }
  // AI/opponent swing animation
  for (const e of evs) if (e.type === 'swing' && e.side === 1 && !S.twoPlayer) { const c = chars[1]; c.play(m.phase === 'rally' && m.stats.pointHits <= 1 && e.stroke === 'serve' ? 'serve' : e.stroke, { power: e.power }); if (m.stats.pointHits === 0) c.play('serve'); }
}
window.__tg = {
  hud, chars, slots, sync: (n = 1, dt = 1 / 60) => { for (let i = 0; i < n; i++) syncVisuals(dt); renderer.render(scene, camera); },
  closeCam: (on) => { if (on) { camera.position.set(0, 2.6, 13.8); camera.lookAt(0, 1.2, 10); camera.fov = 40; } else { court.setupCamera(camera); } camera.updateProjectionMatrix(); },
  match: null, S, game, step: (n = 1, dt = 1 / 60) => { for (let i = 0; i < n; i++) step(dt); },
  startNoCam: () => { S.source = 'keyboard'; startMatch(); }, startMatch, pose, onPlayerSwing,
  setLevel: (l) => { S.level = l; }, swing: (side = 0, o = {}) => onPlayerSwing(side, { power: 0.5, aim: 0, ...o }), keys,
};

// ------------------------------------------------------------------ visuals update
function syncVisuals(dt) {
  const m = game.match;
  for (let i = 0; i < 2; i++) {
    const c = chars[i]; if (!c) continue;
    if (m) {
      const p = m.p[i]; c.root.position.set(p.x, 0, p.z);
      const b = m.ball; const base = i === 0 ? 0 : Math.PI;
      let want = base;
      if (m.phase === 'rally' || m.phase === 'serve') { const ang = Math.atan2(-(b.x - p.x), -(b.z - p.z)); let d = ang - base; d = Math.atan2(Math.sin(d), Math.cos(d)); want = base + clamp(d, -0.9, 0.9); }
      let cur = c.root.rotation.y, dd = Math.atan2(Math.sin(want - cur), Math.cos(want - cur)); c.root.rotation.y = cur + dd * Math.min(1, dt * 10);
      c.setRunDir && c.setRunDir(clamp((p.tx - p.x) / 1.2, -1, 1));
    }
    if (S.source === 'pose' && game.running && !game.paused && fresh(i, 0.8) && (slots[i].armLm || slots[i].lm)) {
      const lm = slots[i].armLm || slots[i].lm; const arms = armsFromLandmarks(lm, 16 / 9);
      c.setLiveArm && c.setLiveArm(arms);
    } else c.setLiveArm && c.setLiveArm(null);
    c.update(dt);
  }
  if (m) {
    ballView.setPosition(m.ball.x, m.ball.y, m.ball.z);
    if (m.phase === 'rally') { if (!game.trailOn) { ballView.trail && ballView.trail.clear && ballView.trail.clear(); game.trailOn = true; } ballView.trail && ballView.trail.push && ballView.trail.push(m.ball.x, m.ball.y, m.ball.z); } else { if (game.trailOn) ballView.trail && ballView.trail.clear && ballView.trail.clear(); game.trailOn = false; }
    ballView.group.visible = true;
    if (rangeRing) { rangeRing.setPos(m.p[0].x, m.p[0].z); rangeRing.setVisible(game.running && S.source !== 'none'); if (m.canHit(0) && rangeRing.pulse && Math.random() < 0.08) rangeRing.pulse(); }
  } else ballView.group.visible = false;
  if (m && aimRing) {
    const humanSide = 0, show = game.running && !game.paused && (m.phase === 'serve' && m.score.server === 0 || m.phase === 'rally' && m.lastHitter === 1 && m.ball.z > -1);
    if (show) {
      const held = (keys.has('ArrowRight') || keys.has('KeyD') ? 1 : 0) - (keys.has('ArrowLeft') || keys.has('KeyA') ? 1 : 0);
      const a = m.previewAim(humanSide, S.source !== 'pose' && held ? zoneFromInput(held * 0.8) : undefined, 0.5);
      aimRing.setPos(a.x, a.z); aimRing.setVisible(true); aimBig.position.set(a.x, 0.02, a.z); aimBig.visible = true;
    } else { aimRing.setVisible(false); aimBig.visible = false; }
  }
  ballView.update && ballView.update(dt);
  fx.update && fx.update(dt); court.update && court.update(dt); court.net.update && court.net.update(dt);
}

/** Layar judul dan pengaturan: kamera rendah di dekat pemain, bergerak pelan. Kembali ke kamera siaran saat bermain. */
let titleOn = false;
function titleCamera(t) {
  const on = !game.match && ['scr-title', 'scr-menu'].includes(document.body.dataset.activeScreen) && !Q.has('manual');
  if (!on) { if (titleOn) { titleOn = false; resize(); } return; }
  titleOn = true; const por = camera.aspect < 0.95, a = Math.sin(t * 0.22) * 0.16;
  chars[0].root.position.set(0.4, 0, 9.4); chars[1].root.position.set(-1.2, 0, -10.4); chars[0].root.rotation.y = -0.5; chars[1].root.rotation.y = Math.PI;
  const d = por ? 7.4 : 5.4, px = 0.4 + Math.sin(a + 0.32) * d, pz = 9.4 + Math.cos(a + 0.32) * d;
  camera.fov = por ? 58 : 46; camera.position.set(px, 2.1, pz); camera.lookAt(por ? 0.1 : -1.15, por ? -0.55 : 1.15, por ? 6 : 5.5); camera.updateProjectionMatrix();
}
let last = performance.now(), acc = 0, fpsN = 0, fpsT = 0;
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.1, (now - last) / 1000); last = now;
  const t = now / 1000;
  pollPose(t);
  if (!Q.has('manual')) {
    const scale = game.slow > 0 ? 0.35 : 1; if (game.slow > 0) game.slow -= dt;
    acc += dt * scale;
    while (acc >= FIX) { step(FIX); acc -= FIX; }
  }
  syncVisuals(dt);
  titleCamera(now / 1000);
  renderer.render(scene, camera);
  if (S.source === 'pose' || pose.stream) drawPip();
  fpsN++; fpsT += dt; if (fpsT > 1) { window.__fps = fpsN / fpsT; fpsN = 0; fpsT = 0; }
}

// ------------------------------------------------------------------ screens / flow
let calibStage = 'stand', holdT = 0;
function runCalibration(t) {
  const b = pose.body, fresh = b && (performance.now() / 1000 - pose.lastSeen) < 0.7;
  let stage = 'stand', hint = 'Berdiri di tengah', prog = 0;
  if (fresh) {
    const bodyOK = b.sw > 0.09 && b.sw < 0.34 && b.sy > 0.1 && b.sy < 0.62;
    if (!bodyOK) { stage = 'back'; hint = b.sw >= 0.34 ? 'Mundur sedikit sampai badan atas terlihat' : 'Mendekat sedikit'; }
    else {
      stage = 'raise'; hint = 'Angkat tangan untuk mulai!';
      if (b.wy < b.sy - 0.08) { stage = 'hold'; hint = 'Tahan...'; holdT += 1 / 60; prog = clamp(holdT / 0.9, 0, 1); if (holdT >= 0.9) { movers[0].calibrate(b.cx, b.sw); calibrated = true; stage = 'done'; hint = 'Siap!'; } }
      else holdT = 0;
    }
  } else holdT = 0;
  hud.setCalibration({ stage, hint, progress: prog });
  return stage === 'done';
}
let calibTimer = null;
function enterCalibration() {
  hud.showScreen('scr-calib'); hud.setPipVisible && hud.setPipVisible(true); holdT = 0; calibrated = false;
  clearInterval(calibTimer);
  calibTimer = setInterval(() => { if (runCalibration()) { clearInterval(calibTimer); setTimeout(() => hud.showScreen('scr-menu'), 500); } }, 16);
}
const pick = (v, ...alts) => (typeof v === 'string' ? v : v && (v.id ?? v.value ?? v.level ?? v.hand ?? v.mode)) ?? alts[0];
hud.on('start-camera', async () => {
  unlock(); sfx.click();
  if (camSession.live) { try { await loadModel(); onStream(); enterCalibration(); hud.showScreen('scr-calib'); } catch (e) { hud.toast && hud.toast('Model gerakan gagal dimuat. Cek internet.', 2600, 'warn'); } return; }
  const r = await askCamera({ session: camSession, afterOpen: async () => { await loadModel(); onStream(); } });
  if (r === 'ok') { hud.showScreen('scr-calib'); hud.setCalibration({ stage: 'stand', hint: 'Berdiri di tengah', progress: 0 }); enterCalibration(); }
  else { S.source = 'keyboard'; hud.showScreen('scr-menu'); hud.toast && hud.toast('Main tanpa kamera: geser jari / panah, ketuk untuk memukul.', 2800, 'info'); }
});
hud.on('start-nocamera', () => { unlock(); sfx.click(); S.source = 'keyboard'; hud.showScreen('scr-menu'); });
hud.on('calib-done', () => { clearInterval(calibTimer); if (pose.body) { mover.calibrate(pose.body.cx, pose.body.sw); calibrated = true; } hud.showScreen('scr-menu'); });
hud.on('difficulty', (v) => { const k = String(pick(v)).toLowerCase(); S.level = { easy: 'mudah', medium: 'sedang', hard: 'susah' }[k] || (['mudah', 'sedang', 'susah'].includes(k) ? k : 'mudah'); persist(); });
hud.on('hand', (v) => { S.hand = /kiri|left/i.test(String(pick(v))) ? 'left' : 'right'; persist(); hud.setHandedness && hud.setHandedness(S.hand); });
hud.on('mode', (v) => { S.twoPlayer = /2/.test(String(pick(v))); persist(); });
hud.on('play', () => { sfx.click(); startMatch(); });
hud.on('start', () => { sfx.click(); startMatch(); });
hud.on('restart', () => { sfx.click(); startMatch(); });
hud.on('resume', () => { game.paused = false; hud.showScreen(null); });
hud.on('pause', pause);
hud.on('menu', () => { hud.setSplitDivider && hud.setSplitDivider(false); game.running = false; game.match = null; pendingSwing = null; hud.showScreen('scr-menu'); });
hud.on('mute', () => { S.muted = !S.muted; setMuted(S.muted); });
hud.on('sound', (on) => { S.muted = !on; setMuted(S.muted); });

hud.showScreen('scr-title');
requestAnimationFrame(frame);
if (Q.has('autostart')) { S.level = Q.get('level') || 'mudah'; S.twoPlayer = Q.get('mode') === '2p'; startMatch(); }
