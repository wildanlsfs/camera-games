import { CAM_VIDEO, lowLightTune, LightMeter, DARK_HINT_ID, DIM_HINT_ID } from './cam-light.js';
import { POSES, matchPose, measure, calibCheck, smoothLandmarks, DEFAULT, SEG_LM } from './pose-lib.js';
import { sfx, isMuted, setMuted } from './audio.js';
import { drawFigure, figureAt, keyParts, drawGallery, GALLERY_PER_PAGE } from './figure.js';

const $ = (id) => document.getElementById(id);
const QS = new URLSearchParams(location.search);
const DEBUG = QS.has('debug');
const POSES_PER_ROUND = 10, HOLD_SEC = 0.7, MAX_LIVES = 3, READY_SEC = 2.7;
const COL = { ok: '#2fd27a', near: '#ffb703', bad: '#ff5470' };
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;

const ui = {
  stage: $('stage'), video: $('video'), hud: $('hud'),
  score: $('score'), level: $('level'), count: $('count'), combo: $('combo'), comboPill: $('combo-pill'), lives: $('lives'),
  name: $('name'), timebar: $('timebar'), timefill: $('timefill'), toast: $('toast'), hint: $('hint'),
  menu: $('menu'), calib: $('calib'), summary: $('summary'), best: $('best'), menuMsg: $('menu-msg'),
  calibHint: $('calib-hint'), calibLight: $('calib-light'), btnSkip: $('btn-skip'), btnMute: $('btn-mute'),
};
const ctx = ui.stage.getContext('2d');
const fig = document.createElement('canvas'), figCtx = fig.getContext('2d');

// ------------------------------------------------------------------ state
const state = {
  mode: 'menu',          // menu | calib | ready | play | flash | summary | gallery
  variant: 'klasik',     // klasik | senam
  source: 'demo',        // pose | demo
  camOn: false,
  level: 1, score: 0, combo: 0, bestCombo: 0, lives: MAX_LIVES, locked: 0, index: 0,
  pose: null, queue: [], timeLeft: 0, timeMax: 0, hold: 0, match: null, lastResult: '', over: false, best: 0,
};
try { state.best = +localStorage.getItem('ikutpose:best') || 0; } catch (_) {}
ui.best.textContent = state.best;

let rawLm = null, injected = null, calibHold = 0, flashUntil = 0, readyAt = 0, readyStep = -1, galleryPage = 0;

// ------------------------------------------------------------------ efek (juice)
const fx = {
  t: 0, tIn: 1, bounce: 9, flash: 0, flashCol: '255,255,255', trauma: 0, freeze: 0, fail: 0,
  parts: [], floats: [], rings: [], outs: [], menuPose: 0, menuT: 0, menuAng: [{ ...DEFAULT }, { ...DEFAULT }],
};
const ease = { backOut: (x) => { const c = 1.70158; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); }, out: (x) => 1 - Math.pow(1 - x, 3) };
const PALETTE = ['#ffcf33', '#22c6ff', '#ff5d8f', '#2fd27a', '#ffffff', '#ff8f1f'];
function burst(x, y, n, speed, kinds = ['star', 'dot']) {
  if (REDUCED) n = Math.ceil(n / 4);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, s = speed * (0.35 + Math.random() * 0.8);
    fx.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - speed * 0.25, life: 0, max: 0.7 + Math.random() * 0.6,
      size: (0.008 + Math.random() * 0.014) * ui.stage.height, c: PALETTE[(Math.random() * PALETTE.length) | 0], k: kinds[(Math.random() * kinds.length) | 0], rot: Math.random() * 6, vr: (Math.random() - 0.5) * 10, g: 1.4 });
  }
}
function confetti(n) {
  const W = ui.stage.width, H = ui.stage.height;
  if (REDUCED) n = Math.ceil(n / 4);
  for (let i = 0; i < n; i++) fx.parts.push({ x: Math.random() * W, y: -20 - Math.random() * H * 0.3, vx: (Math.random() - 0.5) * 120, vy: 100 + Math.random() * 260, life: 0, max: 3 + Math.random() * 1.5,
    size: (0.01 + Math.random() * 0.012) * H, c: PALETTE[(Math.random() * PALETTE.length) | 0], k: 'rect', rot: Math.random() * 6, vr: (Math.random() - 0.5) * 8, g: 0.05 });
}
function floatText(text, x, y, color, size = 0.075) { fx.floats.push({ text, x, y, life: 0, max: 1.1, color, size }); }
function shake(a) { if (!REDUCED) fx.trauma = Math.min(1, fx.trauma + a); }
function updateFx(dt) {
  fx.t += dt; fx.tIn = Math.min(1, fx.tIn + dt / 0.45); fx.bounce += dt; fx.flash = Math.max(0, fx.flash - dt * 3.2);
  fx.trauma = Math.max(0, fx.trauma - dt * 1.6); fx.fail = Math.max(0, fx.fail - dt);
  for (const p of fx.parts) { p.life += dt; p.vy += p.g * ui.stage.height * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt; }
  fx.parts = fx.parts.filter((p) => p.life < p.max);
  for (const f of fx.floats) f.life += dt; fx.floats = fx.floats.filter((f) => f.life < f.max);
  for (const r of fx.rings) r.life += dt; fx.rings = fx.rings.filter((r) => r.life < r.max);
  for (const o of fx.outs) o.t += dt; fx.outs = fx.outs.filter((o) => o.t < 0.4);
}
function starPath(g, x, y, r, rot) {
  g.beginPath();
  for (let i = 0; i < 10; i++) { const a = rot + (i * Math.PI) / 5 - Math.PI / 2, rr = i % 2 ? r * 0.45 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  g.closePath();
}
function drawFx() {
  const H = ui.stage.height;
  for (const r of fx.rings) { const u = r.life / r.max; ctx.strokeStyle = `rgba(255,${r.g},120,${(1 - u).toFixed(2)})`; ctx.lineWidth = 10 * (1 - u) + 2; ctx.beginPath(); ctx.arc(r.x, r.y, r.r0 + u * r.r1, 0, Math.PI * 2); ctx.stroke(); }
  for (const p of fx.parts) {
    const a = Math.min(1, (p.max - p.life) / 0.3); ctx.globalAlpha = a; ctx.fillStyle = p.c;
    if (p.k === 'star') { starPath(ctx, p.x, p.y, p.size * 1.6, p.rot); ctx.fill(); }
    else if (p.k === 'rect') { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillRect(-p.size, -p.size * 0.5, p.size * 2, p.size); ctx.restore(); }
    else { ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill(); }
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  for (const f of fx.floats) {
    const u = f.life / f.max, y = f.y - ease.out(u) * H * 0.14, s = f.size * H * (0.6 + 0.4 * Math.min(1, ease.backOut(Math.min(1, u * 4))));
    ctx.globalAlpha = Math.min(1, (1 - u) * 2.5); ctx.font = `700 ${s}px 'Arial Rounded MT Bold','Trebuchet MS',sans-serif`;
    ctx.lineWidth = s * 0.16; ctx.strokeStyle = '#1d1b4a'; ctx.strokeText(f.text, f.x, y); ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, y);
  }
  ctx.globalAlpha = 1;
}

// ------------------------------------------------------------------ kamera
let landmarker = null, lastVideoTime = -1, lastTs = 0, meter = null;
const poseSrc = document.createElement('canvas'); poseSrc.width = 320; poseSrc.height = 240;
const poseSrcCtx = poseSrc.getContext('2d');
// Pencerah HANYA untuk input pose; preview di layar tetap mentah (hanya diredupkan lewat CSS).
function poseFrame() {
  const v = ui.video, w = 320, h = Math.round(320 * (v.videoHeight || 480) / (v.videoWidth || 640));
  if (poseSrc.width !== w || poseSrc.height !== h) { poseSrc.width = w; poseSrc.height = h; }
  const g = meter ? meter.gain : 1;
  if ('filter' in poseSrcCtx) poseSrcCtx.filter = g > 1.06 ? `brightness(${g.toFixed(2)}) contrast(1.08)` : 'none';
  poseSrcCtx.drawImage(v, 0, 0, w, h);
  return poseSrc;
}
const lightHint = () => (!meter ? '' : meter.level === 'dark' ? DARK_HINT_ID : meter.level === 'dim' ? DIM_HINT_ID : '');

async function openStream() {
  const stream = await navigator.mediaDevices.getUserMedia({ video: CAM_VIDEO, audio: false });
  ui.video.srcObject = stream; await ui.video.play();
  lowLightTune(stream.getVideoTracks()[0]).catch(() => {});
  meter = new LightMeter(ui.video);
  ui.video.hidden = false; state.camOn = true;
}
async function startCamera() {
  const V = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
  const vision = await import(V);
  const files = await vision.FilesetResolver.forVisionTasks(V + '/wasm');
  landmarker = await vision.PoseLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task', delegate: 'GPU' },
    runningMode: 'VIDEO', numPoses: 1,
  });
  await openStream();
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
const bump = (el) => { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); };

function newGame(level = 1, keep = false) {
  state.level = level; state.over = false; state.index = 0; state.locked = 0; state.hold = 0;
  if (!keep) { state.score = 0; state.lives = MAX_LIVES; state.combo = 0; state.bestCombo = 0; }
  state.queue = buildQueue(level);
  state.mode = 'ready'; readyAt = performance.now(); readyStep = -1; fx.outs = []; fx.parts = [];
  showScreen('hud'); updateHud();
  ui.btnSkip.hidden = !(state.source === 'demo' || state.variant === 'senam' || DEBUG);
  nextPose(true);
}
function nextPose(first = false) {
  const prev = state.pose;
  if (!first) state.index++;
  if (state.index >= POSES_PER_ROUND) return endRound();
  if (!first && prev && !REDUCED) { fx.outs.push({ pose: prev, t: 0, kind: state.lastResult }); sfx.whoosh(); }
  state.pose = state.queue[state.index];
  state.timeMax = state.timeLeft = timeFor(state.level);
  state.hold = 0; state.match = null; fx.tIn = REDUCED ? 1 : 0; fx.bounce = 9;
  if (!first) state.mode = 'play';
  updateHud(true);
}
const center = () => ({ x: ui.stage.width / 2, y: ui.stage.height * 0.5 });
function lockPose(skipped) {
  state.locked++; state.combo++; state.bestCombo = Math.max(state.bestCombo, state.combo);
  const mult = Math.min(5, state.combo);
  const frac = state.timeMax === Infinity ? 0.5 : Math.max(0, state.timeLeft / state.timeMax);
  const gain = Math.round((100 + frac * 50) * mult);
  state.score += gain;
  state.lastResult = 'lock'; sfx.lock(mult);
  const c = center(), H = ui.stage.height;
  fx.bounce = 0; fx.flash = REDUCED ? 0 : 0.35; fx.flashCol = '255,240,170'; shake(0.18); fx.freeze = REDUCED ? 0 : 0.07;
  burst(c.x, c.y, 46, H * 0.9);
  fx.rings.push({ x: c.x, y: c.y, r0: H * 0.1, r1: H * 0.4, life: 0, max: 0.55, g: 220 });
  floatText('+' + gain, c.x, c.y - H * 0.12, '#ffe066');
  if (mult >= 2) floatText('Combo x' + mult + '!', c.x, c.y + H * 0.06, '#7ff0b0', 0.055);
  toast(skipped ? 'Dilewati' : mult >= 3 ? `Hebat! x${mult}` : 'Terkunci!');
  state.mode = 'flash'; flashUntil = performance.now() + 750; updateHud();
  bump(ui.score); bump(ui.comboPill);
}
function failPose() {
  state.combo = 0; state.lastResult = 'miss';
  if (state.variant === 'klasik') { state.lives--; ui.lives.classList.remove('lose'); void ui.lives.offsetWidth; ui.lives.classList.add('lose'); }
  sfx.miss(); toast('Hampir! Ayo lagi');
  fx.fail = 0.5; shake(0.45); fx.flash = REDUCED ? 0 : 0.18; fx.flashCol = '255,84,112';
  state.mode = 'flash'; flashUntil = performance.now() + 850;
  if (state.lives <= 0) state.over = true;
  updateHud();
}
function starsFor(locked) { return locked >= 9 ? 3 : locked >= 7 ? 2 : locked >= 5 ? 1 : 0; }
function endRound() {
  state.mode = 'summary';
  const gameOver = state.over, prevBest = state.best;
  const record = state.score > prevBest && state.score > 0;
  if (record) { state.best = state.score; try { localStorage.setItem('ikutpose:best', String(state.best)); } catch (_) {} }
  const stars = starsFor(state.locked);
  $('sum-title').textContent = gameOver ? 'Permainan selesai' : 'Ronde selesai!';
  $('sum-level').textContent = state.level;
  $('sum-score').textContent = state.score; $('sum-locked').textContent = `${state.locked}/${Math.min(state.index + (gameOver ? 1 : 0), POSES_PER_ROUND) || POSES_PER_ROUND}`;
  $('sum-combo').textContent = 'x' + Math.max(1, Math.min(5, state.bestCombo)); $('sum-best').textContent = state.best;
  $('sum-note').textContent = gameOver ? 'Tidak apa-apa, ayo coba lagi!' : state.variant === 'senam' ? 'Bagus sekali, badanmu hebat!' : `Siap naik ke level ${state.level + 1}?`;
  $('sum-next').hidden = gameOver; $('sum-record').hidden = !record;
  ui.best.textContent = state.best; showScreen('summary');
  [...$('sum-stars').children].forEach((s, i) => {
    s.classList.remove('on'); void s.getBoundingClientRect();
    if (i < stars) { s.style.animationDelay = 0.25 + i * 0.35 + 's'; s.classList.add('on'); setTimeout(() => { if (state.mode === 'summary') sfx.star(i); }, 250 + i * 350); }
  });
  if (stars === 0) sfx.end();
  if (stars >= 2 || record) confetti(stars === 3 ? 140 : 80);
}

const HEART = '<svg viewBox="0 0 32 32"><path class="{c}" d="M16 28 4 15C0 9 5 3 10 4c3 .5 5 2.5 6 5 1-2.5 3-4.5 6-5 5-1 10 5 6 11Z"/></svg>';
function updateHud(poseChanged) {
  ui.score.textContent = state.score; ui.level.textContent = state.level;
  ui.count.textContent = `Pose ${Math.min(state.index + 1, POSES_PER_ROUND)}/${POSES_PER_ROUND}`;
  const mult = Math.min(5, Math.max(1, state.combo));
  ui.combo.textContent = 'x' + mult; ui.comboPill.classList.toggle('hot', mult >= 3);
  ui.lives.innerHTML = state.variant === 'senam' ? '<span class="senam-tag">Senam santai</span>'
    : HEART.replace('{c}', 'full').repeat(Math.max(0, state.lives)) + HEART.replace('{c}', 'empty').repeat(Math.max(0, MAX_LIVES - state.lives));
  ui.name.textContent = state.pose ? state.pose.name : '';
  if (poseChanged) { ui.name.classList.remove('in'); void ui.name.offsetWidth; ui.name.classList.add('in'); }
}

// ------------------------------------------------------------------ gambar
function resize() {
  const d = Math.min(window.devicePixelRatio || 1, 2);
  ui.stage.width = fig.width = Math.round(innerWidth * d); ui.stage.height = fig.height = Math.round(innerHeight * d);
}
addEventListener('resize', resize); resize();

function toScr(p) {
  const W = ui.stage.width, H = ui.stage.height, vw = ui.video.videoWidth || 16, vh = ui.video.videoHeight || 9;
  const s = Math.max(W / vw, H / vh);
  return [(0.5 - p.x) * vw * s + W / 2, (p.y - 0.5) * vh * s + H / 2];
}
const vis = (p) => !p || p.visibility === undefined || p.visibility >= 0.5;

function drawPlayer(lm, m) {
  if (!lm) return;
  const H = ui.stage.height, w = Math.max(6, H * 0.014);
  const pt = (i) => (vis(lm[i]) ? toScr(lm[i]) : null);
  const line = (a, b, color, wd) => { if (!a || !b) return; ctx.strokeStyle = color; ctx.lineWidth = wd; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); };
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const items = [];
  for (const s in SEG_LM) { const r = m && m.segs[s]; items.push([pt(SEG_LM[s][0]), pt(SEG_LM[s][1]), r ? COL[r.state] || 'rgba(255,255,255,.7)' : 'rgba(255,255,255,.85)']); }
  const sh = [pt(11), pt(12)], hp = [pt(23), pt(24)];
  const mid = (a) => (a[0] && a[1] ? [(a[0][0] + a[1][0]) / 2, (a[0][1] + a[1][1]) / 2] : null);
  const tr = m && m.segs.torso, tcol = tr ? COL[tr.state] || '#fff' : 'rgba(255,255,255,.85)';
  items.push([sh[0], sh[1], 'rgba(255,255,255,.7)'], [hp[0], hp[1], 'rgba(255,255,255,.7)'], [mid(sh), mid(hp), tcol]);
  for (const [a, b, c] of items) line(a, b, 'rgba(10,8,40,.65)', w * 1.9);   // kontur gelap supaya terbaca di atas video
  for (const [a, b, c] of items) line(a, b, c, w);
  for (const i of [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) { const p = pt(i); if (!p) continue; ctx.fillStyle = '#fff'; ctx.strokeStyle = 'rgba(10,8,40,.6)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(p[0], p[1], w * 0.62, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
}

const FIG_K = () => ui.stage.height * 0.5;
const figAnchor = () => ({ cx: ui.stage.width / 2, cy: ui.stage.height * 0.64 });
/** Gambar karakter target ke kanvas luar-layar lalu tempel transparan, dengan transformasi bounce/masuk/keluar. */
function drawTargetFig(pose, o) {
  const { cx, cy } = figAnchor(), k = FIG_K(), W = fig.width, H = fig.height;
  const P = figureAt({ ...DEFAULT, ...pose.ang }, cx, cy, k);
  figCtx.setTransform(1, 0, 0, 1, 0, 0); figCtx.clearRect(0, 0, W, H);
  figCtx.save();
  const px = cx, py = cy + 0.4 * k;                       // pivot di kaki
  figCtx.translate(px + (o.dx || 0), py + (o.dy || 0)); figCtx.scale(o.sx, o.sy); figCtx.translate(-px, -py);
  drawFigure(figCtx, P, { k, keys: o.cues ? keyParts(pose) : null, t: fx.t, edge: o.edge });
  figCtx.restore();
  ctx.save();
  ctx.globalAlpha = o.alpha;
  ctx.shadowColor = o.glow || 'rgba(10,8,40,.45)'; ctx.shadowBlur = o.glow ? 40 : 22;
  ctx.drawImage(fig, 0, 0);
  ctx.restore();
  return P;
}
function drawTarget() {
  const pose = state.pose; if (!pose) return;
  const H = ui.stage.height, k = FIG_K();
  const e = ease.backOut(fx.tIn), a = Math.min(1, fx.tIn / 0.35);
  let sx = 0.75 + 0.25 * e, sy = sx, dy = (1 - e) * H * 0.06, dx = 0, edge = '#ffffff', glow = null;
  if (!REDUCED) {
    const idle = Math.sin(fx.t * 2.6) * 0.012; sy += idle; sx -= idle * 0.5;   // napas pelan: karakter terasa hidup
    if (fx.bounce < 0.7) { const osc = Math.exp(-6.5 * fx.bounce) * Math.cos(20 * fx.bounce); sx += 0.2 * osc; sy -= 0.2 * osc; }
  }
  const matched = state.match && !state.match.unseen && state.match.score >= threshold();
  if (state.mode === 'flash' && state.lastResult === 'lock') { edge = '#ffe066'; glow = 'rgba(255,214,60,.85)'; }
  else if (state.mode === 'flash' && state.lastResult === 'miss') { edge = '#ffb3be'; if (!REDUCED) dx = Math.sin(fx.t * 60) * H * 0.012 * Math.min(1, fx.fail * 3); }
  else if (matched) { edge = '#9dffc8'; glow = 'rgba(47,210,122,.8)'; }
  const lockedNow = state.mode === 'flash' && state.lastResult === 'lock';
  const alpha = (lockedNow ? 0.92 : matched ? 0.8 : 0.68) * a * (state.mode === 'flash' && state.lastResult === 'miss' ? 0.6 : 1);
  drawTargetFig(pose, { sx, sy, dx, dy, edge, glow, alpha, cues: state.mode === 'play' || state.mode === 'ready' });
  return k;
}
function drawOuts() {
  const H = ui.stage.height;
  for (const o of fx.outs) {
    const u = o.t / 0.4, e = ease.out(u), lock = o.kind === 'lock';
    drawTargetFig(o.pose, { sx: lock ? 1 + 0.22 * e : 1 - 0.1 * e, sy: lock ? 1 + 0.22 * e : 1 - 0.1 * e, dx: 0, dy: (lock ? -1 : 1) * e * H * 0.07, edge: lock ? '#ffe066' : '#ffb3be', glow: null, alpha: (1 - u) * 0.8, cues: false });
  }
}
function drawRing() {
  if (state.mode !== 'play') return;
  const { cx } = figAnchor(), H = ui.stage.height, k = FIG_K(), cy = H * 0.9, r = H * 0.055;
  const f = Math.min(1, state.hold / HOLD_SEC), sc = state.match && !state.match.unseen ? state.match.score / 100 : 0;
  const x = cx, y = cy;
  ctx.save(); ctx.lineCap = 'round';
  ctx.fillStyle = 'rgba(24,20,74,.78)'; ctx.beginPath(); ctx.arc(x, y, r * 1.28, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = r * 0.28; ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = r * 0.1; ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.arc(x, y, r * 1.2, -Math.PI / 2, -Math.PI / 2 + sc * Math.PI * 2); ctx.stroke(); // kemiripan
  if (f > 0) { ctx.lineWidth = r * 0.28; ctx.strokeStyle = f >= 1 ? '#ffe066' : '#2fd27a'; ctx.beginPath(); ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 2); ctx.stroke(); }
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `700 ${r * 0.8}px 'Arial Rounded MT Bold','Trebuchet MS',sans-serif`;
  ctx.fillText(f > 0.02 ? 'Tahan' : Math.round(sc * 100) + '%', x, y + (f > 0.02 ? 0 : 2)); ctx.restore();
  if (f > 0.02) { ctx.font = `700 ${r * 0.5}px sans-serif`; }
}
function drawReady() {
  const el = (performance.now() - readyAt) / 1000, step = Math.min(3, Math.floor(el / 0.8)), u = (el % 0.8) / 0.8;
  const H = ui.stage.height, W = ui.stage.width;
  ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const label = step < 3 ? String(3 - step) : 'Ayo!', s = H * (step < 3 ? 0.32 : 0.2) * (0.7 + 0.3 * ease.backOut(Math.min(1, u * 3)));
  ctx.globalAlpha = step < 3 ? 1 - Math.max(0, u - 0.7) * 3 : 1;
  ctx.font = `700 ${s}px 'Arial Rounded MT Bold','Trebuchet MS',sans-serif`; ctx.lineWidth = s * 0.1; ctx.strokeStyle = '#1d1b4a'; ctx.lineJoin = 'round';
  ctx.strokeText(label, W / 2, H * 0.45); ctx.fillStyle = step < 3 ? '#fff' : '#ffe066'; ctx.fillText(label, W / 2, H * 0.45); ctx.restore();
}
function drawGuide() {
  const W = ui.stage.width, H = ui.stage.height, bw = H * 0.55, bh = H * 0.8, x = (W - bw) / 2, y = (H - bh) / 2 + H * 0.04;
  ctx.save(); ctx.setLineDash([H * 0.03, H * 0.02]); ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(255,255,255,.75)';
  ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, bw, bh, bw * 0.3) : ctx.rect(x, y, bw, bh); ctx.stroke(); ctx.restore();
}
function lerpAng(a, b, t) { let d = ((b - a + 540) % 360) - 180; return a + d * t; }
function drawMenuChars(dt) {
  const W = ui.stage.width, H = ui.stage.height;
  if (W / H < 1.25) return;
  fx.menuT += dt;
  if (fx.menuT > 1.5) { fx.menuT = 0; fx.menuPose = (fx.menuPose + 1) % POSES.length; }
  const targets = [POSES[(fx.menuPose * 3) % POSES.length], POSES[(fx.menuPose * 3 + 7) % POSES.length]];
  const k = H * 0.42;
  targets.forEach((p, i) => {
    const goal = { ...DEFAULT, ...p.ang }; const cur = fx.menuAng[i];
    for (const s in goal) cur[s] = lerpAng(cur[s] ?? goal[s], goal[s], Math.min(1, dt * 9));
    const cx = i ? W * 0.86 : W * 0.14, cy = H * 0.62 + Math.sin(fx.t * 3 + i * 2) * H * 0.008;
    const P = figureAt(cur, cx, cy, k);
    ctx.save(); ctx.shadowColor = 'rgba(10,8,40,.4)'; ctx.shadowBlur = 20; drawFigure(ctx, P, { k, cues: false }); ctx.restore();
  });
}
function draw(dt) {
  const W = ui.stage.width, H = ui.stage.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H);
  if (state.mode === 'gallery') { drawGallery(ctx, W, H, galleryPage, fx.t); return; }
  ctx.save();
  if (fx.trauma > 0) { const s = fx.trauma * fx.trauma * H * 0.03; ctx.translate(Math.sin(fx.t * 70) * s, Math.cos(fx.t * 61) * s); }
  if (state.mode === 'menu' || state.mode === 'summary') { if (state.mode === 'menu') drawMenuChars(dt); }
  else if (state.mode === 'calib') { drawGuide(); drawPlayer(rawLm, null); }
  else if (state.pose) {
    drawOuts(); drawTarget();
    if (rawLm) drawPlayer(rawLm, state.match);
    drawRing();
    if (state.mode === 'ready') drawReady();
  }
  drawFx();
  ctx.restore();
  if (fx.flash > 0) { ctx.fillStyle = `rgba(${fx.flashCol},${Math.min(0.4, fx.flash).toFixed(3)})`; ctx.fillRect(0, 0, W, H); }
}

// ------------------------------------------------------------------ loop
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (state.source === 'pose' || injected) readPose(now);
  updateFx(dt);
  if (state.mode === 'calib') updateCalib(dt);
  else if (state.mode === 'ready') updateReady(now);
  else if (state.mode === 'flash' && now > flashUntil) { if (state.over) endRound(); else nextPose(); }
  if (state.mode === 'play') { if (fx.freeze > 0) fx.freeze -= dt; else updatePlay(dt); }
  draw(dt);
  requestAnimationFrame(frame);
}
function updateReady(now) {
  const el = (now - readyAt) / 1000, step = Math.min(3, Math.floor(el / 0.8));
  if (step !== readyStep) { readyStep = step; if (step < 3) sfx.tick(3 - step); else sfx.go(); }
  ui.hint.textContent = step < 3 ? 'Lihat pose di layar, siapkan badanmu!' : '';
  if (el >= READY_SEC) { state.mode = 'play'; ui.hint.textContent = ''; }
}
let lowT = false;
function updatePlay(dt) {
  const lm = rawLm;
  if (lm) state.match = matchPose(state.pose, lm, { tolScale: tolScale(), aspect: ui.video.videoWidth ? ui.video.videoWidth / ui.video.videoHeight : 16 / 9 });
  else state.match = null;
  const sc = state.match ? state.match.score : 0;
  if (state.match && sc >= threshold()) state.hold += dt; else state.hold = Math.max(0, state.hold - dt * 2);
  if (state.timeMax !== Infinity) {
    state.timeLeft -= dt;
    const f = Math.max(0, state.timeLeft / state.timeMax);
    ui.timefill.style.width = f * 100 + '%'; ui.timefill.style.background = f > 0.5 ? COL.ok : f > 0.25 ? COL.near : COL.bad;
    const low = f < 0.25; if (low !== lowT) { lowT = low; ui.timebar.classList.toggle('low', low && !REDUCED); }
  } else { ui.timefill.style.width = '100%'; ui.timefill.style.background = COL.ok; ui.timebar.classList.remove('low'); }
  let hint = '';
  if (state.source === 'pose' && !lm) hint = 'Aku belum melihat badanmu. Mundur sedikit ya.';
  else if (state.match && state.match.unseen) hint = 'Pastikan badanmu terlihat penuh.';
  else if (state.match) {
    const bad = Object.values(state.match.segs).filter((r) => r.state === 'bad').length;
    hint = state.hold > 0.05 ? 'Tahan terus...' : bad ? 'Garis merah: ubah bagian itu' : 'Hampir pas!';
  }
  if (!hint) hint = lightHint();
  if (ui.hint.textContent !== hint) ui.hint.textContent = hint;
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
    try { ui.menuMsg.textContent = 'Memuat model pose (butuh internet sebentar)...'; await startCamera(); state.source = 'pose'; ui.menuMsg.textContent = ''; }
    catch (e) { ui.menuMsg.textContent = 'Kamera tidak bisa dipakai, jadi pakai mode tanpa kamera (tombol Lewati).'; state.source = 'demo'; }
  }
  if (state.source === 'pose') { state.mode = 'calib'; calibHold = 0; state.pose = null; showScreen('calib'); }
  else newGame(1);
}
$('go-klasik').onclick = () => { sfx.tap(); begin('klasik', true); };
$('go-senam').onclick = () => { sfx.tap(); begin('senam', true); };
$('go-demo').onclick = () => { sfx.tap(); begin('klasik', false); };
$('calib-skip').onclick = () => { newGame(1); };
$('sum-next').onclick = () => newGame(state.level + 1, true);
$('sum-again').onclick = () => newGame(1);
$('sum-menu').onclick = () => { state.mode = 'menu'; state.pose = null; showScreen('menu'); };
ui.btnSkip.onclick = () => { if (state.mode === 'play') lockPose(true); };
const ICON_ON = '<svg viewBox="0 0 24 24"><path d="M3 9v6h4l5 4V5L7 9H3Zm13.5 3a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4ZM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6Z"/></svg>';
const ICON_OFF = '<svg viewBox="0 0 24 24"><path d="M3 9v6h4l5 4V5L7 9H3Zm12.6 1.4 1.4-1.4 2 2 2-2 1.4 1.4-2 2 2 2-1.4 1.4-2-2-2 2-1.4-1.4 2-2-2-2Z"/></svg>';
function paintMute() { ui.btnMute.innerHTML = isMuted() ? ICON_OFF : ICON_ON; }
ui.btnMute.onclick = () => { setMuted(!isMuted()); paintMute(); };
paintMute();
addEventListener('keydown', (e) => {
  if (state.mode === 'gallery') {
    const n = Math.ceil(POSES.length / GALLERY_PER_PAGE);
    if (e.key === 'ArrowRight') galleryPage = (galleryPage + 1) % n; if (e.key === 'ArrowLeft') galleryPage = (galleryPage + n - 1) % n; return;
  }
  if ((e.key === ' ' || e.key === 'ArrowRight' || e.key === 'Enter') && state.mode === 'play' && (state.source === 'demo' || state.variant === 'senam' || DEBUG)) { e.preventDefault(); lockPose(true); }
  if (e.key.toLowerCase() === 'm') ui.btnMute.click();
});

if (DEBUG) {
  window.__game = {
    state, fx, POSES, matchPose, measure,
    injectPose(lm) { injected = lm; if (!lm) rawLm = null; },
    start(variant = 'klasik') { state.variant = variant; state.source = 'demo'; newGame(1); },
    skip() { if (state.mode === 'play') lockPose(true); },
    fail() { if (state.mode === 'play') failPose(); },
    finish() { if (state.mode === 'play') { state.index = POSES_PER_ROUND - 1; lockPose(true); } },
    async cam() { await openStream(); },
    calib() { state.variant = 'klasik'; state.source = 'pose'; state.mode = 'calib'; state.pose = null; showScreen('calib'); },
    gallery(p = 0) { galleryPage = p; state.mode = 'gallery'; for (const k of ['menu', 'calib', 'summary']) ui[k].hidden = true; ui.hud.hidden = true; },
    get pose() { return state.pose; },
  };
  if (QS.has('gallery')) window.__game.gallery(+QS.get('gallery') || 0);
}
requestAnimationFrame(frame);
