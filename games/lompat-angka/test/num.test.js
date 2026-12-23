import test from 'node:test'; import assert from 'node:assert/strict';
import { LEVELS, ROUNDS, Pond, HopReader, Bot, makeSet, pool, rng } from '../num-logic.js'; import { fakeLm } from '../kit.js';
const DT = 1 / 30, ASP = 4 / 3; let z = 9; const jit = () => { z = (z * 16807) % 2147483647; return (z / 2147483647 - 0.5) * 0.008; };
const REST = { L: { x: -0.8, y: -1.5 }, R: { x: 0.8, y: -1.5 } }, UP = { L: { x: -0.6, y: 1.2 }, R: { x: 0.6, y: 1.2 } }, LEFT = { L: { x: -1.9, y: 0 }, R: REST.R }, RIGHT = { L: REST.L, R: { x: 1.9, y: 0 } };
const run = (lv, o = {}, n = 1, seed = 1) => { const s = new Pond(lv, { players: n, seed }), b = [0, 1].map((i) => new Bot({ ...o, seed: seed + i * 9 })); let t = 0; while (!s.done && t < 600) { t += DT; s.step(DT, b.slice(0, n).map((x, i) => x.step(DT, s, i))); } return s; };
test('kunci jawaban benar dan tiap soal bisa dicapai dengan melompat di dalam kolam', () => {
  for (const lv of LEVELS) for (const hard of [false, true]) for (const q of pool(lv.id, hard)) {
    const want = { '+': q.a + q.b, '-': q.a - q.b, x: q.a * q.b }[q.op]; assert.equal(q.ans, want, q.text); assert.ok(q.ans >= 0 && q.ans <= lv.max && q.from >= 0 && q.from <= lv.max && q.ans !== q.from, q.text); assert.equal(Math.abs(q.ans - q.from) % q.step, 0); assert.equal(Math.abs(q.ans - q.from) / q.step, q.op === 'x' ? q.a : q.b, 'jumlah lompatan = angka kedua, atau angka pertama pada perkalian');
  }
});
test('satu permainan berisi soal yang berbeda, campur memuat tambah dan kurang', () => {
  for (const lv of LEVELS) for (let s = 1; s < 60; s++) { const L = makeSet(lv.id, rng(s)); assert.equal(L.length, ROUNDS); assert.equal(new Set(L.map((q) => q.text)).size, ROUNDS); }
  const ops = new Set(); for (let s = 1; s < 10; s++) makeSet('campur', rng(s)).forEach((q) => ops.add(q.op)); assert.deepEqual([...ops].sort(), ['+', '-']);
});
test('selalu bisa selesai, juga bila sering salah, dan bintang mengikuti jawaban pertama', () => {
  for (const lv of LEVELS) for (let s = 1; s < 9; s++) { const a = run(lv, { slip: 0 }, 1, s); assert.ok(a.done && a.stars() === 3 && a.p[0].first === ROUNDS, lv.id); const b = run(lv, { slip: 1 }, 1, s); assert.ok(b.done && b.p[0].score === ROUNDS && b.stars() < 3, lv.id); }
});
test('jawaban salah: tercebur, kembali ke angka awal, dan bantuan muncul', () => {
  const s = new Pond(LEVELS[0], { seed: 4 }), p = s.p[0], q = s.q, wait = (n, a = {}) => { let e = []; for (let i = 0; i < n; i++) e = e.concat(s.step(DT, [i ? {} : a])); return e; };
  assert.equal(wait(5, { ok: true }).length, 0, 'menjawab tanpa melompat diabaikan'); const d = q.b === 1 ? 2 : 1; for (let i = 0; i < d; i++) wait(20, { hop: 1 }); assert.equal(p.at, q.from + d);
  assert.ok(wait(5, { ok: true }).some((e) => e.type === 'wrong')); wait(70); assert.equal(p.at, q.from); assert.ok(p.help && !p.arcs.length); assert.equal(s.k, 0, 'soal yang sama diulang');
});
test('mundur menghapus jejak lompatan, tepi kolam menahan', () => {
  const s = new Pond(LEVELS[0], { seed: 2 }), p = s.p[0], go = (d) => { let e = []; for (let i = 0; i < 20; i++) e = e.concat(s.step(DT, [i ? {} : { hop: d }])); return e; }; go(1); go(1); assert.equal(p.arcs.length, 2); go(-1); assert.equal(p.arcs.length, 1); for (let i = 0; i < 14; i++) go(-1); assert.equal(p.at, 0); assert.ok(go(-1).some((e) => e.type === 'edge'));
});
test('berdua: soal sama, yang lebih dulu benar mendapat nilai', () => { for (const lv of LEVELS) { const s = run(lv, {}, 2, 3); assert.ok(s.done); assert.equal(s.p[0].score + s.p[1].score, ROUNDS); } });
/** Memutar gerakan lewat landmark tiruan pada fps kamera tertentu; f(t) memberi pose. */
const play = (r, secs, f, fps) => { const c = { hop: 0, ok: 0, dir: new Set() }; let cam = 9, lm = null; for (let t = 0; t < secs; t += DT) { cam += DT; if (cam >= 1 / fps) { cam = 0; lm = fakeLm({ ...f(t), j: jit }); } const q = r.update(lm, ASP, DT); c.hop += q.hop ? 1 : 0; c.ok += q.ok ? 1 : 0; if (q.dir) c.dir.add(q.dir); } return c; };
const fresh = (o = REST) => { const r = new HopReader(); for (let i = 0; i < 40; i++) r.update(fakeLm({ ...o, j: jit }), ASP, DT, true); return r; };
const jump = (t, every, h) => { const k = t % every; return k < 0.2 ? { dy: (k / 0.2) * 0.25 } : k < 0.6 ? { dy: -h * Math.sin(((k - 0.2) / 0.4) * Math.PI) } : {}; };
test('lompatan terhitung tepat satu-satu pada kamera 12, 15, dan 30 fps', () => { for (const fps of [12, 15, 30]) for (const h of [0.5, 0.8, 1.2]) { const c = play(fresh(), 10, (t) => ({ ...REST, ...jump(t, 1, h) }), fps); assert.ok(Math.abs(c.hop - 10) <= 1, `${fps} fps tinggi ${h}: ${c.hop}`); assert.equal(c.ok, 0); } });
test('berdiri, jongkok pelan, dan melangkah maju mundur bukan lompatan', () => {
  assert.equal(play(fresh(), 8, () => REST, 15).hop, 0); assert.equal(play(fresh(), 8, (t) => ({ ...REST, dy: 0.12 * Math.sin(t * 5) }), 15).hop, 0); assert.equal(play(fresh(), 8, (t) => ({ ...REST, sw: 0.16 + 0.03 * Math.sin(t * 0.8) }), 15).hop, 0);
});
test('satu tangan ke samping mengubah arah, dua tangan ke atas menjawab sekali', () => {
  let c = play(fresh(), 1.5, () => LEFT, 15); assert.deepEqual([...c.dir], [-1]); assert.equal(c.ok + c.hop, 0); c = play(fresh(), 1.5, () => RIGHT, 15); assert.deepEqual([...c.dir], [1]); c = play(fresh(), 3, () => UP, 15); assert.equal(c.ok, 1); assert.equal(c.hop + c.dir.size, 0);
  c = play(fresh(), 6, (t) => (t % 3 < 1.5 ? UP : REST), 15); assert.equal(c.ok, 2); c = play(fresh(UP), 0.5, () => UP, 15); assert.equal(c.ok, 0);
});
test('melompat sambil mengayun tangan tidak dianggap menjawab', () => { const c = play(fresh(), 8, (t) => ({ ...(t % 1 > 0.2 && t % 1 < 0.6 ? UP : REST), ...jump(t, 1, 0.8) }), 15); assert.equal(c.ok, 0); assert.ok(c.hop >= 7); });
