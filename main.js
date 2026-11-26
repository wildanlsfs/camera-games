import { CAM_VIDEO, lowLightTune, LightMeter, DARK_HINT_ID, DIM_HINT_ID } from './cam-light.js';
import { POSES, buildFigure, matchPose, measure, calibCheck, smoothLandmarks, DEFAULT, SEGS } from './pose-lib.js';
import { sfx, isMuted, setMuted } from './audio.js';

const $ = (id) => document.getElementById(id);
const DEBUG = new URLSearchParams(location.search).has('debug');
const POSES_PER_ROUND = 10, HOLD_SEC = 0.6, MAX_LIVES = 3;
const COL = { ok: '#2fbf71', near: '#ffb703', bad: '#ef476f', hidden: 'rgba(120,120,140,.6)' };

const ui = {
  stage: $('stage'), video: $('video'), cam: $('cam'), camStatus: $('cam-status'), hud: $('hud'),
  score: $('score'), level: $('level'), count: $('count'), combo: $('combo'), comboPill: $('combo-pill'), lives: $('lives'),
  name: $('name'), timefill: $('timefill'), holdfill: $('holdfill'), toast: $('toast'), hint: $('hint'),
  menu: $('menu'), calib: $('calib'), summary: $('summary'), best: $('best'), menuMsg: $('menu-msg'),
  calibHint: $('calib-hint'), calibLight: $('calib-light'), btnSkip: $('btn-skip'), btnMute: $('btn-mute'),
};
const ctx = ui.stage.getContext('2d');

// ------------------------------------------------------------------ state
const state = {
  mode: 'menu',          // menu | calib | ready | play | flash | summary
  variant: 'klasik',     // klasik | senam
  source: 'demo',        // pose | demo
  level: 1, score: 0, combo: 0, bestCombo: 0, lives: MAX_LIVES, locked: 0, index: 0,
  pose: null, queue: [], timeLeft: 0, timeMax: 0, hold: 0, match: null, lastResult: '', over: false, best: 0,
};
try { state.best = +localStorage.getItem('ikutpose:best') || 0; } catch (_) {}
ui.best.textContent = state.best;

let rawLm = null, injected = null, calibHold = 0, flashUntil = 0, readyUntil = 0, toastT = 0;

// ------------------------------------------------------------------ camera (pola body-runner)
let landmarker = null, lastVideoTime = -1, lastTs = 0, meter = null;
const poseSrc = document.createElement('canvas'); poseSrc.width = 320; poseSrc.height = 240;
const poseSrcCtx = poseSrc.getContext('2d');
function poseFrame() {
  const v = ui.video, w = 320, h = Math.round(320 * (v.videoHeight || 480) / (v.videoWidth || 640));
  if (poseSrc.width !== w || poseSrc.height !== h) { poseSrc.width = w; poseSrc.height = h; }
  const g = meter ? meter.gain : 1;
  if ('filter' in poseSrcCtx) poseSrcCtx.filter = g > 1.06 ? `brightness(${g.toFixed(2)}) contrast(1.08)` : 'none';
  poseSrcCtx.drawImage(v, 0, 0, w, h);
  return poseSrc;
}
const lightHint = () => (!meter ? '' : meter.level === 'dark' ? DARK_HINT_ID : meter.level === 'dim' ? DIM_HINT_ID : '');

async function startCamera() {
  ui.camStatus.textContent = 'memuat...';
  const V = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
  const vision = await import(V);
  const files = await vision.FilesetResolver.forVisionTasks(V + '/wasm');
  landmarker = await vision.PoseLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task', delegate: 'GPU' },
    runningMode: 'VIDEO', numPoses: 1,
  });
  ui.camStatus.textContent = 'izinkan kamera ya...';
  const stream = await navigator.mediaDevices.getUserMedia({ video: CAM_VIDEO, audio: false });
  ui.video.srcObject = stream; await ui.video.play();
  lowLightTune(stream.getVideoTracks()[0]).catch(() => {});
  meter = new LightMeter(ui.video);
  ui.cam.hidden = false; ui.camStatus.textContent = 'kamera aktif';
}

function readPose(now) {
  if (meter) meter.sample(now);
  if (injected) { rawLm = injected; return; }
  if (!landmarker || ui.video.readyState < 2 || ui.video.currentTime === lastVideoTime) return;
  lastVideoTime = ui.video.currentTime;
  lastTs = Math.max(now, lastTs + 1); // timestamp harus naik ketat
  let res;
  try { res = landmarker.detectForVideo(poseFrame(), lastTs); } catch (_) { return; }
  const lm = res && res.landmarks && res.landmarks[0];
  rawLm = lm ? smoothLandmarks(rawLm, lm, 0.6) : null;
}

// ------------------------------------------------------------------ alur game
function buildQueue(level) {
  const maxLv = Math.min(3, level);
  const pool = POSES.filter((p) => p.level <= maxLv);
  const q = []; let last = null;
  for (let i = 0; i < POSES_PER_ROUND; i++) {
    // pose di level ronde lebih sering muncul
    const cur = pool.filter((p) => p.id !== last && (p.level === maxLv || Math.random() < 0.45));
    const p = (cur.length ? cur : pool)[Math.floor(Math.random() * (cur.length ? cur.length : pool.length))];
    q.push(p); last = p.id;
  }
  return q;
}
const timeFor = (level) => (state.variant === 'senam' ? Infinity : Math.max(2.5, 5.2 - 0.4 * (level - 1)));
const threshold = () => (state.variant === 'senam' ? 62 : 72);
const tolScale = () => (state.variant === 'senam' ? 1.35 : 1);

function showScreen(name) {
  for (const k of ['menu', 'calib', 'summary']) ui[k].hidden = k !== name;
  ui.hud.hidden = !(name === 'hud');
}
function toast(t) { ui.toast.textContent = t; ui.toast.classList.remove('show'); void ui.toast.offsetWidth; ui.toast.classList.add('show'); }

function newGame(level = 1, keep = false) {
  state.level = level; state.over = false; state.index = 0; state.locked = 0; state.hold = 0;
  if (!keep) { state.score = 0; state.lives = MAX_LIVES; state.combo = 0; state.bestCombo = 0; }
  state.queue = buildQueue(level);
  state.mode = 'ready'; readyUntil = performance.now() + 1500;
  showScreen('hud'); updateHud();
  ui.btnSkip.hidden = !(state.source === 'demo' || state.variant === 'senam' || DEBUG);
  toast('Siap?'); sfx.go();
  nextPose(true);
}
function nextPose(first = false) {
  if (!first) state.index++;
  if (state.index >= POSES_PER_ROUND) return endRound();
  state.pose = state.queue[state.index];
  state.timeMax = state.timeLeft = timeFor(state.level);
  state.hold = 0; state.match = null;
  if (!first) { state.mode = 'play'; }
  updateHud();
}
function lockPose(skipped) {
  state.locked++; state.combo++; state.bestCombo = Math.max(state.bestCombo, state.combo);
  const mult = Math.min(5, state.combo);
  const frac = state.timeMax === Infinity ? 0.5 : Math.max(0, state.timeLeft / state.timeMax);
  state.score += Math.round((100 + frac * 50) * mult);
  state.lastResult = 'lock'; sfx.lock(mult);
  toast(skipped ? 'Dilewati' : mult >= 3 ? `Hebat! x${mult}` : 'Terkunci!');
  state.mode = 'flash'; flashUntil = performance.now() + 800; updateHud();
}
function failPose() {
  state.combo = 0; state.lastResult = 'miss';
  if (state.variant === 'klasik') state.lives--;
  sfx.miss(); toast('Hampir! Ayo lagi');
  state.mode = 'flash'; flashUntil = performance.now() + 900;
  if (state.lives <= 0) state.over = true;
  updateHud();
}
function endRound() {
  state.mode = 'summary';
  const gameOver = state.over;
  if (state.score > state.best) { state.best = state.score; try { localStorage.setItem('ikutpose:best', String(state.best)); } catch (_) {} }
  sfx.end();
  $('sum-title').textContent = gameOver ? 'Permainan selesai' : 'Ronde selesai!';
  $('sum-score').textContent = state.score; $('sum-locked').textContent = `${state.locked}/${Math.min(state.index + (gameOver ? 1 : 0), POSES_PER_ROUND) || POSES_PER_ROUND}`;
  $('sum-combo').textContent = 'x' + Math.max(1, Math.min(5, state.bestCombo)); $('sum-best').textContent = state.best;
  $('sum-note').textContent = gameOver ? 'Tidak apa-apa, ayo coba lagi!' : state.variant === 'senam' ? 'Bagus sekali, badanmu hebat!' : `Siap naik ke level ${state.level + 1}?`;
  $('sum-next').hidden = gameOver;
  ui.best.textContent = state.best; showScreen('summary');
}

function updateHud() {
  ui.score.textContent = state.score; ui.level.textContent = state.level;
  ui.count.textContent = `${Math.min(state.index + 1, POSES_PER_ROUND)}/${POSES_PER_ROUND}`;
  const mult = Math.min(5, Math.max(1, state.combo));
  ui.combo.textContent = 'x' + mult; ui.comboPill.classList.toggle('hot', mult >= 3);
  ui.lives.textContent = state.variant === 'senam' ? '🤸' : '❤️'.repeat(Math.max(0, state.lives)) + '🤍'.repeat(Math.max(0, MAX_LIVES - state.lives));
  ui.name.textContent = state.pose ? state.pose.name : '';
}

// ------------------------------------------------------------------ gambar
function resize() {
  const d = Math.min(window.devicePixelRatio || 1, 2);
  ui.stage.width = Math.round(innerWidth * d); ui.stage.height = Math.round(innerHeight * d);
}
addEventListener('resize', resize); resize();

function strokeSeg(P, a, b, w, color) {
  ctx.strokeStyle = color; ctx.lineWidth = w;
  ctx.beginPath(); ctx.moveTo(P[a][0], P[a][1]); ctx.lineTo(P[b][0], P[b][1]); ctx.stroke();
}
const SEG_PTS = { lua: ['ls', 'le'], lla: ['le', 'lw'], rua: ['rs', 're'], rla: ['re', 'rw'], lth: ['lh', 'lk'], lsh: ['lk', 'la'], rth: ['rh', 'rk'], rsh: ['rk', 'ra'] };

function scaled(P, H) { const o = {}; for (const k in P) o[k] = [P[k][0] * H, P[k][1] * H]; return o; }
function drawTarget(pose, H, W) {
  const P = scaled(buildFigure(pose.ang, { cx: W / H / 2, cy: 0.63, scale: 0.66 }), H);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const col = 'rgba(91,91,214,.30)', edge = 'rgba(91,91,214,.75)';
  for (const [c, wd] of [[edge, 0.082], [col, 0.066]]) {
    ctx.fillStyle = c;
    for (const s in SEG_PTS) if (s in pose.ang || true) strokeSeg(P, SEG_PTS[s][0], SEG_PTS[s][1], wd * H * 0.66, c);
    strokeSeg(P, 'hip', 'sMid', wd * H * 2.0, c); // badan
    ctx.beginPath(); ctx.arc(P.head[0], P.head[1], 0.075 * H * 0.66, 0, Math.PI * 2); ctx.fill(); // kepala polos: tanpa wajah
  }
  // segmen yang dinilai diberi penanda tebal supaya jelas bagian mana yang penting
  for (const s in SEG_PTS) if (pose.ang[s] !== undefined) strokeSeg(P, SEG_PTS[s][0], SEG_PTS[s][1], 0.07 * H * 0.66, 'rgba(91,91,214,.55)');
  return P;
}
function drawPlayer(m, H, W) {
  if (!m) return;
  const act = {}; for (const s of SEGS) act[s] = m.actual[s] ?? DEFAULT[s];
  const P = scaled(buildFigure(act, { cx: W / H / 2, cy: 0.63, scale: 0.66 }), H);
  ctx.lineCap = 'round'; const w = Math.max(5, H * 0.017);
  for (const s in SEG_PTS) {
    const r = m.segs[s]; if (m.actual[s] === null) continue;
    const st = r ? r.state : 'hidden';
    strokeSeg(P, SEG_PTS[s][0], SEG_PTS[s][1], w, r ? COL[st] : 'rgba(255,255,255,.85)');
  }
  const tr = m.segs.torso; if (m.actual.torso !== null) strokeSeg(P, 'hip', 'sMid', w * 1.2, tr ? COL[tr.state] : 'rgba(255,255,255,.85)');
  ctx.fillStyle = '#fff'; for (const k of ['ls', 'rs', 'le', 're', 'lw', 'rw', 'lh', 'rh', 'lk', 'rk', 'la', 'ra']) { ctx.beginPath(); ctx.arc(P[k][0], P[k][1], w * 0.55, 0, Math.PI * 2); ctx.fill(); }
}
function draw() {
  const W = ui.stage.width, H = ui.stage.height;
  const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#bdeeff'); g.addColorStop(1, '#fff4d6');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#ffe08a'; ctx.fillRect(0, H * 0.94, W, H * 0.06);
  if (!state.pose || state.mode === 'menu' || state.mode === 'summary' || state.mode === 'calib') return;
  drawTarget(state.pose, H, W);
  if (state.match && !state.match.unseen) drawPlayer(state.match, H, W);
  else if (state.match && state.match.unseen) drawPlayer(state.match, H, W);
}

// ------------------------------------------------------------------ loop
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (state.source === 'pose' || injected) readPose(now);
  if (state.mode === 'calib') updateCalib(dt);
  else if (state.mode === 'ready' && now > readyUntil) state.mode = 'play';
  else if (state.mode === 'flash' && now > flashUntil) { if (state.over) endRound(); else nextPose(); }
  if (state.mode === 'play') updatePlay(dt);
  draw();
  requestAnimationFrame(frame);
}
function updatePlay(dt) {
  const lm = rawLm;
  if (lm) state.match = matchPose(state.pose, lm, { tolScale: tolScale(), aspect: ui.video.videoWidth ? ui.video.videoWidth / ui.video.videoHeight : 16 / 9 });
  else state.match = null;
  const sc = state.match ? state.match.score : 0;
  if (state.match && sc >= threshold()) state.hold += dt; else state.hold = Math.max(0, state.hold - dt * 2);
  ui.holdfill.style.width = Math.min(100, (state.hold / HOLD_SEC) * 100) + '%';
  if (state.timeMax !== Infinity) {
    state.timeLeft -= dt;
    const f = Math.max(0, state.timeLeft / state.timeMax);
    ui.timefill.style.width = f * 100 + '%'; ui.timefill.style.background = f > 0.5 ? COL.ok : f > 0.25 ? COL.near : COL.bad;
  } else { ui.timefill.style.width = '100%'; ui.timefill.style.background = COL.ok; }
  let hint = '';
  if (state.source === 'pose' && !lm) hint = 'Aku belum melihat badanmu. Mundur sedikit ya.';
  else if (state.match && state.match.unseen) hint = 'Pastikan badanmu terlihat penuh.';
  else if (state.match) {
    const worst = Object.entries(state.match.segs).filter(([, r]) => r.state === 'bad').length;
    hint = state.hold > 0.05 ? 'Tahan...' : worst ? 'Garis merah: ubah bagian itu' : 'Hampir pas!';
  }
  if (!hint) hint = lightHint();
  ui.hint.textContent = hint;
  if (state.hold >= HOLD_SEC) return lockPose(false);
  if (state.timeMax !== Infinity && state.timeLeft <= 0) failPose();
}
function updateCalib(dt) {
  ui.calibLight.textContent = lightHint();
  const c = calibCheck(rawLm);
  ui.calibHint.textContent = state.source === 'pose' ? c.hint : 'Tanpa kamera';
  calibHold = c.ok ? calibHold + dt : 0;
  if (calibHold > 1.2) { calibHold = 0; newGame(1); }
}

// ------------------------------------------------------------------ mulai
async function begin(variant, wantCam) {
  state.variant = variant; state.source = 'demo'; rawLm = null;
  if (wantCam) {
    ui.menuMsg.textContent = 'Menyiapkan kamera...';
    try { await startCamera(); state.source = 'pose'; ui.menuMsg.textContent = ''; }
    catch (e) { ui.menuMsg.textContent = 'Kamera tidak bisa dipakai, jadi pakai mode tanpa kamera (tombol Lewati).'; state.source = 'demo'; }
  }
  if (state.source === 'pose') { state.mode = 'calib'; calibHold = 0; state.pose = null; showScreen('calib'); }
  else newGame(1);
}
$('go-klasik').onclick = () => begin('klasik', true);
$('go-senam').onclick = () => begin('senam', true);
$('go-demo').onclick = () => begin('klasik', false);
$('calib-skip').onclick = () => { newGame(1); };
$('sum-next').onclick = () => newGame(state.level + 1, true);
$('sum-again').onclick = () => newGame(1);
$('sum-menu').onclick = () => { state.mode = 'menu'; state.pose = null; showScreen('menu'); };
ui.btnSkip.onclick = () => { if (state.mode === 'play') lockPose(true); };
function paintMute() { ui.btnMute.textContent = isMuted() ? '🔇' : '🔊'; }
ui.btnMute.onclick = () => { setMuted(!isMuted()); paintMute(); };
paintMute();
addEventListener('keydown', (e) => {
  if ((e.key === ' ' || e.key === 'ArrowRight' || e.key === 'Enter') && state.mode === 'play' && (state.source === 'demo' || state.variant === 'senam' || DEBUG)) { e.preventDefault(); lockPose(true); }
  if (e.key.toLowerCase() === 'm') ui.btnMute.click();
});

if (DEBUG) {
  window.__game = {
    state, POSES, matchPose, measure,
    injectPose(lm) { injected = lm; if (!lm) rawLm = null; },
    start(variant = 'klasik') { state.variant = variant; state.source = 'demo'; newGame(1); },
    skip() { if (state.mode === 'play') lockPose(true); },
    get pose() { return state.pose; },
  };
}
requestAnimationFrame(frame);
