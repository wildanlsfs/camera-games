import { RIVERS, AIR, Raft, Pilot, starsFor, readyCheck, createReader } from './raft-logic.js';
import { World, LOOK, KIT } from './scene.js';
import { sfx, river, isMuted, setMuted } from './audio.js';
import { CameraSession, askCamera } from './cam-access.js';
import { lowLightTune, LightMeter, brightFrame, DARK_HINT_ID, DIM_HINT_ID } from './cam-light.js';
import { SlotTracker } from './players.js';

const $ = (id) => document.getElementById(id), video = $('cam'), mini = $('mini'), DEBUG = /[?&]debug/.test(location.search), touch = matchMedia('(pointer:coarse)').matches;
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('arung:' + k)) ?? d; } catch (_) { return d; } }, set(k, v) { try { localStorage.setItem('arung:' + k, JSON.stringify(v)); } catch (_) {} } };
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const S = { mode: 'menu', n: store.get('n', 1), ri: Math.min(RIVERS.length - 1, store.get('river', 0)), src: 'key', t: 0, count: 0, end: 0, hold: [0, 0], lost: 0, back: 0, again: 0, armed: false, res: 1, msgT: 0, crouch: [false, false], tut: 0, tutT: 0, warned: null, arrT: 0 };
const world = new World($('game')), pilot = new Pilot(); let raft = null; const def = () => RIVERS[S.ri];
function load() { raft = new Raft(def(), { players: S.n }); world.load(raft); world.stream(true); resize(); }

// ---------------------------------------------------------------- layar
const SCR = ['menu', 'calib', 'pause', 'result'];
function show(id) {
  for (const s of SCR) $(s).hidden = s !== id; const live = S.mode === 'play' || S.mode === 'count'; $('b-pause').hidden = !live; $('hud').hidden = S.mode === 'menu' || S.mode === 'calib'; mini.hidden = S.src !== 'cam' || !(live || S.mode === 'result'); $('pads').hidden = !(live && S.src === 'key' && touch); if (!live) { $('big').hidden = true; $('arrL').hidden = $('arrR').hidden = true; }
  if (id) { const f = $(id).querySelector('.go') || $(id).querySelector('button'); if (f) f.focus({ preventScroll: true }); } else if (document.activeElement) document.activeElement.blur();
}
const NOTE = { sawah: 'Tenang, cocok untuk belajar', hutan: 'Dahan rendah, batang hanyut', ngarai: 'Pusaran dan 5 jeram turun', hulu: 'Panjang, 8 jeram turun' };
const STAR = (on) => `<svg viewBox="0 0 24 24"><path d="M12 2l3 6.6 7 .8-5.200 4.800 1.400 7L12 17.700 5.800 21.200l1.400-7L2 9.400l7-.8z" fill="${on ? '#ffd21f' : '#cfe0d8'}" stroke="#0c2f36" stroke-width="1.600" stroke-linejoin="round"/></svg>`;
function menuUI(reload = true) {
  $('mode').querySelectorAll('button').forEach((b) => b.classList.toggle('on', +b.dataset.n === S.n));
  $('rivers').innerHTML = RIVERS.map((r, i) => { const L = LOOK[r.id], q = store.get(`rec:${r.id}:${S.n}`, null); return `<button data-i="${i}" class="${i === S.ri ? 'on' : ''}"><svg viewBox="0 0 44 44" preserveAspectRatio="xMidYMid slice"><rect width="44" height="44" fill="${L.sky[1]}"/><path d="M0 24L12 ${14 - i * 2}l9 9 8-${8 + i * 2} 15 12v20H0z" fill="${L.ground[0]}"/><path d="M20 24q10 5 0 10t-6 10h22q2-6 0-11t-10-9z" fill="${L.water[1]}"/></svg><div><b>${r.name}</b>${r.len} m. ${NOTE[r.id]}${q ? `<br><em>${fmt(q.t)}, ${q.stars} bintang</em>` : ''}</div></button>`; }).join('');
  $('how').textContent = S.n === 1 ? 'Ayunkan tangan ke bawah seperti mendayung. Dayung kiri untuk belok kanan, dayung kanan untuk belok kiri. Jongkok saat ada dahan rendah.' : 'Satu perahu, dua pendayung. Yang di kiri layar mendayung sisi kiri, yang di kanan sisi kanan. Dayung bersamaan supaya lurus dan kencang.'; if (reload) load();
}
function toMenu() { S.mode = 'menu'; cam.stop(); S.src = 'key'; menuUI(); show('menu'); }
function start() { load(); S.end = 0; S.warned = null; S.tut = store.get('tut:' + S.n, 0) >= 2 ? 9 : 0; S.tutT = 0; readers.forEach((r) => r.reset()); buildTrack(); countdown(); }
function countdown() { S.mode = 'count'; S.count = 3; S.lost = 0; sfx.count(); show(null); }
const keyHelp = () => (S.n === 2 ? 'Pemain 1: A mendayung, S jongkok. Pemain 2: panah kanan mendayung, panah bawah jongkok.' : touch ? 'Ketuk tombol kiri dan kanan untuk mendayung.' : 'Panah kiri dan kanan untuk mendayung, panah bawah untuk jongkok.');
function pause(lost = false) { if (S.mode !== 'play' && S.mode !== 'count') return; S.mode = 'pause'; S.isLost = lost; S.back = 0; $('p-title').textContent = lost ? 'Kamu keluar dari kamera' : 'Jeda'; $('p-text').textContent = lost ? 'Kembali berdiri di depan kamera, permainan lanjut sendiri.' : S.src === 'key' ? keyHelp() : ''; show('pause'); }
function resume() {
  if (S.mode !== 'pause') return; sfx.tap(); if (S.src !== 'cam' || cam.live || injected) return countdown(); if ($('cam-gate')) return;
  askCamera({ session: cam, note: 'Kameranya sempat mati, nyalakan lagi untuk melanjutkan.' }).then((r) => { if (S.mode !== 'pause') return; if (r !== 'ok') S.src = 'key'; else meter = new LightMeter(video); countdown(); });
}

// ---------------------------------------------------------------- kamera
let landmarker = null, lmN = 0, meter = null, lastV = -1, nextAt = 0, injected = null, aspect = 4 / 3, readers = [createReader()]; const tracker = new SlotTracker(1, 0.45), cam = new CameraSession(video, { onLost: () => pause(true) }); cam.bindLifecycle();
async function loadModel(n) {
  if (landmarker && lmN === n) return; const V = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14', v = await import(V), files = await v.FilesetResolver.forVisionTasks(V + '/wasm');
  const make = (delegate) => v.PoseLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task', delegate }, runningMode: 'VIDEO', numPoses: n });
  if (landmarker) landmarker.close(); landmarker = null; try { landmarker = await make('GPU'); } catch (_) { landmarker = await make('CPU'); } lmN = n;
}
function withCamera() { sfx.tap(); askCamera({ session: cam, afterOpen: async () => { await loadModel(S.n); lowLightTune(cam.stream.getVideoTracks()[0]).catch(() => {}); meter = new LightMeter(video); } }).then((r) => { if (r === 'ok') calib(); else { S.src = 'key'; start(); } }); }
function calib() { S.src = 'cam'; S.mode = 'calib'; S.hold = [0, 0]; tracker.setPlayers(S.n); readers = S.n === 2 ? [createReader('L'), createReader('R')] : [createReader()]; $('c-title').textContent = S.n === 2 ? 'Berdiri bersebelahan, angkat tangan' : 'Angkat kedua tangan'; $('c-hints').innerHTML = '<div></div>'.repeat(S.n); show('calib'); }
function detect(now) {
  if (S.src !== 'cam') return; const ts = now / 1000; if (injected) { tracker.update(injected, ts, 0.9); return; } if (meter) meter.sample(now);
  if (!landmarker || video.readyState < 2 || video.currentTime === lastV || now < nextAt) { tracker.expire(ts); return; }
  lastV = video.currentTime; aspect = video.videoWidth / video.videoHeight || aspect; const t0 = performance.now(); let r; try { r = landmarker.detectForVideo(brightFrame(video, meter ? meter.gain : 1), now); } catch (_) { return; } nextAt = now + (performance.now() - t0) * 1.3; tracker.update(r.landmarks, ts, 0.85);
}
const seen = (i, now) => tracker.visible(i, now / 1000);
function drawCam(c, w, h, now) {
  const x = c.getContext('2d'); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } x.fillStyle = '#0c2f36'; x.fillRect(0, 0, w, h); x.save(); x.translate(w, 0); x.scale(-1, 1); try { x.drawImage(video, 0, 0, w, h); } catch (_) {} x.restore(); x.lineCap = x.lineJoin = 'round';
  for (let i = 0; i < S.n; i++) if (seen(i, now)) { const lm = tracker.lm[i], q = (k) => [(1 - lm[k].x) * w, lm[k].y * h]; x.strokeStyle = x.fillStyle = KIT[i].vest; x.lineWidth = w * 0.014; x.beginPath(); [15, 13, 11, 12, 14, 16].forEach((k) => x.lineTo(...q(k))); x.stroke(); for (const k of [15, 16]) { x.beginPath(); x.arc(...q(k), w * 0.026, 0, 7); x.fill(); } }
}

// ---------------------------------------------------------------- masukan
const held = {};
function row(i, side, p = 1) { if (S.mode !== 'play' || raft.done || raft.dead) return; events(raft.stroke(side, p), i); if (S.tut < 2) { const k = S.n === 2 ? i : side === 'L' ? 0 : 1; if (S.n === 2 || k === S.tut) { S.tut++; S.tutT = 0; } } }
addEventListener('keydown', (e) => {
  const rep = held[e.code]; held[e.code] = true; if (e.code === 'Escape' || e.code === 'KeyP') { if (S.mode === 'pause') resume(); else pause(); return; }
  if (S.mode === 'play') { if (/^Arrow|Space/.test(e.code)) e.preventDefault(); if (rep || S.src !== 'key') return; const k = S.n === 2 ? { KeyA: [0, 'L'], ArrowRight: [1, 'R'] }[e.code] : { ArrowLeft: [0, 'L'], KeyA: [0, 'L'], ArrowRight: [0, 'R'], KeyD: [0, 'R'] }[e.code]; if (k) row(...k); return; }
  const dir = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.code]; if (!dir) return; // remote TV
  const root = $('cam-gate') || SCR.map($).find((q) => !q.hidden); if (!root) return; const L = [...root.querySelectorAll('button,a')].filter((b) => b.offsetParent), a = document.activeElement; if (!L.length) return; e.preventDefault(); if (!L.includes(a)) return L[0].focus();
  const c = (b) => { const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, [ax, ay] = c(a); let best = null, bd = 1e9; for (const b of L) { const [x, y] = c(b), al = (x - ax) * dir[0] + (y - ay) * dir[1], of = Math.abs((x - ax) * dir[1]) + Math.abs((y - ay) * dir[0]), q = al + of * (dir[1] ? 0.3 : 2); if (b !== a && al > 4 && q < bd) { bd = q; best = b; } } if (best) { best.focus(); best.scrollIntoView({ block: 'nearest' }); }
});
addEventListener('keyup', (e) => { held[e.code] = false; }); addEventListener('blur', () => { for (const k in held) held[k] = false; });
$('pads').querySelectorAll('button').forEach((b) => { const p = b.dataset.p; b.onpointerdown = (e) => { e.preventDefault(); if (p === 'D') held.pad = true; else row(S.n === 2 && p === 'R' ? 1 : 0, p); }; b.onpointerup = b.onpointerleave = b.onpointercancel = () => { if (p === 'D') held.pad = false; }; b.oncontextmenu = (e) => e.preventDefault(); });

// ---------------------------------------------------------------- permainan
function say(t, d = 1.6, hot = false) { S.msgT = d; const m = $('msg'); if (m.textContent !== t) m.textContent = t; m.classList.toggle('hot', hot); m.hidden = false; }
const HIT = { batu: 'Kena batu!', batang: 'Kena batang kayu!', dahan: 'Kepentok dahan!' };
function events(evs, who = 0) {
  const r = raft; for (const e of evs) switch (e.type) {
    case 'stroke': world.row(S.n === 2 ? who : 0, e.side, e.power); sfx.row(e.side, e.power); break; case 'sync': sfx.sync(); if (r.streak % 4 === 1) say('Kompak!', 0.9); break; case 'rhythm': sfx.rhythm(); say('Irama pas, makin kencang!', 1.2); break;
    case 'hit': sfx.hit(); world.shake = 1; world.splash(r.x, r.y, -r.s - 1, 26, 4, 4); say(HIT[e.why] || 'Kena!', 1.2, true); break; case 'bump': sfx.bump(); break; case 'bank': sfx.bump(); world.splash(r.x + e.side, r.y, -r.s, 8, 2, 2); break;
    case 'drop': sfx.drop(); say('Jeram!', 1); break; case 'splash': sfx.splash(e.v); world.shake = Math.max(world.shake, 0.6); world.splash(r.x, r.y, -r.s - 1.4, 34, 4.5, 3.6); break; case 'whirl': sfx.drop(); say('Pusaran! Dayung keluar', 1.4, true); break;
    case 'bebek': sfx.duck(r.bebek); break; case 'under': sfx.under(); say('Lolos!', 0.8); break; case 'post': sfx.post(); say(e.add ? `Pos ${e.n}, udara +1` : `Pos ${e.n}`, 1.6); break; case 'finish': sfx.win(); world.shake = 0; for (let i = 0; i < 4; i++) world.splash(r.x + (i - 1.5) * 2, r.y, -r.s - 3, 22, 3, 7); break; case 'dead': sfx.dead(); say('Perahunya kempis', 2, true); break;
  }
}
function tutor(dt) { // muncul sampai gerakannya dilakukan, bukan sekadar dibaca
  if (S.tut > 2) return ''; S.tutT += dt; const k = S.src === 'key'; if (S.tut === 2) { store.set('tut:' + S.n, 2); if (S.tutT > 3.5) S.tut = 9; return S.n === 2 ? 'Dayung bersamaan = lurus dan kencang' : 'Kiri-kanan bergantian = lurus dan kencang'; }
  if (S.n === 2) return k ? 'A = pemain 1, panah kanan = pemain 2' : 'Ayunkan tangan ke bawah untuk mendayung'; if (k) return touch ? ['Dayung kiri: perahu belok kanan', 'Dayung kanan: perahu belok kiri'][S.tut] : ['Panah kiri: dayung kiri, belok kanan', 'Panah kanan: dayung kanan, belok kiri'][S.tut]; return ['Ayun tangan kiri ke bawah, belok kanan', 'Ayun tangan kanan ke bawah, belok kiri'][S.tut];
}
function buildTrack() { $('track').querySelectorAll('s').forEach((q) => q.remove()); for (const p of raft.river.posts) { const q = document.createElement('s'); q.style.left = (p / raft.def.len) * 100 + '%'; $('track').append(q); } $('air').innerHTML = '<i></i>'.repeat(AIR); }
function hud(dt) {
  const r = raft; [...$('air').children].forEach((q, i) => { q.className = i < r.air ? '' : 'off'; }); const T = fmt(r.t), D = `Bebek ${r.bebek}/${r.river.bebek.length}`; if ($('time').textContent !== T) $('time').textContent = T; if ($('ducks').textContent !== D) $('ducks').textContent = D; const p = r.progress * 100 + '%'; $('t-fill').style.width = p; $('t-me').style.left = p;
  if (S.mode !== 'play') return; const b = r.branchIn(), warn = b !== null && b < 2.1; if (warn) { if (S.warned === null) sfx.warn(); S.warned = 1; say(b < 0.9 ? 'JONGKOK!' : 'Dahan rendah, siap jongkok', 0.2, true); } else S.warned = null; S.msgT -= dt; if (S.msgT <= 0) { const t = tutor(dt); if (t) { say(t, 0); } else $('msg').hidden = true; }
  const a = S.ri < 2 && !warn && S.tut > 1 ? r.advice() : null; if (a) { S.arr = a; S.arrT = 0.35; } else S.arrT -= dt; $('arrL').hidden = !(S.arrT > 0 && S.arr === 'L'); $('arrR').hidden = !(S.arrT > 0 && S.arr === 'R');
}
function finish() {
  S.mode = 'result'; $('msg').hidden = true; S.again = 0; S.armed = false; const r = raft, row = (l, v) => `<div><span>${l}</span><b>${v}</b></div>`, st = starsFor(r), key = `rec:${r.def.id}:${S.n}`, old = store.get(key, null); let nb = false;
  if (r.done) { nb = !!old && r.t < old.t; store.set(key, { t: old ? Math.min(old.t, r.t) : r.t, stars: Math.max(old ? old.stars : 0, st) }); }
  $('r-title').textContent = r.done ? 'Sampai hilir!' : 'Perahunya kempis'; $('r-stars').innerHTML = r.done ? [1, 2, 3].map((k) => STAR(k <= st)).join('') : ''; const need = Math.ceil(r.river.bebek.length * 0.7);
  $('r-body').innerHTML = r.done ? row(nb ? 'Waktu, rekor baru' : 'Waktu', fmt(r.t)) + row('Bintang waktu', r.t <= r.def.par ? 'dapat' : 'di bawah ' + fmt(r.def.par)) + row('Bebek', `${r.bebek} dari ${r.river.bebek.length}`) + (r.bebek < need ? row('Bintang bebek', `butuh ${need}`) : '') + row('Benturan', r.hits + ' kali') : row('Jarak', `${Math.floor(r.s)} dari ${r.def.len} m`) + row('Bebek', r.bebek);
  $('b-again').lastElementChild.textContent = r.done ? 'Main lagi' : r.post ? `Lanjut dari pos ${r.post}, +15 detik` : 'Pompa lagi, +15 detik'; $('b-re').hidden = r.done; $('b-next').hidden = !r.done || S.ri >= RIVERS.length - 1; $('r-hint').textContent = S.src === 'cam' ? 'Turunkan tangan, lalu angkat keduanya dan tahan untuk melanjutkan.' : ''; show('result');
}
function again() { sfx.tap(); if (raft.dead) { raft.revive(); world.snap = true; S.end = 0; readers.forEach((r) => r.reset()); countdown(); } else start(); }

function update(dt, now) {
  S.t += dt; detect(now); const m = S.mode;
  if (m === 'menu' || m === 'calib') { const q = pilot.step(dt, raft); S.crouch = Array(S.n).fill(q.crouch); if (q.side && raft.stroke(q.side).length) { if (S.n === 2) { raft.stroke(q.side === 'L' ? 'R' : 'L', 0.6); world.row(0, 'L', 0.7); world.row(1, 'R', 0.7); } else world.row(0, q.side, 0.7); } raft.step(dt, { crouch: S.crouch }); raft.air = AIR; if (raft.done) load(); }
  if (m === 'calib') {
    drawCam($('c-view'), 640, Math.round(640 / aspect), now); let all = true; const lh = meter ? { dark: DARK_HINT_ID, dim: DIM_HINT_ID }[meter.level] || '' : ''; if ($('c-light').textContent !== lh) $('c-light').textContent = lh;
    for (let i = 0; i < S.n; i++) { const r = readyCheck(seen(i, now) ? tracker.lm[i] : null, aspect), el = $('c-hints').children[i], tx = (S.n === 2 ? (i ? 'Kanan: ' : 'Kiri: ') : '') + r.hint; if (el.textContent !== tx) el.textContent = tx; el.className = r.ok ? 'ok' : ''; S.hold[i] = r.ok ? S.hold[i] + dt : 0; if (S.hold[i] < 0.8) all = false; } if (all) { sfx.go(); start(); }
  } else if (m === 'count') { S.crouch = [false, false]; const a = Math.ceil(S.count); S.count -= dt; $('big').hidden = false; const t = String(Math.max(1, Math.ceil(S.count))); if ($('big').textContent !== t) $('big').textContent = t; say(S.src === 'key' ? keyHelp() : 'Siapkan dayung!', 0.1); if (S.src === 'cam') for (let i = 0; i < S.n; i++) readers[i].update(seen(i, now) ? tracker.lm[i] : null, aspect, dt); if (S.count <= 0) { S.mode = 'play'; S.msgT = 0; $('big').hidden = true; sfx.go(); show(null); } else if (Math.ceil(S.count) < a) sfx.count(); }
  else if (m === 'play') {
    if (S.src === 'cam') { let miss = false; for (let i = 0; i < S.n; i++) { const ok = seen(i, now); if (!ok) miss = true; for (const e of readers[i].update(ok ? tracker.lm[i] : null, aspect, dt)) row(i, e.side, e.power); S.crouch[i] = readers[i].crouch; } S.lost = miss ? S.lost + dt : 0; if (S.lost > 2.5 && !raft.done && !raft.dead) return pause(true); }
    else S.crouch = S.n === 2 ? [!!(held.KeyS || held.pad), !!(held.ArrowDown || held.pad)] : [!!(held.ArrowDown || held.KeyS || held.Space || held.pad)];
    const n = Math.max(1, Math.ceil(dt / 0.017)); for (let k = 0; k < n; k++) events(raft.step(dt / n, { crouch: S.crouch })); if (raft.done) { S.end += dt; raft.s += raft.vs * dt; raft.x += raft.river.slope(raft.s) * raft.vs * dt; raft.y = raft.river.level(raft.s); raft.vs *= Math.exp(-0.8 * dt); if (S.end > 2) finish(); } else if (raft.dead) { S.end += dt; if (S.end > 1.5) finish(); }
  } else if (m === 'pause' && S.isLost && S.src === 'cam' && (cam.live || injected)) { let ok = true; for (let i = 0; i < S.n; i++) if (!seen(i, now)) ok = false; S.back = ok ? S.back + dt : 0; if (S.back > 1) resume(); }
  else if (m === 'result' && S.src === 'cam') { let up = false, down = true; for (let i = 0; i < S.n; i++) if (seen(i, now)) { const l = tracker.lm[i]; if (l[15].y < l[11].y && l[16].y < l[12].y) { up = true; down = false; } } if (down) S.armed = true; S.again = up && S.armed ? S.again + dt : 0; $('b-again').firstElementChild.style.width = Math.min(100, (S.again / 1.5) * 100) + '%'; if (S.again > 1.5) again(); }
}
function resize() { world.resize(innerWidth, innerHeight, Math.min(devicePixelRatio || 1, 1920 / Math.max(innerWidth, innerHeight), 2) * S.res); } addEventListener('resize', resize);
let last = performance.now(), slow = 0.016, tick = 0;
function frame(now) {
  const raw = (now - last) / 1000, dt = Math.min(0.1, Math.max(0, raw)); last = now; if (raw < 0.4) slow += (raw - slow) * 0.04; if (slow > 0.03 && !S.lock && S.t - (S.resT || 0) > 1.5) { if (S.res < 1 && slow > S.slow0 * 0.92) { S.res = 1; S.lock = true; resize(); } else if (S.res > 0.55) { S.slow0 = slow; S.res -= 0.15; S.resT = S.t; resize(); } } // TV lambat: turunkan resolusi hanya bila menolong
  if (!S.frozen) update(dt, now); if (S.mode !== 'menu' && S.mode !== 'calib') hud(dt); river(S.mode === 'play' || S.mode === 'menu' ? raft.speed : null, raft.river.rough(raft.s)); world.render(S.mode === 'pause' || S.frozen ? 0 : dt, { menu: S.mode === 'menu', crouch: S.crouch }); if (!mini.hidden && tick++ % 2 === 0) drawCam(mini, 176, Math.round(176 / aspect), now); requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- tombol
$('mode').onclick = (e) => { const b = e.target.closest('button'); if (b) { S.n = +b.dataset.n; store.set('n', S.n); sfx.tap(); menuUI(); } };
$('rivers').onclick = (e) => { const b = e.target.closest('button'); if (b) { S.ri = +b.dataset.i; store.set('river', S.ri); sfx.tap(); menuUI(); $('rivers').children[S.ri].focus({ preventScroll: true }); } };
$('b-cam').onclick = withCamera; $('b-key').onclick = () => { sfx.tap(); S.src = 'key'; start(); }; $('b-cback').onclick = $('b-quit').onclick = $('b-menu').onclick = () => { sfx.tap(); toMenu(); }; $('b-resume').onclick = resume; $('b-pause').onclick = () => pause(); $('b-restart').onclick = $('b-re').onclick = () => { sfx.tap(); start(); }; $('b-again').onclick = again; $('b-next').onclick = () => { S.ri++; store.set('river', S.ri); sfx.tap(); start(); };
const muteUI = () => { $('b-mute').textContent = isMuted() ? 'Suara mati' : 'Suara nyala'; }; $('b-mute').onclick = () => { setMuted(!isMuted()); muteUI(); sfx.tap(); }; muteUI();
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
if (DEBUG) { window.__game = { S, world, tracker, calib, start, finish, row, toMenu, Pilot, get raft() { return raft; } }; window.__inject = (x) => { injected = x; }; }
menuUI(); show('menu'); requestAnimationFrame(frame);
