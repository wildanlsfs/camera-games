import test from 'node:test';
import assert from 'node:assert/strict';
import { POSES, synthLandmarks, calibCheck } from '../pose-lib.js';
import { pushHist, bestInWindow, judge, isEarly, resolveWall, starsFor, levelConfig, buildWave, planSpawns, wallScale, WAVE_SIZE, PERFECT, MATCH } from '../wall-logic.js';
import { assignSlots, SlotTracker, calibCheck2, centerX } from '../players.js';

const rngSeq = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const rest = { ang: {} };

test('jendela penilaian: skor terbaik di 0,25 dtk terakhir, bukan yang lebih lama', () => {
  const h = [];
  pushHist(h, 1.0, 95); pushHist(h, 1.5, 40); pushHist(h, 1.7, 80); pushHist(h, 1.95, 30);
  assert.equal(bestInWindow(h, 2.0), 30);              // 95 dan 80 di luar jendela
  assert.equal(bestInWindow(h, 2.0, 0.25 + 0.2), 80);  // jendela lebih lebar menangkap 80
  pushHist(h, 1.9, 77);
  assert.equal(bestInWindow(h, 2.0), 77);
  assert.equal(bestInWindow([], 2), 0);
});
test('riwayat membuang entri tua', () => {
  const h = []; for (let t = 0; t < 5; t += 0.1) pushHist(h, t, 50, 1.2);
  assert.ok(h.length <= 14 && h[0].t >= 3.7);
});
test('ambang cocok, Sempurna, dan senam lebih ramah', () => {
  assert.equal(judge(MATCH.klasik - 1), 'miss'); assert.equal(judge(MATCH.klasik), 'ok');
  assert.equal(judge(PERFECT - 0.1), 'ok'); assert.equal(judge(PERFECT), 'perfect'); assert.equal(judge(100), 'perfect');
  assert.equal(judge(MATCH.senam, 'senam'), 'ok'); assert.ok(MATCH.senam < MATCH.klasik);
  assert.equal(judge(MATCH.senam, 'klasik'), 'miss');
});
test('bonus cepat bila pose sudah benar jauh sebelum dinding sampai', () => {
  assert.equal(isEarly(null, 4, 4), false);
  assert.equal(isEarly(1.0, 4, 4), true);     // 3 dtk sebelum sampai
  assert.equal(isEarly(3.6, 4, 4), false);    // baru 0,4 dtk
});
test('1 pemain: cocok menaikkan combo dan skor, gagal reset combo dan -1 nyawa', () => {
  const st = { combo: 0, lives: 3, variant: 'klasik' };
  let r = resolveWall([{ kind: 'ok' }], st);
  assert.deepEqual([r.outcome, r.combo, r.total, r.lives], ['full', 1, 100, 3]);
  r = resolveWall([{ kind: 'perfect', early: true }], { ...st, combo: 2 });
  assert.equal(r.mult, 3); assert.equal(r.total, (100 + 50 + 30) * 3);
  r = resolveWall([{ kind: 'miss' }], { ...st, combo: 4 });
  assert.deepEqual([r.outcome, r.combo, r.total, r.lives, r.lifeLost], ['none', 0, 0, 2, true]);
  assert.equal(resolveWall([{ kind: 'ok' }], { combo: 9, lives: 3, variant: 'klasik' }).mult, 5);
});
test('senam: gagal tidak mengurangi nyawa', () => {
  const r = resolveWall([{ kind: 'miss' }], { combo: 2, lives: 3, variant: 'senam' });
  assert.equal(r.lives, 3); assert.equal(r.lifeLost, false); assert.equal(r.combo, 0);
});
test('co-op 2P: kedua cocok = kompak, skor per pemain + bonus, tanpa nyawa hilang', () => {
  const r = resolveWall([{ kind: 'ok' }, { kind: 'perfect' }], { combo: 0, lives: 3, variant: 'klasik' });
  assert.equal(r.outcome, 'full'); assert.equal(r.lives, 3); assert.equal(r.combo, 1); assert.equal(r.team, 40);
  assert.deepEqual(r.gains, [140, 190]); assert.equal(r.total, 330);
});
test('co-op 2P: satu gagal = satu nyawa hilang, combo reset, yang cocok tetap dapat skor dasar', () => {
  const r = resolveWall([{ kind: 'ok' }, { kind: 'miss' }], { combo: 3, lives: 3, variant: 'klasik' });
  assert.equal(r.outcome, 'half'); assert.equal(r.lives, 2); assert.equal(r.combo, 0); assert.deepEqual(r.gains, [100, 0]);
  const both = resolveWall([{ kind: 'miss' }, { kind: 'miss' }], { combo: 3, lives: 3, variant: 'klasik' });
  assert.equal(both.lives, 2, 'dua gagal tetap hanya 1 nyawa');
  assert.deepEqual(both.gains, [0, 0]);
});
test('bintang: 9+/10 = 3, 7 = 2, 5 = 1, kurang = 0', () => {
  assert.deepEqual([10, 9, 8, 7, 6, 5, 4, 0].map((n) => starsFor(n)), [3, 3, 2, 2, 1, 1, 0, 0]);
});
test('perspektif: dinding membesar monoton dari kecil ke layar penuh', () => {
  assert.ok(wallScale(0) < 0.12); assert.equal(wallScale(1), 1);
  let prev = 0; for (let p = 0; p <= 1; p += 0.05) { const s = wallScale(p); assert.ok(s > prev); prev = s; }
  assert.ok(wallScale(0.5) < 0.26, 'lambat di jauh, cepat di dekat');
});
test('level: kecepatan naik, pose bertambah (L1 lengan, L2 +miring, L3 +kaki), dinding ganda di level tinggi', () => {
  assert.equal(levelConfig(1).travel, 4);
  assert.ok(levelConfig(2).travel < levelConfig(1).travel && levelConfig(6).travel < levelConfig(3).travel);
  assert.ok(levelConfig(20).travel >= 1.7);
  assert.equal(levelConfig(1).doubleChance, 0); assert.equal(levelConfig(2).doubleChance, 0); assert.ok(levelConfig(4).doubleChance > 0);
  assert.ok(levelConfig(1, 'senam').travel > levelConfig(1).travel);
  assert.equal(levelConfig(1, 'senam').doubleChance, 0);
  const lv = (l) => new Set(buildWave(l, 'klasik', 1, rngSeq(5)).flatMap((w) => w.poses.map((p) => p.level)));
  assert.deepEqual([...lv(1)], [1]);
  assert.ok(![...lv(2)].includes(3) && lv(2).has(2));
  const allL3 = new Set(); for (let s = 1; s < 20; s++) buildWave(3, 'klasik', 1, rngSeq(s)).forEach((w) => allL3.add(w.poses[0].level));
  assert.ok(allL3.has(3));
});
test('gelombang: 10 dinding, 2P punya dua pose, jadwal berurutan, dinding ganda tumpang tindih', () => {
  const w1 = buildWave(1, 'klasik', 1, rngSeq(3)), w2 = buildWave(4, 'klasik', 2, rngSeq(3));
  assert.equal(w1.length, WAVE_SIZE); assert.ok(w1.every((w) => w.poses.length === 1 && !w.chain));
  assert.ok(w2.every((w) => w.poses.length === 2));
  let ids = 0; for (let s = 1; s < 30; s++) buildWave(1, 'klasik', 2, rngSeq(s)).forEach((w) => { if (w.poses[0].id !== w.poses[1].id) ids++; }); assert.ok(ids > 20, 'pose boleh beda');
  const cfg = levelConfig(5), plan = planSpawns(buildWave(5, 'klasik', 1, rngSeq(9)), cfg);
  assert.ok(plan.some((w) => w.chain), 'level 5 punya dinding ganda');
  for (let i = 1; i < plan.length; i++) {
    assert.ok(plan[i].arriveAt > plan[i - 1].arriveAt, 'urutan sampai naik');
    if (plan[i].chain) assert.ok(plan[i].spawnAt < plan[i - 1].arriveAt, 'dinding ganda muncul sebelum yang pertama sampai');
    else assert.ok(plan[i].spawnAt >= plan[i - 1].arriveAt);
  }
  assert.equal(plan[0].arriveAt, cfg.travel);
});

// ---------------------------------------------------------------- 2 pemain
const at = (p, cx) => synthLandmarks(p, { cx: cx * 16 / 9, cy: 0.5, scale: 0.8 }); // cx = posisi layar 0..1
test('assignSlots: orang kiri jadi P1 dan kanan jadi P2', () => {
  assert.deepEqual(assignSlots([null, null], [0.7, 0.3]), [1, 0]);
  assert.deepEqual(assignSlots([null, null], [0.3, 0.7]), [0, 1]);
  assert.deepEqual(assignSlots([null, null], [0.2]), [0, -1]);
  assert.deepEqual(assignSlots([null, null], [0.8]), [-1, 0]);
  assert.deepEqual(assignSlots([null, null], []), [-1, -1]);
});
test('assignSlots stabil: tidak tertukar saat orang bergerak melewati tengah', () => {
  const prev = [0.45, 0.55]; // keduanya dekat tengah
  assert.deepEqual(assignSlots(prev, [0.5, 0.62]), [0, 1]);
  // P1 melangkah ke kanan melewati P2 (urutan x terbalik): penugasan mengikuti orang, bukan urutan
  assert.deepEqual(assignSlots([0.58, 0.62], [0.6, 0.55]), [1, 0]);
  // satu orang hilang: yang tersisa tetap pada slot terdekat
  assert.deepEqual(assignSlots([0.3, 0.7], [0.65]), [-1, 0]);
  assert.deepEqual(assignSlots([0.3, 0.7], [0.4]), [0, -1]);
});
test('SlotTracker 2P: slot tetap bertahan lintas frame dan saat satu orang hilang sesaat', () => {
  const T = new SlotTracker(2, 0.35), a = at(rest, 0.3), b = at(rest, 0.7);
  let r = T.update([b, a], 0, 1);
  assert.ok(Math.abs(centerX(r[0]) - 0.3) < 0.01 && Math.abs(centerX(r[1]) - 0.7) < 0.01);
  assert.equal(T.count(0), 2);
  r = T.update([at(rest, 0.72)], 0.1, 1);               // kiri hilang sesaat
  assert.ok(r[1] && Math.abs(centerX(r[1]) - 0.72) < 0.01);
  assert.equal(T.visible(0, 0.2), true);
  T.update([at(rest, 0.72)], 0.5, 1);
  assert.equal(T.count(0.6), 1);                          // setelah 0.35 dtk kiri dianggap hilang
  r = T.update([at(rest, 0.28), at(rest, 0.72)], 0.7, 1); // kembali ke slot yang sama
  assert.ok(Math.abs(centerX(r[0]) - 0.28) < 0.01); assert.equal(T.count(0.7), 2);
});
test('SlotTracker 1P: ikut orang yang sama bila ada dua orang di kamera', () => {
  const T = new SlotTracker(1); let r = T.update([at(rest, 0.4)], 0, 1);
  r = T.update([at(rest, 0.8), at(rest, 0.42)], 0.1, 1);
  assert.ok(Math.abs(centerX(r[0]) - 0.42) < 0.01);
});
test('kalibrasi 2 orang: butuh keduanya, seluruh badan, jarak cukup', () => {
  const a = at(rest, 0.28), b = at(rest, 0.72);
  assert.equal(calibCheck(synthLandmarks(rest, { cy: 0.5 })).ok, true);
  assert.equal(calibCheck2([a, b]).ok, true, calibCheck2([a, b]).hint);
  assert.equal(calibCheck2([a, null]).code, 'need2');
  assert.match(calibCheck2([a, null]).hint, /Butuh 2 orang/);
  assert.equal(calibCheck2([a, synthLandmarks(rest, { cx: 0.72 * 16 / 9, cy: 0.5, scale: 0.8, vis: { 27: 0.1, 28: 0.1 } })]).code, 'partial');
  assert.equal(calibCheck2([at(rest, 0.45), at(rest, 0.55)]).code, 'close');
});
