import { PEAKS, LEDGE, Climber, Puppet, handsFromPose, readyCheck, shoulderW, starsFor } from './climb-logic.js';
import { View, LOOK, KIT } from './scene.js';
import { sfx, isMuted, setMuted } from './audio.js';
import { CameraSession, askCamera } from './cam-access.js';
import { lowLightTune, LightMeter, brightFrame, DARK_HINT_ID, DIM_HINT_ID } from './cam-light.js';
import { SlotTracker } from './players.js';

const $ = (id) => document.getElementById(id), cv = $('game'), g = cv.getContext('2d'), video = $('cam'), mini = $('mini'), DEBUG = /[?&]debug/.test(location.search);
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('panjat:' + k)) ?? d; } catch (_) { return d; } }, set(k, v) { try { localStorage.setItem('panjat:' + k, JSON.stringify(v)); } catch (_) {} } };
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const S = { mode: 'menu', n: store.get('n', 1), peak: Math.min(PEAKS.length - 1, store.get('peak', 0)), src: 'key', P: [], t: 0, count: 0, clock: 0, arm: [1.6, 1.6], hold: [0, 0], lost: 0, back: 0, again: 0, armed: false, res: 1 };
const peak = () => PEAKS[S.peak], touch = matchMedia('(pointer:coarse)').matches;

// ---------------------------------------------------------------- layar
const SCR = ['menu', 'calib', 'pause', 'result'];
function show(id) {
  for (const s of SCR) $(s).hidden = s !== id;
  $('b-pause').hidden = S.mode !== 'play' && S.mode !== 'count'; mini.hidden = S.src !== 'cam' || !['play', 'count', 'result'].includes(S.mode);
  $('lean').hidden = !(S.mode === 'play' && S.src === 'key' && touch && S.n === 1);
  if (id) { const f = $(id).querySelector('.go:not([hidden])') || $(id).querySelector('button'); if (f) f.focus({ preventScroll: true }); } else if (document.activeElement) document.activeElement.blur();
}
const STAR = (on) => `<svg viewBox="0 0 24 24"><path d="M12 2l3 6.6 7 .8-5.200 4.800 1.400 7L12 17.700 5.800 21.200l1.400-7L2 9.400l7-.8z" fill="${on ? '#ffc83d' : '#e0d3ba'}" stroke="#241c2e" stroke-width="1.600" stroke-linejoin="round"/></svg>`;
const NOTE = { kapur: 'Pemanasan, tanpa rintangan', merah: 'Pegangan rapuh, batu jatuh', salju: 'Pegangan es, angin, batu', raksasa: 'Semua rintangan, sangat tinggi' };
function menuUI() {
  $('mode').querySelectorAll('button').forEach((b) => b.classList.toggle('on', +b.dataset.n === S.n));
  $('peaks').innerHTML = PEAKS.map((p, i) => { const r = store.get('rec:' + p.id, {}), L = LOOK[p.id], [h, s, l] = L.rock; const rec = r.time ? `${fmt(r.time)}<br>${r.stars} bintang` : r.best ? `${Math.floor(r.best)} m` : ''; return `<button data-i="${i}" class="${i === S.peak ? 'on' : ''}"><svg viewBox="0 0 26 22"><rect width="26" height="22" rx="4" fill="${L.sky[1]}"/><path d="M3 22L${13 - i} ${11 - i * 3}l5 6 6 ${5 + i * 3}z" fill="hsl(${h} ${s}% ${l - 12}%)"/></svg><span>${p.name}, ${p.h} m</span><small>${NOTE[p.id]}</small><em>${rec}</em></button>`; }).join('');
  $('how').textContent = S.n === 1 ? 'Raih pegangan, tarik tangan ke bawah, lalu raih lagi dengan tangan satunya. Tenaga pulih saat kedua tangan memegang.' : 'Berdiri bersebelahan. Yang lebih dulu sampai puncak menang. Jatuh berarti kembali ke pijakan terakhir.';
  demo();
}
function demo() { S.P = [mk(0)]; S.P[0].auto = 'R'; }
const mk = (slot) => ({ c: new Climber(peak(), { ropes: S.n === 2 ? 1e6 : 3 }), pup: new Puppet(), view: new View(peak(), slot), inp: { L: null, R: null }, msg: '', msgT: 0, auto: null, wait: 0, lowT: 0 });
function toMenu() { S.mode = 'menu'; cam.stop(); S.src = 'key'; menuUI(); show('menu'); }
function start() { S.P = Array.from({ length: S.n }, (_, i) => mk(i)); S.clock = 0; S.end = 0; S.rec = store.get('rec:' + peak().id, {}).best || 0; countdown(); }
function countdown() { S.mode = 'count'; S.count = 3; S.lost = 0; sfx.count(); show(null); }
function pause(lost = false) { if (S.mode !== 'play' && S.mode !== 'count') return; S.mode = 'pause'; S.isLost = lost; S.back = 0; $('p-title').textContent = lost ? 'Kamu keluar dari kamera' : 'Jeda'; $('p-text').textContent = lost ? 'Kembali berdiri di depan kamera, permainan lanjut sendiri.' : S.src === 'key' ? keyHelp() : ''; show('pause'); }
const keyHelp = () => (S.n === 2 ? 'Pemain 1: A dan D meraih, Q dan E menggeser badan. Pemain 2: panah kiri dan kanan meraih, koma dan titik menggeser badan.' : touch ? 'Ketuk pegangan untuk meraihnya. Tombol Geser untuk menghindari batu.' : 'Panah kiri dan kanan untuk meraih, A dan D untuk menggeser badan. Bisa juga klik pegangannya.');

// ---------------------------------------------------------------- kamera
let landmarker = null, lmN = 0, meter = null, lastV = -1, nextAt = 0, injected = null, aspect = 4 / 3; const tracker = new SlotTracker(1, 0.45);
const cam = new CameraSession(video, { onLost: () => pause(true) }); cam.bindLifecycle();
async function loadModel(n) {
  if (landmarker && lmN === n) return; const V = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14', v = await import(V), files = await v.FilesetResolver.forVisionTasks(V + '/wasm');
  const make = (delegate) => v.PoseLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task', delegate }, runningMode: 'VIDEO', numPoses: n });
  if (landmarker) landmarker.close(); landmarker = null; try { landmarker = await make('GPU'); } catch (_) { landmarker = await make('CPU'); } lmN = n;
}
function withCamera() {
  sfx.tap(); askCamera({ session: cam, afterOpen: async () => { await loadModel(S.n); lowLightTune(cam.stream.getVideoTracks()[0]).catch(() => {}); meter = new LightMeter(video); } }).then((r) => { if (r === 'ok') calib(); else { S.src = 'key'; start(); } });
}
function calib() { S.src = 'cam'; S.mode = 'calib'; S.P = Array.from({ length: S.n }, (_, i) => mk(i)); S.hold = [0, 0]; tracker.setPlayers(S.n); $('c-title').textContent = S.n === 2 ? 'Berdua, angkat kedua tangan' : 'Angkat kedua tangan'; $('c-hints').innerHTML = '<div></div>'.repeat(S.n); show('calib'); }
function detect(now) {
  if (S.src !== 'cam') return; const ts = now / 1000;
  if (injected) { tracker.update(injected, ts, 0.8); return; }
  if (meter) meter.sample(now);
  if (!landmarker || video.readyState < 2 || video.currentTime === lastV || now < nextAt) { tracker.expire(ts); return; }
  lastV = video.currentTime; aspect = video.videoWidth / video.videoHeight || aspect; const t0 = performance.now(); let r; try { r = landmarker.detectForVideo(brightFrame(video, meter ? meter.gain : 1), now); } catch (_) { return; }
  const cost = performance.now() - t0; nextAt = now + cost * 1.4; tracker.update(r.landmarks, ts, 0.7);
}
const seen = (i, now) => tracker.visible(i, now / 1000);
function camInput(i, now, dt) {
  const lm = seen(i, now) ? tracker.lm[i] : null, p = S.P[i]; if (!lm) { p.inp.L = p.inp.R = null; return p.inp; }
  const sw = shoulderW(lm, aspect); p.sw = p.sw ? p.sw + (sw - p.sw) * (sw > p.sw ? 0.08 : 0.015) : sw; // bahu menyempit saat badan miring, jadi turunnya lambat
  const h = handsFromPose(lm, aspect, p.sw * S.arm[i]), k = Math.min(1, dt * 20); for (const s of ['L', 'R']) p.inp[s] = !h[s] ? null : p.inp[s] ? { x: p.inp[s].x + (h[s].x - p.inp[s].x) * k, y: p.inp[s].y + (h[s].y - p.inp[s].y) * k } : h[s]; return p.inp;
}
function drawCam(c2, w, h, now) {
  const x = c2.getContext('2d'); if (c2.width !== w || c2.height !== h) { c2.width = w; c2.height = h; } x.fillStyle = '#241c2e'; x.fillRect(0, 0, w, h); x.save(); x.translate(w, 0); x.scale(-1, 1); try { x.drawImage(video, 0, 0, w, h); } catch (_) {} x.restore();
  for (let i = 0; i < S.n; i++) if (seen(i, now)) { const lm = tracker.lm[i], q = (k) => [(1 - lm[k].x) * w, lm[k].y * h]; x.strokeStyle = x.fillStyle = KIT[i].main; x.lineWidth = w * 0.014; x.lineCap = 'round'; x.beginPath(); [15, 13, 11, 12, 14, 16].forEach((k) => x.lineTo(...q(k))); x.stroke(); for (const k of [15, 16]) { x.beginPath(); x.arc(...q(k), w * 0.026, 0, 7); x.fill(); } }
}

// ---------------------------------------------------------------- masukan tanpa kamera
function reach(i, s, id) { const p = S.P[i]; if (S.mode !== 'play' || S.src !== 'key' || !p) return; if (p.pup.reach(p.c, s, id)) return; const o = s === 'L' ? 'R' : 'L'; if (id == null || !p.pup.reach(p.c, o, id)) sfx.no(); }
const held = {}; const KEYS = () => (S.n === 2 ? { KeyA: [0, 'L'], KeyD: [0, 'R'], ArrowLeft: [1, 'L'], ArrowRight: [1, 'R'] } : { ArrowLeft: [0, 'L'], ArrowRight: [0, 'R'] });
function leanOf(i) { const d = (a, b) => (held[b] ? 1 : 0) - (held[a] ? 1 : 0); return S.n === 2 ? (i ? d('Comma', 'Period') : d('KeyQ', 'KeyE')) : d('KeyA', 'KeyD') || held.btn || 0; }
addEventListener('keydown', (e) => {
  held[e.code] = true; if (e.code === 'Escape' || e.code === 'KeyP') { if (S.mode === 'pause') resume(); else pause(); return; }
  if (S.mode === 'play') { const k = KEYS()[e.code]; if (k && !e.repeat) { e.preventDefault(); reach(...k); } return; }
  const dir = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.code]; if (!dir) return; // remote TV: pindah tombol terdekat ke arah itu
  const root = $('cam-gate') || SCR.map($).find((q) => !q.hidden); if (!root) return; const L = [...root.querySelectorAll('button,a')].filter((b) => b.offsetParent), a = document.activeElement; if (!L.length) return; e.preventDefault(); if (!L.includes(a)) return L[0].focus();
  const c = (b) => { const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, [ax, ay] = c(a); let best = null, bd = 1e9; for (const b of L) { const [x, y] = c(b), al = (x - ax) * dir[0] + (y - ay) * dir[1], of = Math.abs((x - ax) * dir[1]) + Math.abs((y - ay) * dir[0]); if (b !== a && al > 4 && al + of * (dir[1] ? 0.3 : 2) < bd) { bd = al + of * (dir[1] ? 0.3 : 2); best = b; } } if (best) { best.focus(); best.scrollIntoView({ block: 'nearest' }); }
});
addEventListener('keyup', (e) => { held[e.code] = false; }); addEventListener('blur', () => { for (const k in held) held[k] = 0; });
cv.addEventListener('pointerdown', (e) => {
  if (S.mode !== 'play' || S.src !== 'key') return; const k = cv.width / innerWidth, px = e.clientX * k, py = e.clientY * k, i = S.P.findIndex((p) => { const b = p.view.box; return b && px >= b.x && px < b.x + b.w && py >= b.y && py < b.y + b.h; }); if (i < 0) return;
  const c = S.P[i].c, w = S.P[i].view.toWorld(px, py); let best = null, bd = 0.7; for (const h of c.holds) { const d = Math.hypot(h.x - w.x, h.y - w.y); if (d < bd && c.usable(h)) { bd = d; best = h; } } if (!best) return;
  const free = c.grip.L == null ? 'L' : c.grip.R == null ? 'R' : null, near = best.x < c.x ? 'L' : 'R'; reach(i, c.grip.L == null && c.grip.R == null ? near : free || (c.anchor === 'L' ? 'R' : 'L'), best.id);
});
$('lean').querySelectorAll('button').forEach((b) => { b.onpointerdown = () => { held.btn = +b.dataset.l; }; b.onpointerup = b.onpointerleave = b.onpointercancel = () => { held.btn = 0; }; });

// ---------------------------------------------------------------- permainan
const say = (p, t, d = 2) => { p.msg = t; p.msgT = d; };
function events(p, evs) {
  const V = p.view, c = p.c, rock = `hsl(${V.L.rock[0]} ${V.L.rock[1]}% ${V.L.rock[2]}%)`, quiet = S.mode === 'menu', fx = quiet ? new Proxy({}, { get: () => () => {} }) : sfx;
  for (const e of evs) switch (e.type) {
    case 'grab': fx.grab(c.grabs); V.burst(e.hold.x, e.hold.y, 7, ['#fff', '#fff3d6', rock], 1.3, 0.4, 0.045); break;
    case 'crack': fx.crack(); say(p, 'Retak! Pindah tangan', 1.4); V.burst(e.hold.x, e.hold.y, 6, ['#8d6a4c', '#5b3d28'], 1, 0.5, 0.04, 0.5); break;
    case 'break': fx.crumble(); V.burst(e.hold.x, e.hold.y, 18, ['#8d6a4c', '#b98d62', '#5b3d28'], 1.8, 0.9, 0.08, 1); break;
    case 'rockWarn': fx.warn(); say(p, 'Batu jatuh! Geser badan', 1.5); break;
    case 'rockHit': fx.hit(); V.sh = 1; V.flash = 1; V.burst(c.x, c.y + 0.3, 16, [rock, '#fff'], 2.4, 0.7, 0.08, 1); break;
    case 'windWarn': fx.warn(); say(p, 'Angin datang! Pegang dengan dua tangan', 2.6); break;
    case 'wind': fx.wind(); break;
    case 'fall': fx.fall(); V.sh = 0.8; say(p, e.why === 'lelah' ? 'Tenagamu habis!' : 'Pegangannya lepas!', 1.8); break;
    case 'land': fx.land(); V.sh = 0.7; V.feet = null; V.burst(c.x, c.cp * LEDGE, 12, ['#fff', V.L.ledge], 1.6, 0.6, 0.07, 1); break;
    case 'ledge': fx.ledge(); say(p, `Pijakan ${e.n * LEDGE} m, aman` + (e.rope && S.n === 1 ? '. Tali +1' : ''), 1.8); V.burst(c.x, c.y, 22, ['#ffc83d', '#fff', KIT[V.slot].main], 2.6, 0.9, 0.06, 1.5); break;
    case 'top': fx.top(); V.burst(c.x, c.y + 0.6, 70, ['#ffc83d', '#ff7a2f', '#25b6a6', '#fff'], 4, 1.8, 0.08, 3); break;
  }
}
function tutor(p) { // petunjuk langsung, hanya muncul sampai gerakannya dikuasai
  const c = p.c, k = S.src === 'key'; if (c.cp > 0 || c.height > 4 || c.fall) return '';
  if (!c.grabs) return k ? (touch ? 'Ketuk pegangan yang ingin diraih' : S.n === 2 ? (p.view.slot ? 'Panah kiri / kanan untuk meraih' : 'A / D untuk meraih') : 'Tekan panah kanan untuk meraih') : 'Raih pegangan yang menyala';
  if (c.grabs < 2) return k ? 'Sekarang tangan satunya' : 'Tarik tangan itu ke bawah, raih dengan tangan lain'; if (c.grabs < 5) return 'Tenaga pulih saat dua tangan memegang'; return '';
}
function stepPlayer(p, i, dt, now) {
  const c = p.c; let inp; if (S.src === 'cam' && S.mode === 'play') inp = camInput(i, now, dt);
  else { if (p.auto) { const r = c.rocks[0]; p.pup.lean = r && !r.passed && Math.abs(r.x - c.x) < 1.3 ? (r.x >= c.x ? -1 : 1) : 0; if (!p.pup.goal && !p.pup.lean && (p.wait -= dt) < 0) { if (!p.pup.reach(c, p.auto)) p.pup.reach(c, p.auto === 'L' ? 'R' : 'L'); p.auto = p.auto === 'L' ? 'R' : 'L'; p.wait = 0.35; } } else p.pup.lean = leanOf(i); inp = p.pup.step(dt, c); }
  events(p, c.step(dt, inp)); if (c.stamina < 30 && !c.fall && !c.onLedge && S.mode === 'play') { if ((p.lowT -= dt) <= 0) { sfx.tired(); p.lowT = 0.55; } }
}
function finish() {
  S.mode = 'result'; S.again = 0; S.armed = false; const P = peak(), a = S.P[0].c, win = S.n === 2 ? S.P.findIndex((p) => p.c.done) : 0, row = (l, v) => `<div><span>${l}</span><b>${v}</b></div>`; let stars = 0;
  if (S.n === 1) {
    const r = store.get('rec:' + P.id, {}), nb = a.done ? !r.time || a.t < r.time : a.best > (r.best || 0); stars = a.done ? starsFor(P, a.t) : 0; const first = !r.best;
    store.set('rec:' + P.id, { best: Math.max(r.best || 0, a.done ? P.h : a.best), time: a.done ? Math.min(r.time || 1e9, a.t) : r.time, stars: Math.max(r.stars || 0, stars) });
    $('r-title').textContent = a.done ? 'Sampai puncak!' : 'Talinya habis'; $('r-stars').innerHTML = a.done ? [1, 2, 3].map((k) => STAR(k <= stars)).join('') : '';
    $('r-body').innerHTML = (a.done ? row('Waktu', fmt(a.t)) + (stars < 3 ? row('Bintang berikutnya', 'di bawah ' + fmt(P.par[2 - stars])) : '') : row('Tertinggi', `${Math.floor(a.best)} dari ${P.h} m`)) + row('Jatuh', a.falls + ' kali') + (nb && !first ? row('Rekor baru', a.done ? 'waktu tercepat' : 'tertinggi') : r.time ? row('Rekor', fmt(r.time)) : '');
  } else { $('r-title').textContent = `Pemain ${win + 1} menang!`; $('r-stars').innerHTML = ''; $('r-body').innerHTML = row('Waktu', fmt(S.clock)) + S.P.map((p, i) => row(`Pemain ${i + 1}`, p.c.done ? 'puncak' : `${Math.floor(p.c.height)} m, jatuh ${p.c.falls} kali`)).join(''); }
  $('b-next').hidden = S.peak >= PEAKS.length - 1 || (S.n === 1 && !a.done); $('r-hint').textContent = S.src === 'cam' ? 'Turunkan tangan, lalu angkat keduanya dan tahan untuk main lagi.' : ''; show('result');
}
function resume() {
  if (S.mode !== 'pause') return; sfx.tap(); if (S.src !== 'cam' || cam.live || injected) return countdown();
  if ($('cam-gate')) return; askCamera({ session: cam, note: 'Kameranya sempat mati, nyalakan lagi untuk melanjutkan.' }).then((r) => { if (S.mode !== 'pause') return; if (r !== 'ok') S.src = 'key'; else meter = new LightMeter(video); countdown(); });
}
const again = () => { sfx.tap(); start(); };

function update(dt, now) {
  S.t += dt; detect(now); const m = S.mode;
  if (m === 'menu') { const p = S.P[0]; stepPlayer(p, 0, dt, now); if (p.c.done || p.c.dead) { S.wait = (S.wait || 0) + dt; if (S.wait > 3) { S.wait = 0; demo(); } } }
  else if (m === 'calib') {
    drawCam($('c-view'), 640, Math.round(640 / aspect), now); let all = true; const lh = meter ? { dark: DARK_HINT_ID, dim: DIM_HINT_ID }[meter.level] || '' : ''; if ($('c-light').textContent !== lh) $('c-light').textContent = lh;
    for (let i = 0; i < S.n; i++) { const r = readyCheck(seen(i, now) ? tracker.lm[i] : null, aspect), el = $('c-hints').children[i], tx = (S.n === 2 ? `Pemain ${i + 1}: ` : '') + r.hint; if (el.textContent !== tx) el.textContent = tx; el.className = r.ok ? 'ok' : ''; S.hold[i] = r.ok ? S.hold[i] + dt : 0; if (r.ok) S.arm[i] = S.hold[i] < 0.1 ? r.k : S.arm[i] + (r.k - S.arm[i]) * 0.2; if (S.hold[i] < 0.9) all = false; }
    if (all) { sfx.go(); start(); }
  } else if (m === 'count') { const a = Math.ceil(S.count); S.count -= dt; if (S.count <= 0) { S.mode = 'play'; sfx.go(); show(null); } else if (Math.ceil(S.count) < a) sfx.count(); }
  else if (m === 'play') {
    S.clock += dt; const nst = Math.max(1, Math.ceil(dt / 0.02)); for (let k = 0; k < nst; k++) S.P.forEach((p, i) => stepPlayer(p, i, dt / nst, now));
    if (S.P.some((p) => p.c.done || p.c.dead)) { S.end += dt; for (const { c } of S.P) if (c.done) { const k = Math.min(1, dt * 5); c.grip = { L: null, R: null }; c.y += (peak().h + 0.3 + 1.25 - c.y) * k; c.off = { L: { x: -0.35, y: 0.85 }, R: { x: 0.35, y: 0.85 } }; } if (S.end > 1.6) finish(); }
    else if (S.src === 'cam') { let miss = false; for (let i = 0; i < S.n; i++) if (!seen(i, now)) miss = true; S.lost = miss ? S.lost + dt : 0; if (S.lost > 2.5) pause(true); }
  } else if (m === 'pause' && S.isLost && S.src === 'cam' && (cam.live || injected)) { let ok = true; for (let i = 0; i < S.n; i++) if (!seen(i, now)) ok = false; S.back = ok ? S.back + dt : 0; if (S.back > 1) resume(); }
  else if (m === 'result' && S.src === 'cam') { let up = false, down = true; for (let i = 0; i < S.n; i++) if (seen(i, now)) { const l = tracker.lm[i], u = l[15].y < l[11].y && l[16].y < l[12].y; if (u) { up = true; down = false; } } if (down) S.armed = true; S.again = up && S.armed ? S.again + dt : 0; $('b-again').firstElementChild.style.width = Math.min(100, (S.again / 1.5) * 100) + '%'; if (S.again > 1.5) again(); }
  for (const p of S.P) p.msgT -= dt;
}

// ---------------------------------------------------------------- gambar
const F = (px, w = 800) => `${w} ${px}px Figtree,system-ui,sans-serif`, D = (px) => `700 ${px}px 'Passion One',Figtree,sans-serif`;
function text(t, x, y, font, fill = '#fff', al = 'left') { g.font = font; g.textAlign = al; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = parseFloat(font.split(' ')[1]) * 0.2; g.strokeStyle = '#241c2e'; g.strokeText(t, x, y); g.fillStyle = fill; g.fillText(t, x, y); }
function pill(t, cx, cy, px, maxW, bg = '#fff6e4', fg = '#241c2e') { g.font = F(px); let w = g.measureText(t).width; if (w > maxW - px * 1.6) { px *= (maxW - px * 1.6) / w; g.font = F(px); w = g.measureText(t).width; } g.fillStyle = '#241c2e'; g.beginPath(); g.roundRect(cx - w / 2 - px * 0.95, cy - px * 1.1, w + px * 1.9, px * 2.2, px * 0.6); g.fill(); g.fillStyle = bg; g.beginPath(); g.roundRect(cx - w / 2 - px * 0.8, cy - px * 0.95, w + px * 1.6, px * 1.9, px * 0.5); g.fill(); g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, cx, cy + px * 0.05); }
function hud(p, i, b) {
  const c = p.c, u = Math.max(12, Math.min(b.w * 0.042, b.h * 0.038)) , P = peak(), x0 = b.x + u, top = b.y + u * 1.5;
  text(`${c.done ? P.h : Math.floor(c.height)} m`, x0, top + u * 0.4, D(u * 2.7)); if (S.n === 1) { text(fmt(c.t), x0, top + u * 2.4, F(u * 1.15)); for (let k = 0; k < Math.min(6, c.ropes); k++) { g.strokeStyle = '#241c2e'; g.lineWidth = u * 0.45; const rx = x0 + u * (0.55 + k * 1.4), ry = top + u * 4; g.beginPath(); g.arc(rx, ry, u * 0.42, 0, 7); g.stroke(); g.strokeStyle = '#ffe07a'; g.lineWidth = u * 0.22; g.stroke(); } } else text(`Pemain ${i + 1}`, x0, top + u * 2.4, F(u * 1.15), KIT[i].main);
  // lintasan ketinggian: posisi sendiri, lawan, dan rekor
  const tx = i ? b.x + b.w - u * 1.4 : x0 + u * 0.4, y1 = b.y + b.h - ($('lean').hidden ? u * 1.6 : u * 6), y0 = b.y + Math.max(b.h * 0.3, u * 8), Y = (h) => y1 - (y1 - y0) * Math.min(1, h / P.h); g.lineCap = 'round'; g.strokeStyle = '#241c2e'; g.lineWidth = u * 0.55; g.beginPath(); g.moveTo(tx, y0); g.lineTo(tx, y1); g.stroke(); g.strokeStyle = '#fff6e4'; g.lineWidth = u * 0.25; g.stroke();
  for (let h = LEDGE; h < P.h - 2; h += LEDGE) { g.fillStyle = h <= c.cp * LEDGE ? '#ffc83d' : '#241c2e'; g.beginPath(); g.arc(tx, Y(h), u * 0.2, 0, 7); g.fill(); }
  if (S.n === 1) { const r = S.rec || 0; if (r > 1 && r < P.h) { g.fillStyle = '#ffc83d'; g.fillRect(tx - u * 0.5, Y(r) - u * 0.08, u, u * 0.16); } }
  S.P.forEach((q, k) => { const y = Y(q.c.height); g.fillStyle = '#241c2e'; g.beginPath(); g.arc(tx, y, u * (k === i ? 0.62 : 0.48), 0, 7); g.fill(); g.fillStyle = KIT[k].main; g.beginPath(); g.arc(tx, y, u * (k === i ? 0.45 : 0.32), 0, 7); g.fill(); });
  // tenaga: menempel di dekat pemanjat supaya mata tidak perlu pindah
  if (!c.fall && !c.done && !c.dead && (!c.onLedge || c.stamina < 99)) { const q = p.view.toScreen(c.x, c.y - 1.42), w = Math.max(u * 5, p.view.S * 0.85), k = c.stamina / 100, low = k < 0.3, h = u * 0.62; if (low) q.x += Math.sin(S.t * 45) * u * 0.1; g.fillStyle = '#241c2e'; g.beginPath(); g.roundRect(q.x - w / 2 - 3, q.y - h / 2 - 3, w + 6, h + 6, h); g.fill(); g.fillStyle = low ? '#ff4f3a' : k < 0.6 ? '#ffc83d' : '#7be495'; if (k > 0.03) { g.beginPath(); g.roundRect(q.x - w / 2, q.y - h / 2, Math.max(h, w * k), h, h / 2); g.fill(); } }
  const msg = p.msgT > 0 ? p.msg : tutor(p); if (msg && S.mode === 'play') { pill(msg, b.x + b.w / 2, b.y + b.h * (b.w < b.h ? 0.2 : 0.13), u * 1.25, b.w * 0.6); }
}
function layout() { const W = cv.width, H = cv.height; if (S.mode === 'menu') { if (W < H) return [{ x: 0, y: 0, w: W, h: Math.max(H * 0.22, ($('menu').getBoundingClientRect().top / innerHeight) * H + 4) }]; const mx = Math.min(W, ($('menu').getBoundingClientRect().right / innerWidth) * W); return [{ x: mx, y: 0, w: W - mx, h: H }]; } if (S.P.length < 2) return [{ x: 0, y: 0, w: W, h: H }]; const g2 = Math.max(4, W * 0.004); return W >= H ? [{ x: 0, y: 0, w: (W - g2) / 2, h: H }, { x: (W + g2) / 2, y: 0, w: (W - g2) / 2, h: H }] : [{ x: 0, y: 0, w: W, h: (H - g2) / 2 }, { x: 0, y: (H + g2) / 2, w: W, h: (H - g2) / 2 }]; }
function render(dt, now) {
  const k = Math.min(devicePixelRatio || 1, 1920 / Math.max(innerWidth, innerHeight), 2) * S.res, W = Math.round(innerWidth * k), H = Math.round(innerHeight * k); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  g.fillStyle = '#241c2e'; g.fillRect(0, 0, W, H); const L = layout(), frozen = S.mode === 'pause';
  S.P.forEach((p, i) => { const b = L[i]; if (b.w < 40) return; p.view.draw(g, p.c, b.x, b.y, b.w, b.h, S.t, frozen ? 0 : dt, { ghosts: S.src === 'cam' && S.mode === 'play', portrait: b.w < b.h }); if (S.mode !== 'menu' && S.mode !== 'calib') hud(p, i, b); });
  if (S.mode === 'count') { const n = Math.max(1, Math.ceil(S.count)), f = 1 + (S.count % 1) * 0.35; text(String(n), W / 2, H * 0.42, D(H * 0.24 * f), '#ffc83d', 'center'); pill(S.src === 'cam' ? 'Turunkan tangan, bersiap' : S.n === 2 ? 'Pemain 1: A dan D. Pemain 2: panah kiri dan kanan' : touch ? 'Ketuk pegangan untuk memanjat' : 'Panah kiri dan kanan meraih, A dan D menggeser badan', W / 2, H * 0.64, Math.min(H * 0.035, W * 0.03), W * 0.92); }
  if (!mini.hidden) drawCam(mini, 176, Math.round(176 / aspect), now);
}
let last = performance.now(), slow = 0;
function frame(now) {
  const raw = (now - last) / 1000, dt = Math.min(0.1, Math.max(0, raw)); last = now; slow = slow * 0.96 + raw * 0.04; if (slow > 0.03 && slow < 0.4 && !S.resLock && S.t - (S.resT || 0) > 1.5) { if (S.res < 1 && slow > S.slow0 * 0.92) { S.res = 1; S.resLock = true; } else if (S.res > 0.55) { S.slow0 = slow; S.res -= 0.15; S.resT = S.t; } } // TV lambat: turunkan resolusi bertahap; kalau tidak menolong, kembalikan supaya tetap tajam
  if (!S.frozen) update(dt, now); render(dt, now); requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- tombol
$('mode').onclick = (e) => { const b = e.target.closest('button'); if (b) { S.n = +b.dataset.n; store.set('n', S.n); sfx.tap(); menuUI(); } };
$('peaks').onclick = (e) => { const b = e.target.closest('button'); if (b) { S.peak = +b.dataset.i; store.set('peak', S.peak); sfx.tap(); menuUI(); $('peaks').children[S.peak].focus({ preventScroll: true }); } };
$('b-cam').onclick = withCamera; $('b-key').onclick = () => { sfx.tap(); S.src = 'key'; start(); };
$('b-cback').onclick = $('b-quit').onclick = $('b-menu').onclick = () => { sfx.tap(); toMenu(); }; $('b-resume').onclick = resume; $('b-pause').onclick = () => pause(); $('b-restart').onclick = $('b-again').onclick = again;
$('b-next').onclick = () => { S.peak++; store.set('peak', S.peak); again(); };
const muteUI = () => { $('b-mute').textContent = isMuted() ? 'Suara mati' : 'Suara nyala'; }; $('b-mute').onclick = () => { setMuted(!isMuted()); muteUI(); sfx.tap(); }; muteUI();
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
if (DEBUG) { window.__game = { S, tracker, calib, start, finish, reach, toMenu }; window.__inject = (x) => { injected = x; }; }
menuUI(); show('menu'); requestAnimationFrame(frame);
