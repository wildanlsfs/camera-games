import { EX, LEVELS, ROUNDS, REST, CLOCK, ZONES, zoneOf, clamp, RepCounter, Session, addLog, week, fakeBody } from './rep-logic.js';
import { World, KIT } from './scene.js';
import { sfx, say, words, isMuted, setMuted } from './audio.js';
import { CameraSession, askCamera } from './cam-access.js';
import { lowLightTune, LightMeter, brightFrame, DARK_HINT_ID } from './cam-light.js';

const $ = (id) => document.getElementById(id), video = $('cam'), DEBUG = /[?&]debug/.test(location.search);
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('matras:' + k)) ?? d; } catch (_) { return d; } }, set(k, v) { try { localStorage.setItem('matras:' + k, JSON.stringify(v)); } catch (_) {} } };
const S = { mode: 'menu', src: 'key', ex: store.get('ex', ['push']).filter((k) => EX[k]), kind: store.get('kind', 'set'), level: store.get('level', 0), n: store.get('n', 1), t: 0, demo: 0, msgT: 0, tapT: 9, res: 1, lastHint: '', hintT: 0, halfT: 0, lostSaid: false }; if (!S.ex.length) S.ex = ['push'];
const world = new World($('game')); let ses = null, ctr = new RepCounter('push'), lock = null;

// ---------------------------------------------------------------- layar
const SCR = ['menu', 'pause', 'result'], STAR = (on) => `<svg viewBox="0 0 24 24"><path d="M12 2l3 6.6 7 .8-5.200 4.800 1.400 7L12 17.700 5.800 21.200l1.400-7L2 9.400l7-.8z" fill="${on ? '#ffd447' : '#eadfc6'}" stroke="#23305e" stroke-width="1.600" stroke-linejoin="round"/></svg>`;
function show(id) {
  for (const s of SCR) $(s).hidden = s !== id; const live = S.mode === 'play'; $('b-pause').hidden = !live; $('hud').hidden = !live; const cam1 = live && S.src === 'cam'; $('look').hidden = !cam1; document.body.classList.toggle('cam', cam1); $('tapper').hidden = true; $('b-skip').hidden = true;
  if (id) { const f = $(id).querySelector('.go'); if (f) f.focus({ preventScroll: true }); } else if (document.activeElement) document.activeElement.blur();
}
const ICONS = {}; function icon(cv, kind, p, on) { const w = ICONS[kind] || (ICONS[kind] = new World(cv)); w.cv = cv; w.x = cv.getContext('2d'); w.x.clearRect(0, 0, cv.width, cv.height); const s = cv.height * (kind === 'pull' ? 1.5 : 1.9), y = cv.height * 0.9; w.x.fillStyle = '#e0364f'; w.x.fillRect(cv.width * 0.06, y, cv.width * 0.88, cv.height * 0.05); w.person(cv.width * 0.5, y, s, kind, p, KIT[0]); }
const DESC = { push: 'HP di lantai, dari samping atau depan', sit: 'Kamera dari samping, lutut ditekuk', pull: 'Palang kuat, seluruh lengan terlihat' };
function menuUI() {
  if (!$('exs').children.length) $('exs').innerHTML = Object.keys(EX).map((k) => `<button data-k="${k}"><canvas width="210" height="141"></canvas><span><b>${EX[k].name}</b>${DESC[k]}</span></button>`).join('');
  [...$('exs').children].forEach((b) => { const on = S.ex.includes(b.dataset.k); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); const seg = (id, v) => $(id).querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === String(v)));
  if (!$('level').children.length) $('level').innerHTML = LEVELS.map((l, i) => `<button data-v="${i}">${l}</button>`).join(''); seg('mode', S.kind); seg('level', S.level); seg('who', S.n); $('level').hidden = S.kind !== 'set';
  $('plan').textContent = S.kind === 'set' ? `${ROUNDS} ronde: ${S.ex.map((k) => `${EX[k].targets[S.level]} ${EX[k].name.toLowerCase()}`).join(', ')}${S.n === 2 ? ', bergantian' : ''}.` : `${CLOCK} detik ${S.ex.map((k) => EX[k].name.toLowerCase()).join(', lalu ')}, sebanyak yang kamu bisa${S.n === 2 ? ', bergantian' : ''}.`;
  const log = store.get('log', {}), w = week(log), mx = Math.max(1, ...w.map((d) => d.n)), v = w[6].v, td = Object.keys(EX).filter((k) => v[k]).map((k) => `${v[k]} ${EX[k].name.toLowerCase()}`).join(', '); $('week').hidden = !w.some((d) => d.n); $('week').innerHTML = w.map((d) => `<div class="${d.today ? 't' : ''}"><i style="height:${(d.n / mx) * 3.4}em"></i>${d.day}</div>`).join('') + `<p>${td ? 'Hari ini: ' + td : 'Hari ini belum latihan'}</p>`;
}
const setMsg = (t, d = 1.8) => { $('msg').textContent = t; $('msg').hidden = !t; S.msgT = d; }; const text = (el, v) => { if (el.textContent !== v) el.textContent = v; };
async function wake(on) { try { if (on && navigator.wakeLock) lock = await navigator.wakeLock.request('screen'); else if (lock) { lock.release(); lock = null; } } catch (_) {} }

// ---------------------------------------------------------------- sesi
function start() { ses = new Session({ ex: S.ex, mode: S.kind, level: S.level, players: S.n }); S.saved = 0; world.jump(0); S.mode = 'play'; show(null); wake(true); enterPos(); }
const who = (p) => (S.n === 2 ? `Pemain ${p + 1}` : '');
function enterPos() { const c = ses.cur; ctr = new RepCounter(c.ex); S.lastHint = ''; S.hintT = 0; S.posT = 0; setMsg(''); say(`${who(c.player)} ${EX[c.ex].name}. ${S.src === 'cam' ? EX[c.ex].pose : 'Siap'}.`); }
function handle(evs) {
  for (const e of evs) switch (e.type) {
    case 'start': sfx.on(); say('Mulai', false); break;
    case 'rep': { sfx.rep(e.n, e.good); say(e.left === 0 ? `${words(e.n)}. Selesai` : e.left === 3 ? `${words(e.n)}, tiga lagi` : words(e.n)); world.boost(e.good); const n = $('num'); n.classList.remove('hit'); void n.offsetWidth; n.classList.add('hit'); if (e.good && ses.streak > 0 && ses.streak % 5 === 0) setMsg(`${ses.streak} gerakan rapi berturut-turut`); break; }
    case 'zone': sfx.zone(); setMsg(ZONES[e.z][1], 2.4); break; case 'clock': if (e.left === 10) say('Sepuluh detik lagi', false); else sfx.tick(); break;
    case 'rest': { save(); sfx.rest(); const q = e.next, sw = q.player !== ses.stages[ses.i].player; say(sw ? `Ganti. ${who(q.player)} siap-siap` : `Istirahat ${REST} detik`, false); S.restSaid = false; break; }
    case 'pos': enterPos(); break; case 'done': save(); setTimeout(finish, 900); S.ending = true; break;
  }
}
/** Catat gerakan yang sudah dilakukan ke catatan harian (hanya latihan sendiri). */
function save() { if (S.n !== 1 || !ses) return; let log = store.get('log', {}); for (const s of ses.stages) { const n = s.reps - (s.saved || 0); if (n > 0) { log = addLog(log, s.ex, n); s.saved = s.reps; } } store.set('log', log); }
function manual() { if (S.mode !== 'play' || S.src !== 'key' || S.tapT < 0.35) return; if (ses.phase === 'pos') { handle(ses.begin()); S.tapT = 0; return; } if (ses.phase !== 'go') return; S.tapT = 0; handle(ses.rep(false)); }
function pause() { if (S.mode !== 'play' || S.ending) return; S.mode = 'pause'; if (globalThis.speechSynthesis) speechSynthesis.cancel(); save(); show('pause'); }
function resume() { if (S.mode !== 'pause') return; sfx.tap(); const go = () => { S.mode = 'play'; show(null); wake(true); ctr.reset(); }; if (S.src !== 'cam' || cam.live || injected) return go(); if ($('cam-gate')) return; askCamera({ session: cam, note: 'Kameranya sempat mati, nyalakan lagi untuk melanjutkan.' }).then((r) => { if (S.mode !== 'pause') return; if (r !== 'ok') S.src = 'key'; else meter = new LightMeter(video); go(); }); }
function finish() {
  if (S.mode === 'result' || !ses) return; S.ending = false; S.mode = 'result'; save(); wake(false); const row = (l, v) => `<div><span>${l}</span><b>${v}</b></div>`, any = ses.stages.some((s) => s.reps), done = ses.phase === 'done', st = ses.stars(); if (any) sfx.win();
  if (S.n === 2) { const [a, b] = ses.h; $('r-title').textContent = a === b ? 'Sama tinggi!' : `Pemain ${a > b ? 1 : 2} terbang lebih tinggi`; $('r-stars').innerHTML = ''; $('r-body').innerHTML = [0, 1].map((i) => row(`Pemain ${i + 1}: ${ses.ex.map((k) => `${ses.total(i, k)} ${EX[k].name.toLowerCase()}`).join(', ')}`, `${Math.round(ses.h[i] * 10)} m`)).join(''); }
  else { const key = `best:${S.kind}:${S.level}:${[...S.ex].sort().join('+')}`, old = store.get(key, 0), h = Math.round(ses.h[0] * 10), nb = h > old; if (nb) store.set(key, h); $('r-title').textContent = !any ? 'Belum ada gerakan' : done && S.kind === 'set' && st === 3 ? 'Latihan tuntas!' : `Sampai ${ZONES[zoneOf(ses.h[0])][1].toLowerCase()}`; $('r-stars').innerHTML = S.kind === 'set' && any ? [1, 2, 3].map((k) => STAR(k <= st)).join('') : ''; const tot = ses.total(0), good = ses.total(0, null, 'good'); $('r-body').innerHTML = ses.ex.map((k) => row(EX[k].name, `${ses.total(0, k)} kali`)).join('') + (S.src === 'cam' ? row('Gerakan rapi', `${good} dari ${tot}`) : '') + row(nb && old ? 'Tinggi, rekor baru' : 'Tinggi', `${h} m`) + (!nb && old ? row('Rekor', `${old} m`) : ''); }
  say(any ? `Selesai. ${S.n === 2 ? $('r-title').textContent : `${words(ses.total(0))} gerakan`}` : '', false); show('result');
}
function toMenu() { S.mode = 'menu'; S.ending = false; cam.stop(); S.src = 'key'; wake(false); if (globalThis.speechSynthesis) speechSynthesis.cancel(); menuUI(); show('menu'); }

// ---------------------------------------------------------------- kamera
let landmarker = null, meter = null, lastV = -1, nextAt = 0, injected = null, aspect = 4 / 3, lm = null, lmT = -9; const cam = new CameraSession(video, { onLost: () => { if (S.mode === 'play') pause(); } }); cam.bindLifecycle();
async function loadModel() {
  if (landmarker) return; const V = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14', v = await import(V), files = await v.FilesetResolver.forVisionTasks(V + '/wasm');
  const make = (delegate) => v.PoseLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task', delegate }, runningMode: 'VIDEO', numPoses: 1 }); try { landmarker = await make('GPU'); } catch (_) { landmarker = await make('CPU'); }
}
function withCamera() { sfx.tap(); say(' '); askCamera({ session: cam, afterOpen: async () => { await loadModel(); lowLightTune(cam.stream.getVideoTracks()[0]).catch(() => {}); meter = new LightMeter(video); } }).then((r) => { S.src = r === 'ok' ? 'cam' : 'key'; start(); }); }
function detect(now) {
  if (S.src !== 'cam') return; if (injected) { lm = injected; lmT = S.t; return; } if (meter) meter.sample(now); if (S.t - lmT > 0.4) lm = null; if (!landmarker || video.readyState < 2 || video.currentTime === lastV || now < nextAt) return;
  lastV = video.currentTime; aspect = video.videoWidth / video.videoHeight || aspect; const t0 = performance.now(); let r; try { const g = meter ? meter.gain : 1; r = landmarker.detectForVideo(g > 1 ? brightFrame(video, g, aspect < 1 ? 240 : 320, Math.round((aspect < 1 ? 240 : 320) / aspect)) : video, now); } catch (_) { return; } nextAt = now + (performance.now() - t0) * 1.2; if (r.landmarks[0]) { lm = r.landmarks[0]; lmT = S.t; }
}
const BONES = [[11, 13, 15], [12, 14, 16], [11, 23, 25, 27], [12, 24, 26, 28], [11, 12], [23, 24]];
function drawCam() { const cv = $('view'), w = 480, h = Math.round(480 / aspect), x = cv.getContext('2d'); if (cv.height !== h) cv.height = h; x.fillStyle = '#23305e'; x.fillRect(0, 0, w, h); x.save(); x.translate(w, 0); x.scale(-1, 1); try { x.drawImage(video, 0, 0, w, h); } catch (_) {} x.restore(); if (!lm) return; x.strokeStyle = ctr.on ? '#ffd447' : '#ffffff'; x.lineWidth = 8; x.lineCap = x.lineJoin = 'round'; for (const b of BONES) { x.beginPath(); for (const i of b) x.lineTo((1 - lm[i].x) * w, lm[i].y * h); x.stroke(); } }

// ---------------------------------------------------------------- putaran utama
function update(dt, now) {
  S.t += dt; S.tapT += dt; if (S.mode !== 'play') return; detect(now); const c = ses.cur, live = S.src === 'cam', evs = live && (ses.phase === 'pos' || ses.phase === 'go') && !S.ending ? ctr.update(lm, aspect, dt) : [];
  for (const e of evs) { if (e.type === 'on' && ses.phase === 'pos') handle(ses.begin()); else if (e.type === 'on') { sfx.on(); S.lostSaid = false; } else if (e.type === 'rep') handle(ses.rep(e.good)); else if (e.type === 'half' && S.t - S.halfT > 2.5) { S.halfT = S.t; sfx.half(); say(EX[c.ex].half); setMsg(EX[c.ex].half); } else if (e.type === 'off') S.lostT = 0; }
  if (ses.phase === 'pos' && live) { S.hintT += dt; const h = ctr.hint; if (h !== S.lastHint) { S.lastHint = h; S.hintT = 0; } else if (S.hintT > 6 && !/^Pas/.test(h)) { S.hintT = 0; say(h); } } // petunjuk diucapkan karena layar tidak terlihat dari lantai
  if (ses.phase === 'rest') { const a = Math.ceil(ses.left); if (!S.restSaid && ses.left < 8) { S.restSaid = true; const q = ses.next; say(`Siap-siap, ${who(q.player)} ${EX[q.ex].name}`); } const ev = ses.step(dt, false); if (Math.ceil(ses.left) !== a && ses.left < 3 && ses.left > 0) sfx.tick(); handle(ev); } else if (ses.phase === 'go') handle(ses.step(dt, live ? ctr.on : true));
}
function hud(dt) {
  const ph = ses.phase, c = ses.cur, live = S.src === 'cam', b = document.body.classList, tag = [who(c.player), EX[c.ex].name, S.kind === 'set' ? `set ${c.round + 1}/${ROUNDS}` : ''].filter(Boolean).join(', '); b.toggle('pos', ph === 'pos'); b.toggle('rest', ph === 'rest'); $('look').classList.toggle('big', ph === 'pos'); text($('stage'), tag); $('tapper').hidden = live || !(ph === 'go' || ph === 'pos'); text($('tapper'), ph === 'pos' ? 'Mulai' : 'Ketuk tiap selesai satu gerakan'); $('b-skip').hidden = ph === 'go' || ph === 'done';
  const N = $('num'), big = ph === 'go' || ph === 'done'; N.classList.toggle('word', !big);
  if (big) { text(N, String(c.reps)); text($('sub'), S.kind === 'set' ? `dari ${c.target}` : `${Math.max(0, Math.ceil(ses.left))} detik lagi`); if (live && ph === 'go' && !ctr.on) text($('sub'), ctr.hint); } else if (ph === 'rest') { const q = ses.next; text(N, String(Math.ceil(ses.left))); text($('sub'), `${q.player !== c.player ? 'Ganti' : 'Istirahat'}. Berikutnya ${[who(q.player), EX[q.ex].name.toLowerCase()].filter(Boolean).join(', ')}`); } else { text(N, live ? '' : 'Siap?'); text($('sub'), live ? '' : 'Tekan Spasi atau ketuk tiap selesai satu gerakan'); const dark = meter && meter.level === 'dark' ? DARK_HINT_ID : ''; text($('hint'), dark || ctr.hint); }
  const pct = clamp(S.p || 0, 0, 1) * 100, E = EX[c.ex]; $('deep').hidden = !live; $('deep').firstElementChild.style.width = pct + '%'; $('deep').lastElementChild.style.left = E.full * 100 + '%'; const h = world.h, z = zoneOf(h + 0.3), lo = ZONES[z][0], hi = (ZONES[z + 1] || [lo + 40])[0], k = clamp((h - lo) / (hi - lo), 0, 1) * 100; $('alt').firstElementChild.style.height = k + '%'; const sp = $('alt').lastElementChild; sp.style.bottom = k + '%'; text(sp, `${Math.round(h * 10)} m`); if (S.msgT > 0 && (S.msgT -= dt) <= 0) $('msg').hidden = true;
}
/** Gerakan orang di layar: mengikuti pemain; saat bersiap atau hitung manual memperagakan gerakan. */
function pose(dt) { S.demo += dt; const loop = 0.5 - 0.5 * Math.cos(S.demo * 2.4); if (S.mode === 'menu') return loop; if (S.mode !== 'play' && S.mode !== 'pause') return 0; if (ses.phase === 'pos') return S.src === 'cam' && /^Pas/.test(ctr.hint) ? 0 : loop; if (ses.phase !== 'go') return 0; return S.src === 'cam' ? ctr.p : S.tapT < 0.7 ? Math.sin((S.tapT / 0.7) * Math.PI) : 0; }
function resize() { world.resize(innerWidth, innerHeight, Math.min(devicePixelRatio || 1, 1600 / Math.max(innerWidth, innerHeight), 2) * S.res); } addEventListener('resize', resize); resize();
let last = performance.now(), slow = 0.016, tick = 0;
function frame(now) {
  const raw = (now - last) / 1000, dt = Math.min(0.1, Math.max(0, raw)); last = now; if (raw < 0.4) slow += (raw - slow) * 0.04; if (slow > 0.036 && S.res > 0.65 && S.t - (S.resT || 0) > 2) { S.res -= 0.2; S.resT = S.t; resize(); }
  update(dt, now); const inSes = ses && S.mode !== 'menu', st = inSes ? (ses.phase === 'rest' && ses.left < 8 ? ses.next : ses.cur) : null, p = (S.p = pose(S.mode === 'pause' ? 0 : dt)), mi = S.ex[Math.floor(S.t / 5) % S.ex.length];
  world.render(S.mode === 'pause' ? 0 : dt, { h: inSes ? ses.h[st.player] : 1.2 + Math.sin(S.t * 0.3) * 0.3, kind: st ? st.ex : mi, p, kit: KIT[st ? st.player : 0], menu: !inSes }); if (S.mode === 'play') { hud(dt); if (S.src === 'cam' && tick % 2 === 0) drawCam(); } else if (S.mode === 'menu' && tick % 3 === 0) $('exs').querySelectorAll('canvas').forEach((cv) => { const k = cv.parentElement.dataset.k; icon(cv, k, S.ex.includes(k) ? p : 0.35); }); tick++; requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- masukan
addEventListener('keydown', (e) => {
  if (e.code === 'Escape' || e.code === 'KeyP') { if (S.mode === 'pause') resume(); else pause(); return; } if (S.mode === 'play') { if (/Space|Enter|ArrowUp/.test(e.code) && (S.src === 'key' ? ses.phase === 'go' || ses.phase === 'pos' : false)) { e.preventDefault(); if (!e.repeat) manual(); return; } if (/Enter|Space/.test(e.code) && ses.phase === 'rest' && !e.repeat && document.activeElement.tagName !== 'BUTTON') { e.preventDefault(); handle(ses.skipRest()); return; } }
  const dir = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.code]; if (!dir) return; const root = $('cam-gate') || SCR.map($).find((q) => !q.hidden) || $('topbtn'), L = [...root.querySelectorAll('button,a')].filter((b) => b.offsetParent || root.id === 'topbtn' && !b.hidden), a = document.activeElement; if (!L.length) return; e.preventDefault(); if (!L.includes(a)) return L[0].focus();
  const c = (b) => { const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, [ax, ay] = c(a); let best = null, bd = 1e9; for (const b of L) { const [x, y] = c(b), al = (x - ax) * dir[0] + (y - ay) * dir[1], of = Math.abs((x - ax) * dir[1]) + Math.abs((y - ay) * dir[0]), q = al + of * (dir[1] ? 0.3 : 2); if (b !== a && al > 4 && q < bd) { bd = q; best = b; } } if (best) { best.focus(); best.scrollIntoView({ block: 'nearest' }); }
});
$('tapper').onpointerdown = (e) => { e.preventDefault(); manual(); }; $('game').onpointerdown = manual;
$('exs').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; const k = b.dataset.k; S.ex = Object.keys(EX).filter((q) => (q === k ? !S.ex.includes(q) : S.ex.includes(q))); if (!S.ex.length) S.ex = [k]; store.set('ex', S.ex); sfx.tap(); menuUI(); };
for (const [id, key, f] of [['mode', 'kind', String], ['level', 'level', Number], ['who', 'n', Number]]) $(id).onclick = (e) => { const b = e.target.closest('button'); if (b) { S[key] = f(b.dataset.v); store.set(key, S[key]); sfx.tap(); menuUI(); } };
$('b-cam').onclick = withCamera; $('b-key').onclick = () => { sfx.tap(); S.src = 'key'; start(); }; $('b-pause').onclick = pause; $('b-resume').onclick = resume; $('b-end').onclick = finish; $('b-quit').onclick = $('b-menu').onclick = () => { sfx.tap(); toMenu(); }; $('b-again').onclick = () => { sfx.tap(); start(); };
$('b-skip').onclick = () => { sfx.tap(); if (ses.phase === 'rest') handle(ses.skipRest()); else if (ses.phase === 'pos') handle(ses.endStage(false)); };
const muteUI = () => { $('b-mute').textContent = isMuted() ? 'Suara mati' : 'Suara nyala'; }; $('b-mute').onclick = () => { setMuted(!isMuted()); muteUI(); sfx.tap(); }; muteUI(); document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
if (DEBUG) { window.__game = { S, world, start, finish, fakeBody, get ses() { return ses; }, get ctr() { return ctr; }, setAspect(a) { aspect = a; } }; window.__inject = (x) => { injected = x; }; }
menuUI(); show('menu'); requestAnimationFrame(frame);
