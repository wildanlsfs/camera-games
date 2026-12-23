import { LEVELS, ROUNDS, Pond, HopReader, Bot } from './num-logic.js';
import { Scene, TEAM } from './scene.js';
import { runApp, makeAudio, fmt } from './kit.js';
const A = makeAudio('lompat-angka'), scene = new Scene(); let s = null, bots = [], rd = [], q = [{}, {}], hold = [0, 0], fin = 0;
const seed = () => 1 + Math.floor(Math.random() * 1e6), SYM = ['+', '−', '±', '×'], COL = ['#5cb85f', '#2f8f96', '#e8a020', '#e8693f'];
const icon = (i) => `<svg viewBox="0 0 44 44" preserveAspectRatio="xMidYMid slice"><rect width="44" height="44" fill="${COL[i]}"/><path d="M5 37Q13 20 22 37Q31 20 39 37" stroke="#fff" stroke-opacity=".55" stroke-width="2.500" fill="none" stroke-linecap="round"/><text x="22" y="26" font-family="Baloo 2,sans-serif" font-weight="800" font-size="28" fill="#fff" text-anchor="middle">${SYM[i]}</text></svg>`;
// membacakan soal dan hitungan bila perangkat punya suara bahasa Indonesia
let voice = null; const pick = () => { try { voice = speechSynthesis.getVoices().find((v) => /^id/i.test(v.lang)) || null; } catch (_) {} }; try { pick(); speechSynthesis.addEventListener('voiceschanged', pick); } catch (_) {}
const speak = (t, cut = true) => { if (!voice || A.muted) return; try { if (cut) speechSynthesis.cancel(); const x = new SpeechSynthesisUtterance(t); x.voice = voice; x.lang = voice.lang; x.rate = 0.95; speechSynthesis.speak(x); } catch (_) {} };
const help = (k) => (k.op === 'x' ? `Mulai dari 0, lompat maju ${k.a} kali. Tiap lompatan ${k.b} daun.` : `Mulai dari ${k.a}, lompat ${k.op === '+' ? 'maju' : 'mundur'} ${k.b} kali.`);
const spawn = (S) => { s = new Pond(LEVELS[S.lv], { players: S.n, seed: seed() }); scene.reset(); bots = [0, 1].map((i) => new Bot({ seed: i + 3, pace: 0.9 })); if (S.mode !== 'calib' || rd.length !== 2) rd = [new HopReader(), new HopReader()]; q = [{}, {}]; hold = [0, 0]; fin = 0; asked = false; };
let asked = false;
function events(evs, S) {
  for (const e of evs) { scene.on(e); const who = S.n === 2 && e.p ? `Pemain ${e.p.i + 1}: ` : ''; switch (e.type) {
    case 'ask': speak(e.q.say); S.say(e.q.op === '-' ? 'Lompat mundur' : e.q.op === '+' ? 'Lompat maju' : 'Lompat maju', 1.6); break;
    case 'hop': A.tone(300, 620, 0.16, 0.15); if (S.n === 1 && (s.lv.count || e.p.help)) speak(String(e.n)); break; case 'land': A.hiss(900, 300, 0.16, 0.16); break; case 'turn': A.tone(500, 560, 0.06, 0.08); break; case 'edge': A.tone(220, 180, 0.12, 0.12); S.say('Itu daun terakhir, ke arah sebaliknya', 1.4); break;
    case 'right': A.chord([523, 659, 784, 1047], 0.08, 0.35, 0.16); speak(`Benar. ${e.q.say} sama dengan ${e.q.ans}`); S.say(`${who}Benar! ${e.q.text} = ${e.q.ans}`, 2.2, true); break;
    case 'wrong': A.hiss(900, 220, 0.6, 0.4, 0.6); S.say(`${who}Belum pas, ini angka ${e.at}`, 1.8); break; case 'back': S.say(help(s.q), 5); if (S.n === 1) speak(help(s.q)); break; case 'end': S.say('Semua soal selesai!', 2); break;
  } }
}
function input(S, dt) { return s.p.map((p, i) => { if (S.src === 'cam') { const r = rd[i].update(S.lm(i), S.aspect, dt); hold[i] = p.at === s.q.from ? 0 : r.hold; return { hop: r.hop, dir: r.dir, ok: r.ok }; } const a = q[i]; q[i] = {}; return a; }); }
runApp({
  id: 'lompat-angka', title: 'Lompat<br>Angka', duo: 'Berdua, adu cepat', levels: LEVELS.map((l, i) => ({ ...l, icon: icon(i) })), colors: TEAM, audio: A, tip: 'Berdiri tegak, turunkan tangan', outro: 1.6,
  how: (n) => (n === 1 ? 'Melompat di tempat untuk maju satu daun. Rentangkan satu tangan ke samping untuk berganti arah. Angkat kedua tangan kalau sudah sampai di jawabannya.' : 'Soalnya sama, siapa cepat dan tepat? Melompat untuk maju, rentangkan satu tangan untuk berganti arah, angkat kedua tangan untuk menjawab.'),
  keys: (n, t) => (t ? 'Ketuk panah untuk melompat, lalu Jawab.' : n === 2 ? 'Pemain 1: A D lompat, W jawab. Pemain 2: panah kiri kanan, panah atas jawab.' : 'Panah kiri kanan melompat, spasi menjawab.'),
  start: spawn,
  key(c, S) { const two = S.n === 2, set = (i, a) => { q[i] = a; }; if (c === 'KeyA') set(0, { hop: -1 }); if (c === 'KeyD') set(0, { hop: 1 }); if (c === 'KeyW') set(0, { ok: true }); const j = two ? 1 : 0; if (c === 'ArrowLeft') set(j, { hop: -1 }); if (c === 'ArrowRight') set(j, { hop: 1 }); if (c === 'ArrowUp' || c === 'Enter' || (c === 'Space' && !two)) set(j, { ok: true }); },
  press(p, S) { if (S.src === 'cam') return; const a = scene.hit(p.x, p.y, s); if (a) q[a.i] = a; },
  idle(dt) { s.step(dt, bots.slice(0, s.n).map((b, i) => b.step(dt, s, i))).forEach((e) => scene.on(e)); if (s.done && (fin += dt) > 1) { s = new Pond(s.lv, { players: s.n, seed: seed() }); fin = 0; } },
  step(dt, S) { if (!asked) { asked = true; events([{ type: 'ask', q: s.q }], S); } events(s.step(dt, input(S, dt)), S); return s.done ? 'over' : ''; },
  draw(g, W, H, dt, S) { if (S.mode === 'count' && S.src === 'cam') rd.forEach((r, i) => i < S.n && r.update(S.lm(i), S.aspect, dt, true)); scene.draw(g, W, H, dt, s, S, S.mode === 'menu', S.mode === 'play' && S.src === 'cam' ? hold : [0, 0]); },
  result(S) {
    const [a, b] = s.p; if (S.n === 2) return { win: true, title: a.score === b.score ? 'Seri!' : `Pemain ${a.score > b.score ? 1 : 2} menang!`, rows: [['Pemain 1', `${a.score} benar`], ['Pemain 2', `${b.score} benar`], ['Waktu', fmt(s.t)]], again: 'Tanding lagi' };
    const st = s.stars(), k = `st:${s.lv.id}`, best = Math.max(S.store.get(k, 0), st); S.store.set(k, best); return { win: true, title: st === 3 ? 'Hebat sekali!' : 'Selesai!', stars: st, next: true, record: `${best} bintang`, rows: [['Benar sejak awal', `${a.first} dari ${ROUNDS}`], ['Lompatan', a.hops], ['Waktu', fmt(s.t)]] };
  },
});
if (window.__game) Object.defineProperty(window.__game, 's', { get: () => s });
