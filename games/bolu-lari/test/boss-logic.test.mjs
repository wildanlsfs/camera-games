import test from 'node:test';
import assert from 'node:assert/strict';
import { createBoss, BOSS_CFG } from '../boss-logic.js';

const C = (o = {}) => ({ dist: 1000, lane: 1, jumped: false, protectedNow: false, clear: true, ...o });
function run(b, secs, c = C(), step = 0.05) { const ev = []; for (let t = 0; t < secs; t += step) ev.push(...b.update(step, c)); return ev; }
function toWindup(b) { run(b, 0.1); run(b, BOSS_CFG.enter + 0.1); assert.equal(b.phase, 'windup'); }

test('boss belum muncul sebelum 1000 m, lalu masuk di 1000 m', () => {
  const b = createBoss();
  assert.equal(BOSS_CFG.firstAt, 1000);
  assert.deepEqual(run(b, 5, C({ dist: 999 })), []);
  assert.equal(b.active, false);
  assert.ok(run(b, .2, C({ dist: 1000 })).includes('enter'));
  assert.equal(b.active, true);
});
test('tidak muncul kalau jalur belum aman (clear=false)', () => {
  const b = createBoss();
  run(b, 5, C({ clear: false }));
  assert.equal(b.active, false);
  assert.ok(run(b, .2, C()).includes('enter'));
});
test('pemain diam di jalur tujuan → kena pukul', () => {
  const b = createBoss(); toWindup(b);
  const ev = run(b, b.windupTime + BOSS_CFG.punch + .2);
  assert.ok(ev.includes('punch') && ev.includes('hit-player'));
  assert.equal(b.active, false);
});
test('pindah jalur → pukulan meleset, boss pusing', () => {
  const b = createBoss(); toWindup(b);
  const ev = run(b, b.windupTime + BOSS_CFG.punch + .2, C({ lane: 2 }));
  assert.ok(ev.includes('dodged') && ev.includes('dizzy'));
  assert.equal(b.phase, 'dizzy');
});
test('perisai/roket menahan pukulan tanpa game over', () => {
  const b = createBoss(); toWindup(b);
  const ev = run(b, b.windupTime + BOSS_CFG.punch + .2, C({ protectedNow: true }));
  assert.ok(ev.includes('blocked') && !ev.includes('hit-player'));
});
function toDizzy(b) { toWindup(b); run(b, b.windupTime + BOSS_CFG.punch + .1, C({ lane: 2 })); assert.equal(b.phase, 'dizzy'); }
test('lompat terlalu dini (boss masih mendekat) tidak memukul', () => {
  const b = createBoss(); toDizzy(b);
  assert.deepEqual(b.update(.05, C({ jumped: true })), []);
  assert.equal(b.hp, BOSS_CFG.hp);
});
test('lompat saat pusing memukul boss; 3 pukulan = kalah + hadiah siklus berikutnya lebih cepat', () => {
  const b = createBoss(); const w0 = b.windupTime; toDizzy(b);
  for (let i = 0; i < BOSS_CFG.hp; i++) {
    run(b, BOSS_CFG.dizzyArrive + .05);
    assert.ok(b.canBeHit);
    const ev = b.update(.05, C({ jumped: true }));
    assert.ok(ev.includes('boss-hit'));
    if (i < BOSS_CFG.hp - 1) { assert.equal(b.phase, 'hurt'); run(b, BOSS_CFG.hurt + .1, C({ lane: 2 })); run(b, b.windupTime + BOSS_CFG.punch + .1, C({ lane: 0 })); assert.equal(b.phase, 'dizzy'); }
    else { assert.ok(ev.includes('defeated')); assert.equal(b.phase, 'defeated'); }
  }
  assert.ok(run(b, BOSS_CFG.defeated + .1).includes('leave'));
  assert.equal(b.active, false);
  assert.ok(b.windupTime < w0);
  assert.equal(b.nextAt, 2000);
  assert.deepEqual(run(b, 3, C({ dist: 1999 })), []);
});
test('pusing habis tanpa dipukul → boss menyerang lagi dengan jalur baru', () => {
  const b = createBoss(); toDizzy(b);
  const ev = run(b, BOSS_CFG.dizzy + .2, C({ lane: 0 }));
  assert.ok(ev.includes('recovered'));
  assert.equal(b.phase, 'windup'); assert.equal(b.target, 0);
});
test('aba-aba tidak pernah lebih cepat dari batas minimum', () => {
  const b = createBoss(); b.defeats = 99;
  assert.equal(b.windupTime, BOSS_CFG.windup[1]);
});
