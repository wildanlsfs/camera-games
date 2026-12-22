import { LEVELS, Fire, Bot } from './fire-logic.js';
import { Scene, TEAM } from './scene.js';
import { runApp, makeAudio, HandAim, fmt } from './kit.js';
const A = makeAudio('pemadam'), scene = new Scene(); let f = null, bots = [], aims = [], key = [];
const icon = (i) => { const c = ['#d9825b', '#6f8fa8', '#8a7fb0', '#4f8f8a'][i], n = i + 2; let s = `<rect width="44" height="44" fill="#3b2f63"/><rect x="9" y="${32 - n * 6}" width="26" height="${n * 6 + 12}" fill="${c}"/>`; for (let r = 0; r <= n; r++) for (let q = 0; q < 3; q++) s += `<rect x="${12.500 + q * 7.500}" y="${35 - r * 6}" width="4" height="4" fill="${(r + q + i) % 3 ? '#221d3b' : '#ffb13d'}"/>`; return `<svg viewBox="0 0 44 44" preserveAspectRatio="xMidYMid slice">${s}</svg>`; };
const spawn = (S) => { f = new Fire(LEVELS[S.lv], { players: S.n, seed: S.mode === 'menu' ? 4 : 1 + Math.floor(Math.random() * 1e6) }); scene.reset(); bots = Array.from({ length: S.n }, (_, i) => new Bot({ seed: i + 3, mine: S.n === 2 ? i : null })); aims = S.n === 2 ? [new HandAim('auto'), new HandAim('auto')] : [new HandAim('auto')]; key = Array.from({ length: S.n }, () => ({ x: 0.5, y: 0.5 })); };
function events(evs, S) {
  for (const e of evs) { scene.on(e, f); switch (e.type) {
    case 'out': A.hiss(5000, 1500, 0.7, 0.25, 0.7); break; case 'ignite': A.hiss(300, 900, 0.5, 0.18); break; case 'spread': A.hiss(400, 1100, 0.4, 0.12); break;
    case 'jump': A.tone(500, 900, 0.25, 0.12); A.tone(180, 320, 0.16, 0.2, 'sine', 0.72); if (e.ok) A.chord([659, 880], 0.08, 0.2, 0.11); else { S.say('Terlambat! Warga terpaksa melompat', 1.8, true); A.tone(260, 140, 0.4, 0.16, 'sawtooth'); } break;
    case 'dry': S.say(S.src === 'cam' ? 'Tangki habis, turunkan tangan sebentar' : 'Tangki habis, lepas semburan sebentar', 2, true); A.tone(300, 120, 0.35, 0.15, 'square'); break; case 'ready': A.tone(500, 750, 0.15, 0.14); break; case 'boom': S.say('Tabung gas meledak!', 1.6, true); A.hiss(900, 80, 0.9, 0.6, 0.5); A.tone(110, 35, 0.7, 0.5, 'sine'); break; case 'wind': S.say(e.d > 0 ? 'Angin ke kanan' : 'Angin ke kiri', 1.3); break;
  } }
}
function input(S, dt) {
  return f.hose.map((h, i) => {
    if (S.src === 'cam') { const a = aims[i].update(S.lm(i), S.aspect, dt); return a.on ? { x: a.x, y: a.y, on: a.up } : { on: false }; }
    const ps = [...S.pts.values()], p = S.n === 1 ? ps[0] : ps.find((q) => (q.x > 0.5) === !!i), H = S.held, two = S.n === 2, d = i === 0 ? (two ? [H.KeyD, H.KeyA, H.KeyW, H.KeyS, H.KeyF || H.Space] : [H.ArrowRight || H.KeyD, H.ArrowLeft || H.KeyA, H.ArrowUp || H.KeyW, H.ArrowDown || H.KeyS, H.Space || H.Enter || H.NumpadEnter]) : [H.ArrowRight, H.ArrowLeft, H.ArrowUp, H.ArrowDown, H.Enter || H.NumpadEnter || H.ShiftRight], k = key[i];
    if (d.some(Boolean) || !p) { k.x = Math.max(0, Math.min(1, k.x + ((d[0] ? 1 : 0) - (d[1] ? 1 : 0)) * dt * 0.75)); k.y = Math.max(0, Math.min(1, k.y + ((d[2] ? 1 : 0) - (d[3] ? 1 : 0)) * dt * 0.75)); return { x: k.x, y: k.y, on: !!d[4] }; } const q = scene.aim(p.x, p.touch ? p.y - 0.06 : p.y); k.x = q.x; k.y = q.y; return { ...q, on: p.down };
  });
}
runApp({
  id: 'pemadam', title: 'Pemadam<br>Api', duo: 'Berdua, dua selang', levels: LEVELS.map((l, i) => ({ ...l, icon: icon(i) })), colors: TEAM, audio: A, tip: 'Angkat tangan untuk menyemprot', outro: 2.2,
  how: (n) => (n === 1 ? 'Angkat satu tangan untuk menyemprot, gerakkan untuk membidik. Turunkan tangan supaya tangkinya terisi lagi. Padamkan api sebelum mencapai warga.' : 'Dua selang, satu gedung. Bagi tugas: siapa padamkan yang kiri, siapa yang kanan. Turunkan tangan supaya tangkinya terisi lagi.'),
  keys: (n, t) => (t ? (n === 2 ? 'Tahan jari di gedung: sisi kiri pemain 1, sisi kanan pemain 2.' : 'Tahan jari di jendela yang terbakar.') : n === 2 ? 'Pemain 1: WASD dan F. Pemain 2: panah dan Enter.' : 'Arahkan dan tahan tombol mouse, atau panah dan Spasi.'),
  start: spawn,
  idle(dt) { f.step(dt, bots.map((b, i) => b.step(dt, f, i))).forEach((e) => scene.on(e, f)); if (f.done) { f = new Fire(f.lv, { players: f.n, seed: 4 }); scene.reset(); } },
  step(dt, S) { const evs = f.step(dt, input(S, dt)); events(evs, S); A.loop('air', 1900, f.hose.some((h) => h.on) && !f.done ? 0.16 : 0); A.loop('api', 420, f.done ? 0 : Math.min(0.12, f.burning * 0.03)); if (f.done && !S.over) S.say(f.win ? 'Apinya padam!' : 'Gedungnya habis terbakar', 2.5, !f.win); return f.done ? 'over' : ''; },
  draw(g, W, H, dt, S) { scene.draw(g, W, H, dt, f, S, S.mode === 'menu'); },
  result(S) { const st = f.stars(), old = S.store.get(`st:${f.lv.id}:${S.n}`, 0), best = Math.max(old, st); S.store.set(`st:${f.lv.id}:${S.n}`, best); return { win: f.win, title: f.win ? 'Apinya padam!' : 'Gedungnya habis terbakar', stars: f.win ? st : undefined, next: f.win, again: f.win ? 'Main lagi' : 'Coba lagi', record: best ? `${best} bintang` : null, rows: [['Warga diselamatkan', `${f.saved} dari ${f.lv.warga}`], ['Kerusakan', `${Math.round(f.dmg)}%`], ...(f.win && f.dmg > f.clean ? [['Bintang kerusakan', `paling banyak ${f.clean}%`]] : []), ['Waktu', fmt(f.t)]] }; },
});
if (window.__game) Object.defineProperty(window.__game, 'f', { get: () => f });
