import test from 'node:test';
import assert from 'node:assert/strict';
import { PEAKS, buildRoute, Climber, Puppet, handsFromPose, readyCheck, starsFor, STAND, REACH } from '../climb-logic.js';
const DT = 1 / 60;
/** Pemain simulasi berkamera: menggerakkan tangan sungguhan (kecepatan terbatas + getar), bukan perintah langsung. */
function player(peak, { speed = 2.2, pause = 0.25, noise = 0.03, max = 900, dodge = true, natural = false, lag = 0 } = {}) {
  const c = new Climber(peak), p = new Puppet(), n = {}; let s = 'R', wait = 0.5, t = 0; const rnd = (() => { let a = 5; return () => { a = (a * 16807) % 2147483647; return a / 2147483647 - 0.5; }; })(); const evs = {}, q = [];
  while (!c.done && !c.dead && t < max) {
    t += DT; const r = c.rocks[0], gust = c.wind; p.lean = dodge && r && !r.passed && Math.abs(r.x - c.x) < 1.3 ? (r.x >= c.x ? -1 : 1) : 0;
    if (!p.goal && (wait -= DT) <= 0 && !(gust && c.grip.L != null && c.grip.R != null) && !p.lean) { if (!p.reach(c, s, null, !natural)) { s = s === 'L' ? 'R' : 'L'; p.reach(c, s, null, !natural); } s = s === 'L' ? 'R' : 'L'; wait = pause; }
    const o = p.step(DT * speed / 3, c); for (const z of ['L', 'R']) n[z] = { x: o[z].x + rnd() * noise, y: o[z].y + rnd() * noise };
    q.push({ L: { ...n.L }, R: { ...n.R } }); const see = q.length > lag ? q.shift() : q[0]; for (const e of c.step(DT, see)) evs[e.type] = (evs[e.type] || 0) + 1;
  }
  return { c, t, evs };
}
test('jalur utama selalu terjangkau di semua tebing', () => {
  for (const P of PEAKS) { const m = buildRoute(P).filter((h) => h.main); assert.equal(m.at(-1).kind, 'puncak'); assert.ok(m[0].y < STAND + REACH);
    for (let i = 1; i < m.length; i++) { assert.ok(Math.hypot(m[i].x - m[i - 1].x, m[i].y - m[i - 1].y) < 1.75, `${P.id} ${i}`); assert.ok(!(m[i].kind === 'rapuh' && m[i - 1].kind === 'rapuh')); } }
});
test('meraih lalu menarik mengangkat badan; tangan diam tidak memanjat', () => {
  const c = new Climber(PEAKS[0]); for (let i = 0; i < 120; i++) c.step(DT, { L: { x: 0, y: -0.5 }, R: { x: 0, y: -0.5 } }); assert.ok(c.height < 0.01);
  const h = c.holds[0], a = c.shoulder('R'); const up = { x: (h.x - a.x) / REACH, y: (h.y - a.y) / REACH };
  for (let i = 0; i < 30; i++) c.step(DT, { L: { x: 0, y: -0.5 }, R: up }); assert.equal(c.grip.R, h.id); const y0 = c.y;
  for (let i = 0; i < 60; i++) c.step(DT, { L: { x: 0, y: -0.5 }, R: { x: up.x, y: up.y - i / 60 } }); assert.ok(c.y > y0 + 0.2);
});
test('tangan hilang dari kamera tidak menjatuhkan pemain', () => {
  const c = new Climber(PEAKS[0]), h = c.holds[0], a = c.shoulder('R');
  for (let i = 0; i < 30; i++) c.step(DT, { L: null, R: { x: (h.x - a.x) / REACH, y: (h.y - a.y) / REACH } }); for (let i = 0; i < 60; i++) c.step(DT, { L: null, R: null }); assert.equal(c.grip.R, h.id); assert.ok(!c.fall);
});
test('pemain biasa mencapai puncak di tiga tebing pertama', () => { for (const P of PEAKS.slice(0, 3)) { const r = player(P); assert.ok(r.c.done, `${P.id} tinggi ${r.c.best.toFixed(1)} jatuh ${r.c.falls}`); } });
test('gerakan tangan asli (tanpa perintah lepas, jeda kamera 0,13 dtk) tetap sampai puncak', () => { for (const P of PEAKS.slice(0, 3)) { const r = player(P, { natural: true, lag: 8, noise: 0.05, speed: 2 }); assert.ok(r.c.done, `${P.id} maks ${r.c.best.toFixed(1)} jatuh ${r.c.falls} ${JSON.stringify(r.evs)}`); } });
test('pemain bergerak pelan dengan kamera lambat tidak terjebak di bawah', () => { for (const P of PEAKS.slice(0, 2)) { const r = player(P, { natural: true, lag: 14, noise: 0.08, speed: 1.6, pause: 0.6 }); assert.ok(r.c.best > 20, `${P.id} maks ${r.c.best.toFixed(1)}`); } });
test('menggantung satu tangan terlalu lama = jatuh ke pijakan terakhir dan kehilangan satu tali', () => {
  const c = new Climber(PEAKS[0]), p = new Puppet(); let s = 'R', i = 0; while (c.height < 12 && i++ < 9000) { if (!p.goal) { p.reach(c, s); s = s === 'L' ? 'R' : 'L'; } c.step(DT, p.step(DT, c)); } assert.equal(c.cp, 1);
  c.release(c.anchor === 'L' ? 'R' : 'L'); const f = { L: { x: 0, y: -1 }, R: { x: 0, y: -1 } }; f[c.anchor] = { x: 0, y: 0.6 }; let fell = false; for (let k = 0; k < 1200 && !fell; k++) fell = c.step(DT, f).some((e) => e.type === 'land'); assert.ok(fell); assert.equal(c.ropes, 2); assert.ok(Math.abs(c.height - 10) < 0.05);
});
test('batu jatuh bisa dihindari dengan menggeser badan', () => { const sum = (dodge) => PEAKS.slice(1).reduce((n, P) => n + (player(P, { dodge }).evs.rockHit || 0), 0), a = sum(true), b = sum(false); assert.ok(b > 0 && a < b, `${a} vs ${b}`); });
test('landmark kamera: tangan kiri pemain di kiri layar; kalibrasi minta tangan terangkat', () => {
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 1 })); lm[11] = { x: 0.58, y: 0.5, visibility: 1 }; lm[12] = { x: 0.42, y: 0.5, visibility: 1 }; lm[15] = { x: 0.7, y: 0.2, visibility: 1 }; lm[16] = { x: 0.4, y: 0.8, visibility: 1 };
  const h = handsFromPose(lm, 1.33, 0.35); assert.ok(h.L.x < 0 && h.L.y > 0.8); assert.ok(h.R.y < 0); assert.equal(readyCheck(lm, 1.33).ok, false); lm[16] = { x: 0.35, y: 0.2, visibility: 1 }; assert.equal(readyCheck(lm, 1.33).ok, true); assert.equal(readyCheck(null, 1.33).ok, false);
});
test('setelah jatuh selalu ada pegangan yang terjangkau dari tiap pijakan', () => { for (const P of PEAKS) for (let cp = 0; cp * 10 < P.h - 2; cp++) { const c = new Climber(P); c.cp = cp; c.place(); const p = new Puppet(); assert.ok(p.reach(c, 'R') || p.reach(c, 'L'), `${P.id} pijakan ${cp}`); let g = false; for (let i = 0; i < 90 && !g; i++) g = c.step(DT, p.step(DT, c)).some((e) => e.type === 'grab'); assert.ok(g, `${P.id} pijakan ${cp} genggam`); } });
test('bintang', () => { assert.deepEqual([50, 90, 400].map((t) => starsFor(PEAKS[0], t)), [3, 2, 1]); });
if (process.env.BAL) for (const P of PEAKS) for (const [n, o] of [['lambat', { speed: 1.4, pause: 0.8, noise: 0.05 }], ['biasa', {}], ['cepat', { speed: 3, pause: 0.05 }], ['kamera', { natural: true, lag: 8, noise: 0.05, speed: 2 }], ['kamera lambat', { natural: true, lag: 14, noise: 0.08, speed: 1.6, pause: 0.6 }]]) { const r = player(P, o); console.log(P.id, n, r.c.done ? 'PUNCAK' : 'gagal', r.t.toFixed(0) + 'dtk', 'maks ' + r.c.best.toFixed(0), 'genggam ' + r.c.grabs, JSON.stringify(r.evs)); }
