import test from 'node:test';
import assert from 'node:assert/strict';
import { FOES, FINAL_WAVE, wavePlan, unlockedAt, newAt, ORDER, MOVES_INFO, BOONS, rollBoons, modsFrom, reaction, createCombo, grade } from '../waves.js';
import { createBall } from '../moves.js';

test('gelombang: semua musuh dikenal, bos di 5 dan 10, tanpa akhir makin tebal', () => {
  for (let n = 1; n <= 30; n++) { const p = wavePlan(n); assert.ok(p.foes.length > 0 && p.foes.every((k) => FOES[k])); assert.equal(p.boss, n % 5 === 0); assert.equal(p.foes.filter((k) => k === 'boss').length, n % 5 === 0 ? 1 : 0); }
  assert.ok(wavePlan(11).foes.length > wavePlan(1).foes.length); assert.ok(wavePlan(FINAL_WAVE).hpMul > wavePlan(5).hpMul);
  assert.ok(wavePlan(1).arc < wavePlan(9).arc, 'awal datang dari depan saja');
});
test('serangan golem bisa dihindari dengan mundur sejak ancang-ancang (mundur 3 m/dtk, banting di detik 1,5)', () => {
  for (const [k, f] of Object.entries(FOES)) { const need = 1.7 * f.sc + f.hitR - f.stop, can = 3 * (1.5 / f.atk) - 0.45; assert.ok(can > need, `${k}: perlu ${need.toFixed(1)} m, bisa ${can.toFixed(1)} m`); }
});
test('sihir terbuka bertahap, semua terbuka di gelombang 6', () => {
  assert.deepEqual(unlockedAt(1), ['wind', 'punch']); assert.deepEqual(unlockedAt(6).sort(), [...ORDER].sort());
  for (let n = 1; n <= 6; n++) assert.ok(newAt(n).length >= 1); assert.ok(ORDER.every((k) => MOVES_INFO[k].how));
});
test('berkah: tiga berbeda, menghormati batas & sihir yang terbuka', () => {
  for (let i = 0; i < 200; i++) { const r = rollBoons({ twin: 1 }, ['wind', 'punch']); assert.equal(new Set(r).size, 3); assert.ok(!r.includes('twin')); assert.ok(r.every((k) => !BOONS[k].need || ['wind', 'punch'].includes(BOONS[k].need))); }
  assert.deepEqual(rollBoons(Object.fromEntries(Object.entries(BOONS).map(([k, b]) => [k, b.max]))), []);
  const m = modsFrom({ heart: 2, bark: 1, juggler: 1 }); assert.equal(m.maxHp, 150); assert.ok(m.armor < 1 && m.ballCost < 1); assert.ok(modsFrom({ noon: 2 }).sunDelay > 0);
});
test('reaksi, kombo, nilai', () => {
  assert.equal(reaction('bolt', { wet: 1, slow: 0 }).label, 'KONDUKSI'); assert.equal(reaction('punch', { wet: 0, slow: 1 }).label, 'PECAH'); assert.equal(reaction('wind', { wet: 1, slow: 1 }).mul, 1);
  const c = createCombo(5); for (let i = 0; i < 40; i++) c.hit(); assert.equal(c.mult, 5); c.update(5.1); assert.equal(c.n, 0); assert.equal(c.best, 40);
  assert.equal(grade({ cleared: 10, hurt: 40, casts: 50, hits: 45, won: true }), 'S'); assert.equal(grade({ cleared: 0, hurt: 100, casts: 3, hits: 0, won: false }), 'D');
});
test('lempar dari atas: naik (ancang-ancang) tidak melempar, turun sesudahnya melempar; turun tanpa ancang-ancang tidak', () => {
  const go = (b, t, o) => { const ev = []; for (let i = 0; i < t / 0.016; i++) ev.push(...b.update({ dt: 0.016, ...o })); return ev.map((e) => e.type); };
  const ready = () => { const b = createBall(); go(b, 0.4, { palmUp: true }); go(b, 0.6, { fist: true, speed: 0.1, fw: 0 }); assert.equal(b.state, 'locked'); return b; };
  let b = ready(); assert.deepEqual(go(b, 0.2, { fist: true, speed: 2, fw: -0.5, down: -1.9 }), []); assert.deepEqual(go(b, 0.05, { fist: true, speed: 2, fw: 0.2, down: 1.9 }), ['throw']);
  b = ready(); assert.deepEqual(go(b, 0.1, { fist: true, speed: 2, fw: 0.2, down: 1.9 }), [], 'menurunkan tangan saja');
  b = ready(); assert.deepEqual(go(b, 0.3, { fist: true, speed: 3, fw: -3, down: 0 }), [], 'mundur tidak melempar'); assert.deepEqual(go(b, 0.05, { fist: true, speed: 2, fw: 1.8, down: 0 }), ['throw']);
});
