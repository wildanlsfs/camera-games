import { CAM_VIDEO, lowLightTune, LightMeter, DARK_HINT_ID, DIM_HINT_ID } from './cam-light.js';
import { POSES, matchPose, measure, calibCheck, DEFAULT, SEG_LM, synthLandmarks, ASPECT } from './pose-lib.js';
import { sfx, isMuted, setMuted } from './audio.js';
import { drawRoom, paintWall, placeWall, Actor, drawAttract, INK } from './scene.js';
import { figureAt, drawGallery, GALLERY_PER_PAGE } from './figure.js';
import { WAVE_SIZE, MAX_LIVES, MATCH, levelConfig, buildWave, planSpawns, wallScale, pushHist, bestInWindow, judge, isEarly, resolveWall, starsFor } from './wall-logic.js';
import { SlotTracker, calibCheck2 } from './players.js';
import { CameraSession, askCamera } from './cam-access.js';

const $ = (id) => document.getElementById(id);
const QS = new URLSearchParams(location.search);
const DEBUG = QS.has('debug');
const READY_SEC = 2.4, CRASH_SEC = 0.4;
const COL = { ok: '#2fd27a', no: '#2b1026', bad: '#ff5470' };
const actors = [new Actor(), new Actor()], PALS = [{}, { torso: '#f0a51e', armL: '#f0a51e', armR: '#f0a51e' }];
const WALLS = ['#ff6b4a', '#12a594', '#3d7bf0', '#d6457f', '#8a5be0'];
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const FONT = "'Luckiest Guy','Trebuchet MS',sans-serif";

const ui = {
  stage: $('stage'), video: $('video'), hud: $('hud'), score: $('score'), combo: $('combo'), comboPill: $('combo-pill'), lives: $('lives'),
  meta: $('meta'), toast: $('toast'), hint: $('hint'), menu: $('menu'), calib: $('calib'), summary: $('summary'),
  best: $('best'), best2: $('best2'), menuMsg: $('menu-msg'), calibHint: $('calib-hint'), calibLight: $('calib-light'), calibTitle: $('calib-title'),
  btnSkip: $('btn-skip'), btnMute: $('btn-mute'), name: [$('name1'), $('name2')], ps: [$('ps1'), $('ps2')],
};
const ctx = ui.stage.getContext('2d');

// ------------------------------------------------------------------ state
const state = {
  mode: 'menu',         // menu | calib | ready | play | ending | summary | gallery
  variant: 'klasik',    // klasik | senam
  nPlayers: 1, source: 'demo', camOn: false,
  level: 1, score: 0, pscore: [0, 0], combo: 0, bestCombo: 0, lives: MAX_LIVES, cleared: 0, resolved: 0, over: false,
  walls: [], rt: 0, cfg: null, best: 0, best2: 0, pmatch: [0, 0], pmatching: [false, false], lastOutcome: '', paused: false,
};
try { state.best = +localStorage.getItem('ikutpose:best') || 0; state.best2 = +localStorage.getItem('ikutpose:best2p') || 0; } catch (_) {}
ui.best.textContent = state.best; ui.best2.textContent = state.best2;

const tracker = new SlotTracker(1);
let injected = null, calibHold = 0, endAt = 0, readyAt = 0, readyStep = -1, galleryPage = 0, simUntil = 0, lastNow = 0;
const matchedNow = () => state.pmatching.slice(0, state.nPlayers);

// ------------------------------------------------------------------ efek (juice)
const fx = { t: 0, flash: 0, flashCol: '255,255,255', trauma: 0, rumble: 0, freeze: 0, parts: [], floats: [] };
const ease = { backOut: (x) => { const c = 1.70158; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); }, out: (x) => 1 - Math.pow(1 - x, 3) };
const shake = (a) => { if (!REDUCED) fx.trauma = Math.min(1, fx.trauma + a); };
function shards(x0, x1, color, n) {
  const W = ui.stage.width, H = ui.stage.height;
  if (REDUCED) n = Math.ceil(n / 4);
  for (let i = 0; i < n; i++) {
    const x = x0 + Math.random() * (x1 - x0), y = Math.random() * H, dx = x - W / 2, dy = y - H / 2, d = Math.hypot(dx, dy) || 1;
    const sp = H * (0.5 + Math.random() * 0.9);
    fx.parts.push({ x, y, vx: (dx / d) * sp * 0.8 + (Math.random() - 0.5) * 80, vy: (dy / d) * sp * 0.5 - H * 0.25, life: 0, max: 0.8 + Math.random() * 0.5,
      size: H * (0.025 + Math.random() * 0.055), c: Math.random() < 0.3 ? '#ffffff' : color, k: 'tri', rot: Math.random() * 6, vr: (Math.random() - 0.5) * 12, g: 1.6 });
  }
}
function confetti(n) {
  const W = ui.stage.width, H = ui.stage.height, pal = ['#ffcf33', '#22c6ff', '#ff5d8f', '#34e58a', '#fff'];
  if (REDUCED) n = Math.ceil(n / 4);
  for (let i = 0; i < n; i++) fx.parts.push({ x: Math.random() * W, y: -20 - Math.random() * H * 0.3, vx: (Math.random() - 0.5) * 120, vy: 100 + Math.random() * 260, life: 0, max: 3 + Math.random() * 1.5,
    size: (0.01 + Math.random() * 0.012) * H, c: pal[(Math.random() * pal.length) | 0], k: 'rect', rot: Math.random() * 6, vr: (Math.random() - 0.5) * 8, g: 0.05 });
}
const floatText = (text, x, y, color, size = 0.07) => fx.floats.push({ text, x, y, life: 0, max: 1.1, color, size });
function updateFx(dt) {
  fx.t += dt; fx.dt = dt; fx.flash = Math.max(0, fx.flash - dt * 3.2); fx.trauma = Math.max(0, fx.trauma - dt * 1.6);
  for (const p of fx.parts) { p.life += dt; p.vy += p.g * ui.stage.height * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt; }
  fx.parts = fx.parts.filter((p) => p.life < p.max);
  for (const f of fx.floats) f.life += dt; fx.floats = fx.floats.filter((f) => f.life < f.max);
  for (const w of state.walls) if (w.res) w.resT += dt;
}
function drawFx() {
  const H = ui.stage.height;
  for (const p of fx.parts) {
    ctx.globalAlpha = Math.min(1, (p.max - p.life) / 0.3); ctx.fillStyle = p.c;
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
    if (p.k === 'tri') { ctx.beginPath(); ctx.moveTo(p.size, 0); ctx.lineTo(-p.size * 0.7, p.size * 0.8); ctx.lineTo(-p.size * 0.4, -p.size * 0.9); ctx.closePath(); ctx.fill(); }
    else ctx.fillRect(-p.size, -p.size * 0.5, p.size * 2, p.size);
    ctx.restore();
  }
  ctx.globalAlpha = 1; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  for (const f of fx.floats) {
    const u = f.life / f.max, y = f.y - ease.out(u) * H * 0.12, s = f.size * H * (0.6 + 0.4 * Math.min(1, ease.backOut(Math.min(1, u * 4))));
    ctx.globalAlpha = Math.min(1, (1 - u) * 2.5); ctx.font = `400 ${s}px ${FONT}`;
    ctx.lineWidth = s * 0.16; ctx.strokeStyle = INK; ctx.strokeText(f.text, f.x, y); ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, y);
  }
  ctx.globalAlpha = 1;
}

// ------------------------------------------------------------------ kamera + pose
let landmarker = null, lastVideoTime = -1, lastTs = 0, meter = null;
const poseSrc = document.createElement('canvas'), poseSrcCtx = poseSrc.getContext('2d');
// Pencerah HANYA untuk input pose; preview di layar tetap mentah. 2 pemain: 480px supaya dua orang terbaca.
function poseFrame() {
  const v = ui.video, w = state.nPlayers === 2 ? 480 : 320, h = Math.round(w * (v.videoHeight || 480) / (v.videoWidth || 640));
  if (poseSrc.width !== w || poseSrc.height !== h) { poseSrc.width = w; poseSrc.height = h; }
  const g = meter ? meter.gain : 1;
  if ('filter' in poseSrcCtx) poseSrcCtx.filter = g > 1.06 ? `brightness(${g.toFixed(2)}) contrast(1.08)` : 'none';
  poseSrcCtx.drawImage(v, 0, 0, w, h);
  return poseSrc;
}
const lightHint = () => (!meter ? '' : meter.level === 'dark' ? DARK_HINT_ID : meter.level === 'dim' ? DIM_HINT_ID : '');
const camSession = new CameraSession(ui.video, { onLost: () => { state.camOn = false; } });
camSession.bindLifecycle();
function onStream(stream) {
  lowLightTune(stream.getVideoTracks()[0]).catch(() => {});
  meter = new LightMeter(ui.video);
  ui.video.hidden = false; state.camOn = true;
}
async function loadModel(n) {
  if (!landmarker) {
    const V = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
    const vision = await import(V);
    const files = await vision.FilesetResolver.forVisionTasks(V + '/wasm');
    const mk = (delegate) => vision.PoseLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task', delegate },
      runningMode: 'VIDEO', numPoses: n,
    });
    try { landmarker = await mk('GPU'); } catch (_) { landmarker = await mk('CPU'); } // GPU TV sering tidak didukung
  } else { try { await landmarker.setOptions({ numPoses: n }); } catch (_) {} }
}
function readPose(now) {
  if (meter) meter.sample(now);
  if (injected) { tracker.update(injected, now, 1); return; }
  if (!landmarker || ui.video.readyState < 2 || ui.video.currentTime === lastVideoTime) { tracker.expire(now); return; }
  lastVideoTime = ui.video.currentTime;
  lastTs = Math.max(now, lastTs + 1); // timestamp harus naik ketat
  let res;
  try { res = landmarker.detectForVideo(poseFrame(), lastTs); } catch (_) { return; }
  tracker.update((res && res.landmarks) || [], now, 0.6);
}
const camLike = () => state.source === 'pose' || !!injected;

// ------------------------------------------------------------------ alur game
function showScreen(name) {
  for (const k of ['menu', 'calib', 'summary']) ui[k].hidden = k !== name;
  ui.hud.hidden = name !== 'hud';
  ui.hud.classList.toggle('two', state.nPlayers === 2);
}
function toast(t) { ui.toast.textContent = t; ui.toast.classList.remove('show'); void ui.toast.offsetWidth; ui.toast.classList.add('show'); }
const bump = (el) => { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); };
const activeWall = () => state.walls.find((w) => !w.done && w.spawned);
const nextWall = () => state.walls.find((w) => !w.done);

function newGame(level = 1, keep = false) {
  state.level = level; state.over = false; state.cleared = 0; state.resolved = 0; state.rt = 0; state.paused = false;
  if (!keep) { state.score = 0; state.pscore = [0, 0]; state.lives = MAX_LIVES; state.combo = 0; state.bestCombo = 0; }
  state.cfg = levelConfig(level, state.variant);
  const color = WALLS[(level - 1) % WALLS.length];
  state.walls = planSpawns(buildWave(level, state.variant, state.nPlayers), state.cfg).map((w) => ({ ...w, color, spawned: false, done: false, res: null, resT: 0, hist: [[], []], streak: [null, null], key: '', cv: null }));
  state.mode = 'ready'; readyAt = performance.now(); readyStep = -1; fx.parts = []; fx.floats = [];
  showScreen('hud'); updateHud(true);
  ui.btnSkip.hidden = !(!camLike() || DEBUG);
}
function updateHud(namesChanged) {
  const n = state.nPlayers;
  ui.score.textContent = state.score;
  ui.meta.textContent = `Level ${state.level} · Dinding ${Math.min(state.resolved + 1, WAVE_SIZE)}/${WAVE_SIZE}`;
  const mult = Math.min(5, Math.max(1, state.combo));
  ui.combo.textContent = 'x' + mult; ui.comboPill.classList.toggle('hot', mult >= 3);
  ui.lives.innerHTML = state.variant === 'senam' ? '<span class="senam-tag">Senam santai</span>'
    : HEART.replace('{c}', 'full').repeat(Math.max(0, state.lives)) + HEART.replace('{c}', 'empty').repeat(Math.max(0, MAX_LIVES - state.lives));
  for (let i = 0; i < 2; i++) ui.ps[i].textContent = n === 2 ? `P${i + 1}  ${state.pscore[i]}` : '';
  const w = nextWall();
  for (let i = 0; i < 2; i++) {
    const txt = w && i < n ? w.poses[i].name : '';
    if (ui.name[i].textContent !== txt || namesChanged) { ui.name[i].textContent = txt; ui.name[i].classList.remove('in'); void ui.name[i].offsetWidth; ui.name[i].classList.add('in'); }
  }
}
const HEART = '<svg viewBox="0 0 32 32"><path class="{c}" d="M16 28 4 15C0 9 5 3 10 4c3 .5 5 2.5 6 5 1-2.5 3-4.5 6-5 5-1 10 5 6 11Z"/></svg>';

const zoneX = (i, n = state.nPlayers) => (n === 1 ? ui.stage.width / 2 : ui.stage.width * (i ? 0.75 : 0.25));

/** Nilai satu wall: skor terbaik di jendela terakhir, bonus Sempurna/cepat; terapkan aturan co-op. forced = 'ok' | 'miss' (debug/simulasi). */
function resolveActive(w, forced) {
  const n = state.nPlayers, travel = state.cfg.travel;
  const results = [];
  for (let i = 0; i < n; i++) {
    if (forced) { results.push({ kind: forced === 'ok' ? 'perfect' : 'miss', early: false }); continue; }
    const best = bestInWindow(w.hist[i], w.arriveAt), kind = judge(best, state.variant);
    results.push({ kind, early: kind !== 'miss' && isEarly(w.streak[i], w.arriveAt, travel), best });
  }
  const r = resolveWall(results, { combo: state.combo, lives: state.lives, variant: state.variant });
  state.combo = r.combo; state.bestCombo = Math.max(state.bestCombo, r.combo); state.lives = r.lives;
  r.gains.forEach((g, i) => (state.pscore[i] += g)); state.score += r.total;
  w.done = true; w.res = results; w.resT = 0; w.outcome = r.outcome; w.broken = results.map((x) => x.kind !== 'miss'); w.result = r;
  state.resolved++; if (r.outcome === 'full') state.cleared++; state.lastOutcome = r.outcome;
  const W = ui.stage.width, H = ui.stage.height;
  const halves = (i) => (n === 1 ? [0, W] : i ? [W / 2, W] : [0, W / 2]);
  results.forEach((x, i) => { if (x.kind !== 'miss') { const [a, b] = halves(i); shards(a, b, w.color, n === 1 ? 70 : 40); } });
  if (r.outcome === 'full') {
    const perfect = r.perfectAll;
    perfect ? sfx.perfect(r.mult) : sfx.smash(r.mult); if (n === 2) sfx.team();
    shake(perfect ? 0.6 : 0.45); fx.freeze = REDUCED ? 0 : 0.08; fx.flash = REDUCED ? 0 : 0.28; fx.flashCol = '255,240,170';
    toast(n === 2 ? (perfect ? 'Kompak sempurna!' : 'Kompak!') : perfect ? 'Sempurna!' : r.mult >= 3 ? `Hebat! x${r.mult}` : 'Tembus!');
    bump(ui.score); bump(ui.comboPill);
  } else {
    sfx.crash(); if (r.outcome === 'half') sfx.smash(1);
    shake(0.55); fx.freeze = REDUCED ? 0 : 0.05; fx.flash = REDUCED ? 0 : 0.22; fx.flashCol = '255,84,70';
    toast(r.outcome === 'half' ? 'Satu lagi ya!' : 'Ups, menabrak!');
    if (r.lifeLost) { ui.lives.classList.remove('lose'); void ui.lives.offsetWidth; ui.lives.classList.add('lose'); }
  }
  results.forEach((x, i) => { if (r.gains[i] > 0) floatText('+' + r.gains[i], zoneX(i), H * 0.62, '#ffe066'); });
  if (r.outcome === 'full' && r.mult >= 2) floatText('Combo x' + r.mult, W / 2, H * 0.74, '#7ff0b0', 0.05);
  if (state.lives <= 0 && state.variant !== 'senam') state.over = true;
  if (state.over || state.resolved >= WAVE_SIZE) { state.mode = 'ending'; endAt = performance.now() + 1100; }
  updateHud(true);
}

function endRound() {
  state.mode = 'summary';
  const n = state.nPlayers, gameOver = state.over, key = n === 2 ? 'best2' : 'best';
  const record = state.score > state[key] && state.score > 0;
  if (record) { state[key] = state.score; try { localStorage.setItem(n === 2 ? 'ikutpose:best2p' : 'ikutpose:best', String(state.score)); } catch (_) {} }
  const stars = starsFor(state.cleared);
  $('sum-title').textContent = gameOver ? 'Permainan selesai' : n === 2 ? 'Kompak sekali!' : 'Level selesai!';
  $('sum-score').textContent = state.score; $('sum-locked').textContent = `${state.cleared}/${Math.max(1, state.resolved)}`;
  $('sum-combo').textContent = 'x' + Math.max(1, Math.min(5, state.bestCombo)); $('sum-best').textContent = state[key];
  const pl = $('sum-pl'); pl.hidden = n !== 2; pl.textContent = `P1 ${state.pscore[0]}  ·  P2 ${state.pscore[1]}  ·  Kompak ${stars} bintang`;
  $('sum-note').textContent = gameOver ? 'Tidak apa-apa, ayo coba lagi!' : state.variant === 'senam' ? 'Bagus sekali, badanmu hebat!' : `Siap untuk level ${state.level + 1}?`;
  $('sum-next').hidden = gameOver; $('sum-record').hidden = !record;
  ui.best.textContent = state.best; ui.best2.textContent = state.best2; showScreen('summary');
  [...$('sum-stars').children].forEach((s, i) => {
    s.classList.remove('on'); void s.getBoundingClientRect();
    if (i < stars) { s.style.animationDelay = 0.25 + i * 0.35 + 's'; s.classList.add('on'); setTimeout(() => { if (state.mode === 'summary') sfx.star(i); }, 250 + i * 350); }
  });
  if (stars === 0) sfx.end();
  if (stars >= 2 || record) confetti(stars === 3 ? 140 : 80);
}

// ------------------------------------------------------------------ gambar
function resize() {
  const d = Math.min(window.devicePixelRatio || 1, 1.5), vv = window.visualViewport, vw = (vv && vv.width) || innerWidth, vh = (vv && vv.height) || innerHeight;
  ui.stage.style.width = vw + 'px'; ui.stage.style.height = vh + 'px'; document.documentElement.style.setProperty('--vh', vh + 'px');
  ui.stage.width = Math.round(vw * d); ui.stage.height = Math.round(vh * d);
  for (const w of state.walls) w.key = '';
}
addEventListener('resize', resize); addEventListener('orientationchange', () => setTimeout(resize, 200));
if (window.visualViewport) visualViewport.addEventListener('resize', resize);
resize();

function toScr(p) {
  const W = ui.stage.width, H = ui.stage.height, vw = ui.video.videoWidth || 16, vh = ui.video.videoHeight || 9;
  const s = Math.max(W / vw, H / vh);
  return [(0.5 - p.x) * vw * s + W / 2, (p.y - 0.5) * vh * s + H / 2];
}
const vis = (p) => !p || p.visibility === undefined || p.visibility >= 0.5;
/** Kerangka pemain tipis: hijau bila cocok, oranye bila belum. */
function drawPlayer(lm, ok) {
  if (!lm) return;
  const H = ui.stage.height, w = Math.max(4, H * 0.008), color = ok ? COL.ok : '#ff9a3d';
  const pt = (i) => (vis(lm[i]) ? toScr(lm[i]) : null);
  const line = (a, b, c, wd) => { if (!a || !b) return; ctx.strokeStyle = c; ctx.lineWidth = wd; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); };
  const mid = (a, b) => (a && b ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : null);
  const segs = Object.values(SEG_LM).map(([i, j]) => [pt(i), pt(j)]);
  segs.push([pt(11), pt(12)], [pt(23), pt(24)], [mid(pt(11), pt(12)), mid(pt(23), pt(24))]);
  ctx.lineCap = 'round';
  for (const [a, b] of segs) line(a, b, 'rgba(10,8,40,.5)', w * 2);
  for (const [a, b] of segs) line(a, b, color, w);
}

const figK = (n) => Math.min(ui.stage.height * (n === 2 ? 0.42 : 0.5), (ui.stage.width / n) * 0.95);
/** Gambar dinding (warna + lubang siluet dengan tepi putih + cincin warna cocok/belum) ke kanvas luar-layar; di-cache. */
function renderWall(w, rims) {
  const W = ui.stage.width, H = ui.stage.height, n = state.nPlayers, key = `${W}x${H}|${n}|${w.poses.map((p) => p.id)}|${rims}`;
  if (w.key === key) return w.cv;
  w.key = key; w.shape = `${W}x${H}|${n}`; const k = figK(n), cy = H * 0.64;
  const Ps = w.poses.slice(0, n).map((p, i) => figureAt({ ...DEFAULT, ...p.ang }, zoneX(i), cy, k));
  paintWall(w, W, H, Ps, k, rims, COL);
  return w.cv;
}
const progress = (w) => (w.res ? 1 : Math.min(1, Math.max(0, (state.rt - w.spawnAt) / state.cfg.travel)));
function drawWalls() {
  const W = ui.stage.width, H = ui.stage.height, act = activeWall();
  const list = state.walls.filter((w) => w.spawned && (!w.done || (w.resT < CRASH_SEC && w.broken.some((b) => !b)))).sort((a, b) => b.arriveAt - a.arriveAt);
  for (const w of list) {
    const rims = [0, 1].map((i) => (w === act && state.pmatching[i] ? '1' : '0')).join('');
    renderWall(w, rims);
    let s = wallScale(progress(w)), alpha = 1;
    if (w.done) { const u = w.resT / CRASH_SEC; s *= 1 + 0.35 * ease.out(u); alpha = 1 - u; }
    ctx.save();
    if (w.done) { // hanya sisi yang gagal yang menabrak
      ctx.beginPath(); w.broken.slice(0, state.nPlayers).forEach((b, i) => { if (!b) { const x0 = state.nPlayers === 1 ? 0 : i ? W / 2 : 0, x1 = state.nPlayers === 1 ? W : i ? W : W / 2; ctx.rect(x0, 0, x1 - x0, H); } }); ctx.clip();
    }
    placeWall(ctx, w, W, H, s, alpha, W / 2, H / 2); ctx.restore();
  }
}
function drawGuide() {
  const W = ui.stage.width, H = ui.stage.height, n = state.nPlayers, bw = Math.min(H * 0.5, (W / n) * 0.8), portrait = W < H * 0.9, bh = H * (portrait ? 0.6 : 0.78), y = portrait ? H * 0.34 : (H - bh) / 2 + H * 0.05;
  ctx.save(); ctx.setLineDash([H * 0.03, H * 0.02]); ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(255,255,255,.75)';
  for (let i = 0; i < n; i++) { ctx.beginPath(); const x = zoneX(i, n) - bw / 2; ctx.roundRect ? ctx.roundRect(x, y, bw, bh, bw * 0.3) : ctx.rect(x, y, bw, bh); ctx.stroke(); }
  ctx.restore();
}
/** Tanpa kamera: tokoh berdiri di panggung dan membentuk pose saat ditekan. */
function drawActors(dt) {
  const w = nextWall(), k = figK(state.nPlayers), on = performance.now() < simUntil || (w === undefined && state.resolved > 0);
  for (let i = 0; i < state.nPlayers; i++) { actors[i].step(on && w ? w.poses[i].ang : {}, dt, 26); actors[i].move(on, dt, 7);
    const W = ui.stage.width, H = ui.stage.height, sk = Math.min(k * 0.62, W * 0.42), far = Math.min(W * 0.36, H * 0.52), sx = state.nPlayers === 2 ? (i ? W * 0.94 : W * 0.06) : W / 2 - far;
    actors[i].place(ctx, [sx, H * 0.8 - sk * 0.36, sk], [zoneX(i), H * 0.64, k], fx.t, PALS[i]); }
}
function drawDivider() {
  const W = ui.stage.width, H = ui.stage.height;
  ctx.fillStyle = 'rgba(255,255,255,.28)'; ctx.fillRect(W / 2 - 1.5, H * 0.12, 3, H * 0.88);
}
function drawReady() {
  const el = (performance.now() - readyAt) / 1000, step = Math.min(3, Math.floor(el / 0.8)), u = (el % 0.8) / 0.8;
  const H = ui.stage.height, W = ui.stage.width;
  ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const label = step < 3 ? String(3 - step) : 'Ayo!', s = H * (step < 3 ? 0.32 : 0.2) * (0.7 + 0.3 * ease.backOut(Math.min(1, u * 3)));
  ctx.globalAlpha = step < 3 ? 1 - Math.max(0, u - 0.7) * 3 : 1;
  ctx.font = `400 ${s}px ${FONT}`; ctx.lineWidth = s * 0.1; ctx.strokeStyle = INK; ctx.lineJoin = 'round';
  ctx.strokeText(label, W / 2, H * 0.5); ctx.fillStyle = step < 3 ? '#fff' : '#ffe066'; ctx.fillText(label, W / 2, H * 0.5); ctx.restore();
}
function draw() {
  const W = ui.stage.width, H = ui.stage.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H);
  if (state.mode === 'gallery') { drawGallery(ctx, W, H, galleryPage, fx.t); return; }
  ctx.save();
  const sh = Math.max(fx.trauma * fx.trauma, fx.rumble * fx.rumble);
  if (sh > 0 && !REDUCED) { const s = sh * H * 0.03; ctx.translate(Math.sin(fx.t * 70) * s, Math.cos(fx.t * 61) * s); }
  if (state.mode === 'menu' || state.mode === 'summary') { drawAttract(ctx, W, H, fx.t, fx.dt || 0, COL); drawFx(); ctx.restore(); return; }
  const playing = ['ready', 'play', 'ending'].includes(state.mode);
  if (state.mode === 'calib') { drawGuide(); for (let i = 0; i < state.nPlayers; i++) drawPlayer(tracker.lm[i], true); if (state.nPlayers === 2) drawDivider(); }
  else if (playing) {
    if (!state.camOn || state.source !== 'pose') drawRoom(ctx, W, H);
    drawWalls(); if (!camLike()) drawActors(fx.dt || 0);
    if (state.nPlayers === 2) drawDivider();
    for (let i = 0; i < state.nPlayers; i++) drawPlayer(tracker.lm[i], state.pmatching[i]);
    if (state.mode === 'ready') drawReady();
  }
  drawFx(); ctx.restore();
  if (fx.flash > 0) { ctx.fillStyle = `rgba(${fx.flashCol},${Math.min(0.4, fx.flash).toFixed(3)})`; ctx.fillRect(0, 0, W, H); }
}

// ------------------------------------------------------------------ loop
let last = performance.now();
function frame(now) {
  const dt = Math.max(0, Math.min(0.1, (now - last) / 1000)); last = now; lastNow = now;
  if (camLike()) readPose(now);
  updateFx(dt);
  if (held) { draw(); requestAnimationFrame(frame); return; }
  if (state.mode === 'calib') updateCalib(dt, now);
  else if (state.mode === 'ready') updateReady(now);
  else if (state.mode === 'ending' && now > endAt) endRound();
  if (state.mode === 'play') { if (fx.freeze > 0) fx.freeze -= dt; else updatePlay(dt, now); }
  draw();
  requestAnimationFrame(frame);
}
function updateReady(now) {
  const el = (now - readyAt) / 1000, step = Math.min(3, Math.floor(el / 0.8));
  if (step !== readyStep) { readyStep = step; if (step < 3) sfx.tick(3 - step); else sfx.go(); }
  ui.hint.textContent = step < 3 ? (state.nPlayers === 2 ? 'Berdiri berdampingan. Bentuk lubang dinding masing-masing!' : 'Bentuk lubang di dinding dengan badanmu!') : '';
  if (el >= READY_SEC) { state.mode = 'play'; ui.hint.textContent = ''; }
}
const simulate = () => { if (state.mode === 'play' && !camLike()) simUntil = performance.now() + 450; };
function scoreFor(i, pose, now) {
  if (!camLike()) return now < simUntil ? 95 : 0;
  const lm = tracker.lm[i];
  if (!lm) return 0;
  const m = matchPose(pose, lm, { tolScale: state.cfg.tolScale, aspect: ui.video.videoWidth ? ui.video.videoWidth / ui.video.videoHeight : ASPECT });
  return m.unseen ? 0 : m.score;
}
function updatePlay(dt, now) {
  const n = state.nPlayers, thr = MATCH[state.variant];
  let hint = '';
  state.paused = false;
  if (n === 2 && camLike() && tracker.count(now) < 2) { state.paused = true; hint = 'Butuh 2 orang: berdiri berdampingan'; }
  else if (n === 1 && camLike() && !tracker.visible(0, now)) hint = 'Aku belum melihat badanmu. Mundur sedikit ya.';
  if (!hint && !camLike()) hint = 'Tekan Spasi atau ketuk layar saat dinding sampai';
  if (!hint) hint = lightHint();
  if (ui.hint.textContent !== hint) ui.hint.textContent = hint;
  if (state.paused) { state.pmatching = [false, false]; return; }
  state.rt += dt;
  for (const w of state.walls) if (!w.spawned && state.rt >= w.spawnAt) { w.spawned = true; sfx.approach(Math.min(3, state.cfg.travel)); }
  const w = activeWall();
  if (!w) return;
  const t = Math.min(state.rt, w.arriveAt);
  for (let i = 0; i < n; i++) {
    const sc = scoreFor(i, w.poses[i], now);
    state.pmatch[i] = sc; state.pmatching[i] = sc >= thr;
    pushHist(w.hist[i], t, sc);
    if (sc >= thr) { if (w.streak[i] === null) w.streak[i] = t; } else w.streak[i] = null;
  }
  const p = progress(w);
  fx.rumble = REDUCED ? 0 : 0.18 * Math.max(0, (p - 0.55) / 0.45);
  if (state.rt >= w.arriveAt) { fx.rumble = 0; resolveActive(w); }
}
function updateCalib(dt, now) {
  ui.calibLight.textContent = lightHint();
  let c;
  if (state.nPlayers === 2) c = calibCheck2([tracker.lm[0], tracker.lm[1]]); else c = calibCheck(tracker.lm[0]);
  ui.calibHint.textContent = state.source === 'pose' || injected ? c.hint : 'Tanpa kamera';
  calibHold = c.ok ? calibHold + dt : 0;
  if (calibHold > 1.2) { calibHold = 0; newGame(1); }
}

// ------------------------------------------------------------------ mulai
async function begin(variant, wantCam, n = 1) {
  state.variant = variant; state.nPlayers = n; state.source = 'demo'; tracker.setPlayers(n); state.pmatching = [false, false];
  if (wantCam) {
    if (camSession.live) { try { await loadModel(n); state.source = 'pose'; } catch (_) { ui.menuMsg.textContent = 'Model gerakan gagal dimuat. Cek internet lalu coba lagi.'; return; } }
    else {
      ui.menu.hidden = true;
      const r = await askCamera({ session: camSession, afterOpen: async () => { await loadModel(n); onStream(camSession.stream); } });
      if (r === 'ok') state.source = 'pose'; else { ui.menu.hidden = false; ui.menuMsg.textContent = 'Main tanpa kamera: ketuk layar atau tombol Cocok! untuk mencocokkan pose.'; }
    }
  }
  if (state.source === 'pose') { state.mode = 'calib'; calibHold = 0; ui.calibTitle.textContent = n === 2 ? 'Berdiri berdampingan di depan kamera' : 'Berdiri di depan kamera'; showScreen('calib'); }
  else newGame(1);
}
// jeda: tombol, Esc/P, atau tab disembunyikan
let held = false, heldAt = 0;
function setPause(on, note = '') {
  if (on === held || (on && !['ready', 'play'].includes(state.mode))) return;
  held = on; $('pause').hidden = !on; $('pause-note').textContent = note;
  if (on) { heldAt = performance.now(); $('pause-go').focus(); } else readyAt += performance.now() - heldAt;
}
$('btn-pause').onclick = () => { sfx.tap(); setPause(true); }; $('pause-go').onclick = () => setPause(false);
$('pause-again').onclick = () => { setPause(false); newGame(1); }; $('pause-menu').onclick = () => { setPause(false); $('sum-menu').onclick(); };
addEventListener('keydown', (e) => { if (!e.repeat && (e.key === 'Escape' || e.key.toLowerCase() === 'p')) setPause(!held); });
document.addEventListener('visibilitychange', () => { if (document.hidden) setPause(true, 'Game berhenti saat tab ditinggalkan.'); });
$('go-1p').onclick = () => { sfx.tap(); begin('klasik', true, 1); };
$('go-2p').onclick = () => { sfx.tap(); begin('klasik', true, 2); };
$('go-senam').onclick = () => { sfx.tap(); begin('senam', true, 1); };
$('go-demo').onclick = () => { sfx.tap(); begin('klasik', false, 1); };
$('calib-skip').onclick = () => newGame(1);
$('sum-next').onclick = () => newGame(state.level + 1, true);
$('sum-again').onclick = () => newGame(1);
$('sum-menu').onclick = () => { state.mode = 'menu'; state.walls = []; showScreen('menu'); };
ui.btnSkip.onclick = () => (camLike() ? debugApi.skipWall() : simulate());
ui.stage.addEventListener('pointerdown', simulate);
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
  if ((e.key === ' ' || e.key === 'Enter') && state.mode === 'play') { e.preventDefault(); simulate(); }
  if (e.key.toLowerCase() === 'm') ui.btnMute.click();
});

/** Debug: pastikan dinding berikutnya sudah muncul (maju-cepat melewati jeda). */
function ensureWall() { const w = nextWall(); if (!w) return null; if (!w.spawned) { state.rt = Math.max(state.rt, w.spawnAt); w.spawned = true; } return w; }
const debugApi = {
  state, fx, POSES, matchPose, measure, synthLandmarks, tracker,
  /** landmark satu orang (1P) atau daftar orang [kiri, kanan] (2P). null = lepas. */
  injectPose(x) { injected = !x ? null : Array.isArray(x[0]) ? x : [x]; if (!x) tracker.reset(); },
  start(variant = 'klasik', n = 1, level = 1) { state.variant = variant; state.nPlayers = n; state.source = 'demo'; tracker.setPlayers(n); newGame(level); },
  skipWall() { const w = ensureWall(); if (state.mode === 'play' && w) resolveActive(w, 'ok'); },
  failWall() { const w = ensureWall(); if (state.mode === 'play' && w) resolveActive(w, 'miss'); },
  nearWall(sec = 0.7) { const w = ensureWall(); if (w) state.rt = Math.max(state.rt, w.arriveAt - sec); },
  finish() { while (state.mode === 'play' && ensureWall()) resolveActive(ensureWall(), 'ok'); },
  async cam() { await camSession.open(); onStream(camSession.stream); },
  calib(n = 1) { ui.calibTitle.textContent = n === 2 ? 'Berdiri berdampingan di depan kamera' : 'Berdiri di depan kamera'; state.variant = 'klasik'; state.nPlayers = n; state.source = 'pose'; tracker.setPlayers(n); state.mode = 'calib'; calibHold = 0; showScreen('calib'); },
  gallery(p = 0) { galleryPage = p; state.mode = 'gallery'; for (const k of ['menu', 'calib', 'summary']) ui[k].hidden = true; ui.hud.hidden = true; },
  get holePoses() { const w = nextWall(); return w ? w.poses : null; },
  get wall() { return activeWall() || null; },
};
if (DEBUG) {
  window.__game = debugApi;
  if (QS.has('gallery')) debugApi.gallery(+QS.get('gallery') || 0);
}
requestAnimationFrame(frame);
