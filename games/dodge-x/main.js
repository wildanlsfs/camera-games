import { CAM_VIDEO, lowLightTune, LightMeter, DARK_HINT_ID, DIM_HINT_ID } from './cam-light.js';
import { synthLandmarks, poseById, calibCheck, ASPECT as _A } from './pose-lib.js';
import { SlotTracker, torsoColor, calibCheck2 } from './players.js';
import { sfx, isMuted, setMuted } from './audio.js';
import { CameraSession, askCamera } from './cam-access.js';
import { drawLab, drawDummy, drawBar, drawAttract, INK } from './scene.js';
import { ASPECT, START_POINTS, MAX_ROUND, VIS_MIN, BONES, Machine, placeXs, bodyPoints, hitTest, scoreRound, winner, toGame, hitRadius, makeRng } from './dodge-logic.js';

const $ = (id) => document.getElementById(id);
const QS = new URLSearchParams(location.search);
const DEBUG = QS.has('debug'), SPEED = +QS.get('speed') || 1;
const rng = QS.has('seed') ? makeRng(+QS.get('seed')) : Math.random;
const SHOW_SKELETON = new URLSearchParams(location.search).has('skeleton'); // ?skeleton untuk debugging
const COL = { bg: '#17262f', x: '#ff4a4a', ok: '#2fbf71', gold: '#ffc72c', p: ['#2b8fe8', '#f2742b'], pd: ['#165a9c', '#a8430f'] };
const FONT = "'Lilita One','Trebuchet MS',system-ui,sans-serif";
const stage = $('stage'), g = stage.getContext('2d'), video = $('video');
const ui = { menu: $('menu'), calib: $('calib'), summary: $('summary'), pause: $('btn-pause'), hint: $('calib-hint'), light: $('calib-light'), title: $('calib-title'), mute: $('btn-mute') };

const S = { mode: 'menu', n: 1, source: 'demo', camOn: false, players: [], xs: [[], []], res: [null, null], snapLm: [null, null], clock: 0, flash: 0, parts: [], floats: [], resultApplied: false, lastSec: -1 };
let m = new Machine(1), landmarker = null, meter = null, injected = null, lastVideoTime = -1, lastTs = 0, calibHold = 0;
const tracker = new SlotTracker(1);
const best = () => +(localStorage.getItem('dodgex:best') || 0);

// ------------------------------------------------------------------ layout
let W = 0, H = 0, sc = 1, ox = 0, oy = 0;
function resize() {
  const dpr = Math.min(2, devicePixelRatio || 1), vv = window.visualViewport, vw = Math.round((vv && vv.width) || innerWidth), vh = Math.round((vv && vv.height) || innerHeight);
  stage.style.height = vh + 'px'; stage.style.width = vw + 'px';
  W = stage.width = Math.round(vw * dpr); H = stage.height = Math.round(vh * dpr);
  sc = Math.min(W / ASPECT, H); ox = (W - ASPECT * sc) / 2; oy = (H - sc) / 2;
}
addEventListener('resize', resize); addEventListener('orientationchange', () => setTimeout(resize, 200));
if (window.visualViewport) visualViewport.addEventListener('resize', resize);
resize();
const zoneOf = () => ({ x0: 0, x1: ASPECT }); // tanpa batas: semua pemain boleh berada di mana saja

// ------------------------------------------------------------------ kamera + pose
const cam = new CameraSession(video, { onLost: () => { S.camOn = false; } });
cam.bindLifecycle();
function onStream(stream) {
  lowLightTune(stream.getVideoTracks()[0]).catch(() => {});
  meter = new LightMeter(video); S.camOn = true;
}
const poseSrc = document.createElement('canvas'), poseCtx = poseSrc.getContext('2d');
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
function poseFrame() {
  const w = S.n === 2 ? 480 : 320, h = Math.round((w * (video.videoHeight || 480)) / (video.videoWidth || 640));
  if (poseSrc.width !== w || poseSrc.height !== h) { poseSrc.width = w; poseSrc.height = h; }
  const gain = meter ? meter.gain : 1;
  if ('filter' in poseCtx) poseCtx.filter = gain > 1.06 ? `brightness(${gain.toFixed(2)}) contrast(1.08)` : 'none';
  poseCtx.drawImage(video, 0, 0, w, h);
  return poseSrc;
}
// boneka mode tanpa kamera: mouse/sentuh (x = posisi, y = pose), keyboard
const pup = [{ cx: ASPECT * (S.n === 2 ? 0.25 : 0.5), pose: 0 }, { cx: ASPECT * 0.75, pose: 0 }], keys = new Set();
addEventListener('keydown', (e) => { keys.add(e.key.toLowerCase()); if (e.key.toLowerCase() === 'm') ui.mute.click(); });
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
function pointer(e) {
  if (S.source !== 'demo') return;
  const x = ((e.clientX * (W / innerWidth)) - ox) / sc, y = ((e.clientY * (H / innerHeight)) - oy) / sc;
  const i = S.n === 2 ? (Math.abs(x - pup[0].cx) <= Math.abs(x - pup[1].cx) ? 0 : 1) : 0, z = zoneOf(i);
  pup[i].cx = Math.max(z.x0 + 0.18, Math.min(z.x1 - 0.18, x));
  pup[i].pose = y < 0.3 ? 1 : y > 0.88 ? 2 : 0; // atas = tangan naik, bawah = jongkok
}
stage.addEventListener('pointermove', pointer); stage.addEventListener('pointerdown', pointer);
function puppetLm(i) {
  const p = pup[i], z = zoneOf(i);
  const k = i === 0 ? { l: S.n === 2 ? 'a' : 'arrowleft', r: S.n === 2 ? 'd' : 'arrowright', u: S.n === 2 ? 'w' : 'arrowup', d: S.n === 2 ? 's' : 'arrowdown' } : { l: 'arrowleft', r: 'arrowright', u: 'arrowup', d: 'arrowdown' };
  if (keys.has(k.l)) p.cx -= 0.02; if (keys.has(k.r)) p.cx += 0.02;
  p.cx = Math.max(z.x0 + 0.18, Math.min(z.x1 - 0.18, p.cx));
  const mode = keys.has(k.u) || (i === 0 && keys.has(' ')) ? 1 : keys.has(k.d) || keys.has('c') ? 2 : p.pose;
  if (mode === 1) return synthLandmarks(poseById('tangan-atas'), { cx: p.cx, cy: 0.52, scale: 0.9 });
  if (mode === 2) return synthLandmarks(poseById('jongkok'), { cx: p.cx, cy: 0.66, scale: 0.7 });
  return synthLandmarks({ ang: {} }, { cx: p.cx, cy: 0.52, scale: 0.9 });
}
function readPose(now) {
  if (meter) meter.sample(now);
  if (injected) { tracker.update(injected, now / 1000, 1); return; }
  if (S.source === 'demo') { tracker.update(Array.from({ length: S.n }, (_, i) => puppetLm(i)), now / 1000, 1); return; }
  if (!landmarker || video.readyState < 2 || video.currentTime === lastVideoTime) { tracker.expire(now / 1000); return; }
  lastVideoTime = video.currentTime; lastTs = Math.max(now, lastTs + 1);
  let res; try { res = landmarker.detectForVideo(poseFrame(), lastTs); } catch (_) { return; }
  const people = (res && res.landmarks) || [];
  const feats = S.n === 2 ? people.map((lm) => torsoColor(poseCtx, lm, poseSrc.width, poseSrc.height)) : null;
  tracker.update(people, now / 1000, 0.6, feats);
}
window.__injectPose = (x) => { injected = !x ? null : Array.isArray(x[0]) ? x : [x]; if (!x) tracker.reset(); };

// ------------------------------------------------------------------ alur game
function show(name) { for (const k of ['menu', 'calib', 'summary']) ui[k].hidden = k !== name; ui.mute.hidden = ui.pause.hidden = name !== 'play'; $('rotate-hint').hidden = !(name === 'calib' || name === 'play'); }
function begin(n, camera) {
  S.n = n; S.source = camera ? 'pose' : 'demo'; tracker.setPlayers(n); m = new Machine(n);
  pup[0].cx = ASPECT * (n === 2 ? 0.25 : 0.5); pup[1].cx = ASPECT * 0.75;
  if (!camera) return startGame();
  const go = () => { S.mode = 'calib'; calibHold = 0; ui.title.textContent = n === 2 ? 'Mundur sampai kalian berdua terlihat seluruh badan' : 'Mundur sampai seluruh badan terlihat'; show('calib'); };
  if (cam.live) { loadModel(n).then(go).catch(() => { S.mode = 'menu'; show('menu'); }); return; }
  S.mode = 'menu'; ui.menu.hidden = true;
  askCamera({ session: cam, afterOpen: async () => { await loadModel(n); onStream(cam.stream); } }).then((r) => {
    if (r === 'ok') { S.mode = 'calib'; calibHold = 0; ui.title.textContent = n === 2 ? 'Mundur sampai kalian berdua terlihat seluruh badan' : 'Mundur sampai seluruh badan terlihat'; show('calib'); }
    else { S.n = 1; S.source = 'demo'; tracker.setPlayers(1); m = new Machine(1); pup[0].cx = ASPECT * 0.5; startGame(); }
  });
}
function startGame() {
  S.players = Array.from({ length: S.n }, () => ({ points: START_POINTS, alive: true, passed: 0 }));
  S.parts = []; S.floats = []; m = new Machine(S.n);
  m.afterResult = () => m.finishResult(S.players.every((p) => !p.alive));
  m.start(); setupRound(); S.mode = 'play'; show('play');
}
function setupRound() {
  S.res = [null, null]; S.resultApplied = false; S.snapLm = [null, null]; S.lastSec = -1;
  for (let i = 0; i < 2; i++) {
    S.xs[i] = i < S.n && S.players[i].alive ? placeXs({ count: m.cfg.count, r: m.cfg.r, zone: zoneOf(i), rng, avoid: i === 1 ? S.xs[0] : [] }).map((x) => ({ ...x, state: 'idle' })) : [];
  }
}
let snap = null;
function freeze(now) {
  snap = snap || document.createElement('canvas'); snap.width = W; snap.height = H;
  drawBg(snap.getContext('2d'));
  const lms = tracker.lm.slice(0, S.n);
  for (let i = 0; i < S.n; i++) {
    S.snapLm[i] = lms[i] && tracker.visible(i, now / 1000) ? lms[i].map((p) => ({ ...p })) : null;
    if (!S.players[i].alive) { S.res[i] = null; continue; }
    const pts = S.snapLm[i] ? bodyPoints(S.snapLm[i]) : [], hits = hitTest(pts, S.xs[i]);
    S.res[i] = { hits, visible: !!S.snapLm[i], touched: hits.filter((h) => h.hit).length };
  }
  S.flash = 1; sfx.shutter(); sfx.scan();
}
function applyResult() {
  let anyHit = false, anyPass = false;
  for (let i = 0; i < S.n; i++) {
    const r = S.res[i]; if (!r) continue;
    const out = scoreRound(S.players[i], r.touched, r.visible); r.out = out;
    r.hits.forEach((h, k) => { S.xs[i][k].state = h.hit ? 'hit' : 'safe'; S.xs[i][k].t = S.clock; });
    const z = zoneOf(i), cx = (z.x0 + z.x1) / 2, fx = S.n === 2 ? (i === 0 ? 0.62 : 1.16) : 0.72;
    S.floats.push({ x: fx, y: 0.056, t: S.clock, text: out.passed ? `+${out.bonus}` : r.visible ? `-${out.penalty}` : 'Hilang! -10', color: out.passed ? COL.ok : COL.x });
    if (out.passed) { anyPass = true; for (let k = 0; k < 40; k++) S.parts.push({ x: cx + (Math.random() - 0.5) * 0.4, y: 0.2, vx: (Math.random() - 0.5) * 0.9, vy: -Math.random() * 0.6, c: [COL.ok, COL.gold, COL.p[0], COL.p[1], '#fff'][k % 5], t: S.clock }); } else anyHit = true;
  }
  anyHit ? sfx.hit() : null; anyPass ? sfx.pass() : null; S.resultApplied = true;
}
function endGame() {
  S.mode = 'summary';
  const total = S.players.map((p) => p.points), top = Math.max(...total), isBest = S.n === 1 && top > best();
  if (isBest) localStorage.setItem('dodgex:best', top);
  const w = winner(S.players);
  $('sum-title').textContent = S.n === 2 ? (w < 0 ? 'Seri!' : `Pemain ${w + 1} menang!`) : m.overReason === 'habis' ? 'Poin habis!' : 'Kamu tamat 10 babak!';
  $('sum-stats').innerHTML = S.players.map((p, i) => `<div class="p${i + 1} ${w === i ? 'win' : ''}"><small>${S.n === 2 ? 'Pemain ' + (i + 1) : 'Poin akhir'}</small><b>${p.points}</b><em>Lolos ${p.passed} babak</em></div>`).join('') + `<div><small>Babak</small><b>${m.round}/${MAX_ROUND}</b></div>` + (S.n === 1 ? `<div><small>Rekor</small><b>${best()}</b></div>` : '');
  $('sum-note').textContent = isBest ? 'Rekor baru!' : m.overReason === 'habis' ? 'Coba lagi, pasti bisa!' : 'Hebat!';
  (S.n === 2 || m.overReason === 'selesai' ? sfx.win : sfx.over)(); show('summary'); $('best').textContent = best();
}
$('go-1p').onclick = () => { sfx.tap(); begin(1, true); };
$('go-2p').onclick = () => { sfx.tap(); begin(2, true); };
$('go-demo').onclick = () => { sfx.tap(); begin(1, false); };
$('calib-skip').onclick = () => startGame();
$('sum-again').onclick = () => (S.source === 'pose' ? (S.mode = 'calib', calibHold = 0, show('calib')) : startGame());
$('sum-menu').onclick = () => { S.mode = 'menu'; show('menu'); };
// jeda: tombol, Esc/P, atau tab disembunyikan
S.paused = false;
function setPause(on, note = '') { if (on && S.mode !== 'play') return; S.paused = on; $('pause').hidden = !on; $('pause-note').textContent = note; if (on) $('pause-go').focus(); }
ui.pause.onclick = () => { sfx.tap(); setPause(true); }; $('pause-go').onclick = () => setPause(false);
$('pause-again').onclick = () => { setPause(false); startGame(); }; $('pause-menu').onclick = () => { setPause(false); S.mode = 'menu'; show('menu'); };
addEventListener('keydown', (e) => { if (!e.repeat && (e.key === 'Escape' || e.key.toLowerCase() === 'p')) setPause(!S.paused); });
document.addEventListener('visibilitychange', () => { if (document.hidden) setPause(true, 'Game berhenti saat tab ditinggalkan.'); });
const ON = '<svg viewBox="0 0 24 24"><path d="M3 9v6h4l5 4V5L7 9H3Zm13.5 3a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4Z"/></svg>', OFF = '<svg viewBox="0 0 24 24"><path d="M3 9v6h4l5 4V5L7 9H3Zm12.6 1.4 1.4-1.4 2 2 2-2 1.4 1.4-2 2 2 2-1.4 1.4-2-2-2 2-1.4-1.4 2-2-2-2Z"/></svg>';
const paintMute = () => (ui.mute.innerHTML = isMuted() ? OFF : ON);
ui.mute.onclick = () => { setMuted(!isMuted()); paintMute(); }; paintMute(); $('best').textContent = best();

// ------------------------------------------------------------------ gambar
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const backOut = (t) => { const c = 1.9; t = clamp(t) - 1; return 1 + (c + 1) * t ** 3 + c * t ** 2; };
function drawBg(c) {
  const live = S.source === 'pose' && S.camOn && video.readyState >= 2;
  if (!live) { drawLab(c, W, H, (oy + 0.93 * sc) / H); return; }
  c.save(); c.fillStyle = COL.bg; c.fillRect(0, 0, W, H);
  c.translate(ox, oy); c.scale(sc, sc);
  if (S.source === 'pose' && S.camOn && video.readyState >= 2) {
    c.save(); c.translate(ASPECT, 0); c.scale(-1, 1); c.filter = 'brightness(.9)'; c.drawImage(video, 0, 0, ASPECT, 1); c.restore();
  }
  c.restore();
}
function drawSkeleton(c, lm, color, hot) {
  if (!lm) return;
  const P = (i) => (lm[i] && (lm[i].visibility ?? 1) >= VIS_MIN ? toGame(lm[i]) : null);
  c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
  for (const [w, col] of [[0.03, 'rgba(10,12,30,.75)'], [0.018, color]]) {
    c.strokeStyle = col; c.lineWidth = w;
    for (const [a, b] of BONES) { const p = P(a), q = P(b); if (p && q) { c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(q.x, q.y); c.stroke(); } }
  }
  const h = P(0);
  if (h) { c.beginPath(); c.arc(h.x, h.y, 0.045, 0, 7); c.fillStyle = 'rgba(10,12,30,.6)'; c.fill(); c.lineWidth = 0.014; c.strokeStyle = color; c.stroke(); }
  for (const i of [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) { const p = P(i); if (p) { c.beginPath(); c.arc(p.x, p.y, 0.014, 0, 7); c.fillStyle = '#fff'; c.fill(); } }
  c.restore();
}
/** Penanda kecil di atas kepala: nomor + warna pemain (bukan skeleton). Menunjukkan X mana yang milik siapa. */
function drawTag(c, lm, i) {
  if (!lm || !lm[0] || (lm[0].visibility ?? 1) < VIS_MIN) return;
  const h = toGame(lm[0]), y = Math.max(0.19, h.y - 0.1), col = COL.p[i];
  c.save(); c.fillStyle = col; c.strokeStyle = '#fff'; c.lineWidth = 0.005;
  c.beginPath(); c.arc(h.x, y, 0.032, 0, 7); c.fill(); c.stroke();
  c.beginPath(); c.moveTo(h.x - 0.012, y + 0.028); c.lineTo(h.x + 0.012, y + 0.028); c.lineTo(h.x, y + 0.046); c.closePath(); c.fill();
  c.fillStyle = '#fff'; c.font = `400 0.04px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(i + 1), h.x, y + 0.003);
  c.restore();
}
function drawX(c, x, k, now, owner = -1) {
  const age = S.clock - (x.t ?? 0), pop = backOut((S.phaseT - k * 0.12) / 0.45);
  let a = x.r * 0.72, sx = 1, col = owner >= 0 ? COL.p[owner] : COL.x, glow = 18;
  const base = col;
  const warn = m.phase === 'count' && m.left <= 3 && x.state === 'idle', pulse = 1 + Math.sin(S.clock * (warn ? 16 : 5)) * (warn ? 0.07 : 0.03);
  if (m.phase === 'intro') sx = Math.max(0.001, pop); else if (x.state === 'idle') sx = pulse;
  if (x.state === 'hit') { sx = 1 + Math.max(0, 0.25 - age) * 1.4; col = age < 0.6 && Math.floor(age * 8) % 2 ? '#ff7a93' : COL.x; glow = 30; }
  if (x.state === 'safe') { col = COL.ok; sx = 1 - clamp(age / 0.4) * 0.15; }
  c.save(); c.translate(x.x + (x.state === 'hit' && age < 0.4 ? Math.sin(age * 90) * 0.01 : 0), x.y); c.scale(sx, sx);
  if (m.phase === 'intro' || x.state === 'idle') { // lingkaran area sentuh
    c.beginPath(); c.arc(0, 0, hitRadius(x), 0, 7); c.setLineDash([0.02, 0.02]); c.lineWidth = 0.006; c.strokeStyle = warn ? 'rgba(255,210,63,.9)' : 'rgba(23,38,47,.45)'; c.stroke(); c.setLineDash([]);
    c.fillStyle = 'rgba(255,74,74,.16)'; c.fill();
  }
  if (warn || x.state === 'hit') { c.shadowColor = col; c.shadowBlur = glow * (sc / 800); }
  drawBar(c, a, x.r * 0.56, col, x.state === 'safe' ? '#1c7f49' : owner >= 0 && x.state === 'idle' ? COL.pd[owner] : '#b91f33', x.state !== 'safe'); c.shadowBlur = 0;
  if (x.state === 'hit') { c.strokeStyle = '#4a0a18'; c.lineWidth = 0.006; c.beginPath(); c.moveTo(-a * 0.2, -a * 0.9); c.lineTo(a * 0.1, -a * 0.3); c.lineTo(-a * 0.15, a * 0.1); c.lineTo(a * 0.2, a * 0.8); c.stroke(); }
  if (x.state === 'safe') { c.strokeStyle = '#fff'; c.lineWidth = x.r * 0.2; c.beginPath(); c.moveTo(-a * 0.5, 0); c.lineTo(-a * 0.1, a * 0.4); c.lineTo(a * 0.55, -a * 0.4); c.stroke(); }
  c.restore();
}
function chip(c, text, x, y, size, col = '#fff', bg = 'rgba(23,38,47,.92)', border = 'rgba(0,0,0,0)') {
  c.font = `400 ${size}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
  const w = c.measureText(text).width + size * 1.1, h = size * 1.7;
  c.fillStyle = bg; c.strokeStyle = border; c.lineWidth = 0.005; c.beginPath(); c.roundRect(x - w / 2, y - h / 2, w, h, h * 0.28); c.fill(); c.stroke();
  c.fillStyle = col; c.fillText(text, x, y + size * 0.05);
}
function drawHud(c) {
  const cfg = m.cfg; if (!cfg) return;
  const R = 0.05, cx = S.n === 1 ? 0.57 : ASPECT / 2, cy = 0.058, dur = m.phase === 'count' ? cfg.time : cfg.time, left = m.phase === 'count' ? m.left : m.phase === 'intro' ? cfg.time : 0;
  // bar waktu tipis di tepi atas
  c.fillStyle = 'rgba(23,38,47,.35)'; c.fillRect(0, 0, ASPECT, 0.008);
  const urgent = m.phase === 'count' && left <= 3; c.fillStyle = urgent ? COL.x : COL.gold; c.fillRect(0, 0, ASPECT * clamp(left / dur), 0.008);
  // timer melingkar
  c.beginPath(); c.arc(cx, cy, R, 0, 7); c.fillStyle = INK; c.fill(); c.lineWidth = 0.012; c.strokeStyle = 'rgba(255,255,255,.2)'; c.stroke();
  c.beginPath(); c.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(left / dur)); c.strokeStyle = urgent ? COL.x : COL.gold; c.stroke();
  c.font = `400 ${R * 1.15}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = urgent ? COL.x : '#fff';
  c.fillText(m.phase === 'count' || m.phase === 'intro' ? Math.ceil(left) : m.phase === 'freeze' ? '!' : 'OK', cx, cy + 0.003);
  // kartu poin
  for (let i = 0; i < S.n; i++) {
    const p = S.players[i], left0 = S.n === 2 ? (i === 0 ? 0.03 : ASPECT - 0.03 - 0.5) : 0.03, w = S.n === 2 ? 0.5 : 0.6, y = 0.015;
    c.fillStyle = 'rgba(23,38,47,.92)'; c.beginPath(); c.roundRect(left0, y, w * 0.78, 0.08, 0.018); c.fill(); if (S.n === 2) { c.fillStyle = COL.p[i]; c.beginPath(); c.roundRect(left0, y, 0.012, 0.08, [0.018, 0, 0, 0.018]); c.fill(); }
    c.textAlign = 'left'; c.fillStyle = S.n === 2 ? COL.p[i] : COL.gold; c.font = `400 0.03px ${FONT}`; c.fillText(S.n === 2 ? `P${i + 1}` : 'POIN', left0 + 0.02, y + 0.025);
    c.fillStyle = '#fff'; c.font = `400 0.05px ${FONT}`; c.fillText(p.points, left0 + 0.1, y + 0.036);
    c.fillStyle = 'rgba(255,255,255,.18)'; c.fillRect(left0 + 0.02, y + 0.06, w * 0.78 - 0.04, 0.008);
    c.fillStyle = p.points > 40 ? COL.ok : p.points > 20 ? COL.gold : COL.x; c.fillRect(left0 + 0.02, y + 0.06, (w * 0.78 - 0.04) * clamp(p.points / START_POINTS), 0.008);
  }
  if (S.n === 1) chip(c, `Babak ${m.round}/${MAX_ROUND}`, ASPECT - 0.2, 0.052, 0.032, COL.gold);
  else chip(c, `Babak ${m.round}/${MAX_ROUND}`, ASPECT / 2, 0.135, 0.024, COL.gold);
}
function render() {
  drawBg(g); g.save(); g.translate(ox, oy); g.scale(sc, sc);
  if (S.mode === 'menu' || S.mode === 'summary') { g.restore(); drawAttract(g, W, H, S.clock, S.dt || 0); return; }
  const frozen = ['freeze', 'result'].includes(m.phase) && snap;
  if (frozen && S.mode === 'play') { g.restore(); g.drawImage(snap, 0, 0); g.save(); g.translate(ox, oy); g.scale(sc, sc); }
  const lms = frozen ? S.snapLm : tracker.lm.slice(0, S.n);
  // Skeleton sengaja tidak digambar: pemain cukup melihat dirinya di kamera. (Pelacakan & uji sentuh tetap memakai landmark.)
  if (S.n === 2) for (let i = 0; i < 2; i++) { if (S.mode === 'play' && !S.players[i].alive) continue; drawTag(g, lms[i], i); }
  if (SHOW_SKELETON || S.source === 'demo') for (let i = 0; i < S.n; i++) { if (S.mode === 'play' && !S.players[i].alive) continue; if (!SHOW_SKELETON) drawDummy(g, lms[i], S.n === 2 ? COL.p[i] : '#f4a62a'); else drawSkeleton(g, lms[i], COL.p[i], false); }
  if (S.mode === 'calib') { g.restore(); return; }
  for (let i = 0; i < S.n; i++) S.xs[i].forEach((x, k) => drawX(g, x, k, 0, S.n === 2 ? i : -1));
  // titik yang kena + label bagian tubuh (label tidak tumpang-tindih dan tetap di dalam zona pemain)
  if (m.phase === 'result') for (let i = 0; i < S.n; i++) if (S.res[i]) {
    const z = zoneOf(i), placed = [];
    S.res[i].hits.forEach((h, k) => {
      if (!h.hit) return; const x = S.xs[i][k];
      for (const p of h.points.filter((_, j) => j % 3 === 0)) { g.beginPath(); g.arc(p.x, p.y, 0.012, 0, 7); g.fillStyle = COL.gold; g.fill(); g.lineWidth = 0.004; g.strokeStyle = COL.x; g.stroke(); }
      const text = 'Kena: ' + h.parts.slice(0, 3).join(', '), size = 0.024, w = text.length * size * 0.55 + size * 1.2, hh = size * 1.8;
      const cx = clamp(x.x, z.x0 + w / 2 + 0.01, z.x1 - w / 2 - 0.01);
      const cands = []; for (let q = 0; q < 12; q++) cands.push(x.y + x.r + 0.04 + q * hh * 1.1, x.y - x.r - 0.04 - q * hh * 1.1);
      const y = cands.find((yy) => yy > 0.2 && yy < 0.88 && !placed.some((b) => Math.abs(b.y - yy) < hh * 1.05 && Math.abs(b.x - cx) < (b.w + w) / 2)) ?? 0.9;
      placed.push({ x: cx, y, w }); chip(g, text, cx, y, size, '#fff', 'rgba(200,20,50,.92)');
    });
  }
  drawHud(g);
  // angka besar 3 detik terakhir
  if (m.phase === 'count' && m.left <= 3) { const n = Math.ceil(m.left), f = 1 - (m.left % 1 || 1); g.globalAlpha = 0.3 * (1 - f * 0.6); g.font = `400 ${0.55 - f * 0.1}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText(n, ASPECT / 2, 0.55); g.globalAlpha = 1; chip(g, 'Cepat cari posisi aman!', ASPECT / 2, 0.962, 0.03, COL.x, 'rgba(23,38,47,.92)', COL.x); }
  if (m.phase === 'intro') chip(g, `Babak ${m.round}: hindari ${S.xs.reduce((a, b) => a + b.length, 0) / S.n} X!`, ASPECT / 2, 0.962, 0.034, '#fff', 'rgba(23,38,47,.92)', COL.gold);
  if (m.phase === 'count' && m.left > 3) chip(g, S.source === 'demo' ? 'Geser mouse/jari atau panah: kiri-kanan, atas = angkat tangan, bawah = jongkok' : 'Cari posisi aman!', ASPECT / 2, 0.962, 0.033, COL.gold);
  if (m.phase === 'freeze') { const y = clamp(m.t / m.duration); g.fillStyle = 'rgba(61,220,132,.2)'; g.fillRect(0, 0, ASPECT, y); g.fillStyle = '#fff'; g.shadowColor = COL.ok; g.shadowBlur = 20; g.fillRect(0, y - 0.004, ASPECT, 0.008); g.shadowBlur = 0; chip(g, 'SCAN!', ASPECT / 2, 0.962, 0.036, COL.ok); }
  if (m.phase === 'result') { // banner hasil
    const tot = S.res.reduce((a, r) => a + (r ? r.touched : 0), 0), ok = S.res.every((r) => !r || r.touched === 0 && r.visible);
    chip(g, ok ? 'LOLOS! Keren!' : S.n === 1 ? `Kena ${tot} X!` : 'Ada yang kena!', ASPECT / 2, 0.962, 0.04, ok ? COL.ok : COL.x, 'rgba(23,38,47,.92)', ok ? COL.ok : COL.x);
  }
  for (const f of S.floats) { const a = S.clock - f.t; if (a > 1.8) continue; g.globalAlpha = 1 - clamp((a - 1.45) / 0.35); g.font = `400 0.07px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.strokeStyle = INK; g.lineWidth = 0.014; g.strokeText(f.text, f.x, f.y); g.fillStyle = f.color === COL.x ? '#ff5a78' : f.color; g.fillText(f.text, f.x, f.y); g.globalAlpha = 1; }
  for (const p of S.parts) { const a = S.clock - p.t; if (a > 2) continue; g.fillStyle = p.c; g.fillRect(p.x + p.vx * a, p.y + p.vy * a + 0.7 * a * a, 0.014, 0.014); }
  g.restore();
  if (S.flash > 0) { g.fillStyle = `rgba(255,255,255,${S.flash * 0.85})`; g.fillRect(0, 0, W, H); }
}
// ------------------------------------------------------------------ loop
let prev = performance.now();
function frame(now) {
  const dt = Math.max(0, Math.min(0.1, (now - prev) / 1000)) * SPEED; prev = now; S.dt = dt; S.clock += dt; S.flash = Math.max(0, S.flash - dt * 4);
  S.parts = S.parts.filter((p) => S.clock - p.t < 2); S.floats = S.floats.filter((f) => S.clock - f.t < 1.8);
  if (S.mode === 'calib' || S.mode === 'play') readPose(now);
  if (S.mode === 'calib') {
    const lms = tracker.lm.slice(0, S.n), ok = S.n === 2 ? calibCheck2(lms) : lms[0] ? calibCheck(lms[0]) : { ok: false, hint: 'Berdiri di depan kamera ya.' };
    let res = ok;
    if (ok.ok) for (const lm of lms) if (lm && (lm[0].visibility ?? 1) < VIS_MIN) res = { ok: false, hint: 'Kepalamu belum terlihat, mundur sedikit.' };
    if (S.n === 1 && !res.ok && res.code === 'center') res = { ok: true, hint: 'Pas! Tahan sebentar...' };
    ui.hint.textContent = res.hint; const lh = meter ? (meter.level === 'dark' ? DARK_HINT_ID : meter.level === 'dim' ? DIM_HINT_ID : '') : ''; ui.light.textContent = lh;
    calibHold = res.ok ? calibHold + dt : 0; if (calibHold > 1.2) startGame();
  }
  if (S.mode === 'play' && !S.paused) {
    S.phaseT = m.t;
    const ev = m.tick(dt);
    if (ev === 'intro') { setupRound(); S.xs.forEach((a) => a.forEach((_, k) => k < 9 && sfx.pop(k))); }
    if (ev === 'count') S.lastSec = -1;
    if (ev === 'freeze') freeze(now);
    if (ev === 'result') applyResult();
    if (ev === 'over') endGame();
    if (m.phase === 'count') { const s = Math.ceil(m.left); if (s <= 3 && s !== S.lastSec) { S.lastSec = s; sfx.tick(s); } }
    S.phaseT = m.phase === 'intro' ? m.t : 9;
  }
  render(); requestAnimationFrame(frame);
}
S.phaseT = 9;
requestAnimationFrame(frame);
if (DEBUG) {
  window.__game = { S, tracker, synthLandmarks, poseById, get m() { return m; }, get xs() { return S.xs; }, start(n = 1) { S.n = n; S.source = 'demo'; tracker.setPlayers(n); startGame(); }, calib(n = 1, camera = true) { S.n = n; S.source = camera ? 'pose' : 'demo'; tracker.setPlayers(n); m = new Machine(n); S.mode = 'calib'; calibHold = 0; show('calib'); }, showMenu() { S.mode = 'menu'; show('menu'); } };
}
