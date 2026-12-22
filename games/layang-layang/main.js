import { LEVELS, Duel, Bot, DUEL } from './kite-logic.js';
import { Scene, TEAM } from './scene.js';
import { runApp, makeAudio, HandAim, fmt } from './kit.js';
const A = makeAudio('layang'), scene = new Scene(); let d = null, bots = [], aims = [], key = [], fin = 0;
const icon = (i) => { const c = [['#8cc152', '#d9f0dc', '#ff5a4e'], ['#f7e2ae', '#a8def0', '#1f6fb8'], ['#a8463c', '#f29a86', '#7a4fc0'], ['#d98a6a', '#ffc27a', '#c22f2f']][i]; return `<svg viewBox="0 0 44 44" preserveAspectRatio="xMidYMid slice"><rect width="44" height="44" fill="${c[1]}"/><rect y="33" width="44" height="11" fill="${c[0]}"/><path d="M27 6l8 9-8 13-8-13z" fill="${c[2]}"/><path d="M27 6l8 9-8 13z" fill="#fff6df"/><path d="M27 28Q22 34 10 40" stroke="#4a3a5a" stroke-width="1.200" fill="none"/></svg>`; };
const spawn = (S) => { d = new Duel(LEVELS[S.lv], { players: S.n, seed: 1 + Math.floor(Math.random() * 1e6) }); scene.reset(); bots = [0, 1].map((i) => new Bot({ seed: i + 3 })); aims = [new HandAim('auto'), new HandAim('auto')]; key = [0, 1].map(() => ({ x: 0.5, y: 0.5 })); fin = 0; };
function events(evs, S) {
  for (const e of evs) { scene.on(e); switch (e.type) {
    case 'cut': A.tone(1400, 200, 0.18, 0.2, 'square'); A.hiss(3000, 700, 0.4, 0.3); if (S.n === 2) S.say(`Pemain ${e.by + 1} memutus!`, 1.6); else if (e.k.foe) S.say(e.k.boss ? 'Naganya putus!' : 'Putus! Tangkap layangannya', 1.7); else S.say('Benangmu putus', 1.6, true); break;
    case 'got': A.chord([659, 880, 1175], 0.06, 0.2, 0.13); S.say('Dapat!', 0.9); break; case 'foe': A.tone(300, 520, 0.35, 0.12); if (e.k.boss) S.say('Layangan naga datang!', 2, true); break; case 'touch': if (!S.taught) { S.taught = true; S.say('Benang bersilang! Gesek dengan gerakan cepat', 2.6, true); } break; case 'wind': A.hiss(400, 900, 1, 0.12); break; case 'win': S.say(S.n === 2 ? `Pemain ${d.winner + 1} menang!` : 'Langit milikmu!', 2.5); break; case 'lose': S.say('Layanganmu habis', 2.5, true); break;
  } }
}
function input(S, dt) {
  return [...Array(S.n)].map((_, i) => {
    if (S.src === 'cam') { const a = aims[i].update(S.lm(i), S.aspect, dt); return a.on ? { x: a.x, y: a.y } : null; }
    const ps = [...S.pts.values()], p = S.n === 1 ? ps[0] : ps.find((q) => (q.x > 0.5) === !!i), H = S.held, two = S.n === 2, q = key[i], m = (two && i === 0 ? [H.KeyD, H.KeyA, H.KeyW, H.KeyS] : two ? [H.ArrowRight, H.ArrowLeft, H.ArrowUp, H.ArrowDown] : [H.ArrowRight || H.KeyD, H.ArrowLeft || H.KeyA, H.ArrowUp || H.KeyW, H.ArrowDown || H.KeyS]);
    if (p && !m.some(Boolean) && (p.down || !p.touch) && !(two && !p.touch)) { const a = scene.aim(p.x, p.touch ? p.y - 0.08 : p.y); q.x = Math.max(0, Math.min(1, a.x)); q.y = Math.max(0, Math.min(1, a.y)); return a; } const v = dt * 1.35; q.x = Math.max(0, Math.min(1, q.x + ((m[0] ? 1 : 0) - (m[1] ? 1 : 0)) * v)); q.y = Math.max(0, Math.min(1, q.y + ((m[2] ? 1 : 0) - (m[3] ? 1 : 0)) * v)); return { x: q.x, y: q.y };
  });
}
runApp({
  id: 'layang', title: 'Aduan<br>Layangan', duo: 'Berdua, saling putus', levels: LEVELS.map((l, i) => ({ ...l, note: (n) => (n === 2 ? `Duel, duluan ${DUEL} putusan` : ['3 lawan, angin tenang', '5 lawan, angin laut', '6 lawan, bisa dua sekaligus', '7 lawan dan layangan naga'][i]), icon: icon(i) })), colors: TEAM, audio: A, tip: 'Angkat tangan, layangan ikut', outro: 2.4,
  how: (n) => (n === 1 ? 'Layangan mengikuti tanganmu. Silangkan benangmu dengan benang lawan, lalu gesek dengan gerakan cepat sampai putus. Tangkap layangan yang jatuh supaya benangmu pulih.' : 'Layangan mengikuti tangan masing-masing. Silangkan benang, lalu gesek lebih cepat dari temanmu sampai benangnya putus.'),
  keys: (n, t) => (t ? (n === 2 ? 'Geser jari: sisi kiri layar pemain 1, sisi kanan pemain 2.' : 'Geser jari untuk menggerakkan layangan.') : n === 2 ? 'Pemain 1: WASD. Pemain 2: tombol panah.' : 'Gerakkan mouse atau tombol panah.'), start: spawn,
  idle(dt) { d.step(dt, bots.slice(0, d.n).map((b, i) => b.step(dt, d, i))).forEach((e) => scene.on(e)); if (d.done && (fin += dt) > 1.5) { d = new Duel(d.lv, { players: d.n, seed: 1 + Math.floor(Math.random() * 1e6) }); scene.reset(); fin = 0; } },
  step(dt, S) { events(d.step(dt, input(S, dt)), S); const c = d.touchs[0]; A.loop('gesek', 2600 + (c ? c.v * 900 : 0), c ? Math.min(0.22, 0.04 + c.v * 0.1) : 0, 3); A.loop('angin', 350 + Math.abs(d.wind) * 300, d.done ? 0 : 0.05 + Math.abs(d.wind) * 0.06); return d.done ? 'over' : ''; },
  draw(g, W, H, dt, S) { scene.draw(g, W, H, dt, d, S, S.mode === 'menu'); },
  result(S) { if (S.n === 2) return { win: true, title: `Pemain ${d.winner + 1} menang!`, rows: [['Pemain 1', `${d.score[0]} putusan`], ['Pemain 2', `${d.score[1]} putusan`], ['Waktu', fmt(d.t)]], again: 'Tanding lagi' }; const st = d.stars(), k = `st:${d.lv.id}`, best = Math.max(S.store.get(k, 0), st); S.store.set(k, best); return { win: d.win, title: d.win ? 'Langit milikmu!' : 'Layanganmu habis', stars: d.win ? st : undefined, next: d.win, again: d.win ? 'Main lagi' : 'Coba lagi', record: best ? `${best} bintang` : null, rows: [['Lawan putus', `${d.cut} dari ${d.lv.foes}`], ['Layangan ditangkap', d.win && d.got < d.need ? `${d.got}, bintang di ${d.need}` : String(d.got)], ['Benangmu putus', `${d.lostN} kali`], ['Waktu', fmt(d.t)]] }; },
});
if (window.__game) Object.defineProperty(window.__game, 'd', { get: () => d });
