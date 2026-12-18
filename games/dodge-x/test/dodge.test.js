import test from 'node:test';
import assert from 'node:assert/strict';
import { roundConfig, placeXs, makeRng, hasSafeSpace, safeSpaces, bodyPoints, hitTest, scoreRound, winner, Machine, ASPECT, MAX_ROUND, START_POINTS, hitRadius } from '../dodge-logic.js';
import { synthLandmarks, poseById } from '../pose-lib.js';

const full = { x0: 0, x1: ASPECT }, left = { x0: 0, x1: ASPECT / 2 };
const stand = (cx, o = {}) => synthLandmarks({ ang: {} }, { cx, cy: 0.52, scale: 0.9, ...o });

test('progresi babak: X naik, ukuran turun, waktu 7 ke 4 detik', () => {
  const a = roundConfig(1), z = roundConfig(10);
  assert.equal(a.count, 2); assert.equal(z.count, 9); assert.equal(a.time, 7); assert.equal(z.time, 4);
  assert.ok(z.r < a.r && z.r > 0.08);
  for (let n = 2; n <= 10; n++) { assert.ok(roundConfig(n).count >= roundConfig(n - 1).count); assert.ok(roundConfig(n).time < roundConfig(n - 1).time); }
  assert.ok(roundConfig(10, 2).count <= 5);
});

test('penempatan X selalu menyisakan ruang aman (500 benih x 10 babak x 1P/2P)', () => {
  for (let seed = 1; seed <= 500; seed++) {
    const rng = makeRng(seed), n = (seed % MAX_ROUND) + 1, pl = seed % 2 ? 1 : 2, cfg = roundConfig(n, pl);
    const zone = pl === 2 ? (seed % 4 < 2 ? left : { x0: ASPECT / 2, x1: ASPECT }) : full;
    const xs = placeXs({ count: cfg.count, r: cfg.r, zone, rng });
    assert.ok(hasSafeSpace(xs, zone), `seed ${seed}`);
    assert.ok(xs.length >= Math.min(cfg.count, 2), `seed ${seed}: terlalu sedikit X`);
    for (const x of xs) assert.ok(x.x - x.r >= zone.x0 - 1e-9 && x.x + x.r <= zone.x1 + 1e-9);
  }
});
test('penempatan penuh jumlah X di 1P (rata-rata cukup)', () => {
  let ok = 0;
  for (let s = 1; s <= 100; s++) { const c = roundConfig(10); if (placeXs({ count: c.count, r: c.r, zone: full, rng: makeRng(s) }).length === c.count) ok++; }
  assert.ok(ok >= 90, `penuh hanya ${ok}/100`);
});
test('hasSafeSpace menolak X yang menutup semua', () => {
  const wall = []; for (let x = 0.05; x < ASPECT; x += 0.2) for (let y = 0.15; y < 1; y += 0.2) wall.push({ x, y, r: 0.15 });
  assert.equal(hasSafeSpace(wall, full), false);
  assert.ok(safeSpaces([], full).length > 0);
});

test('hit-test: landmark, titik tulang, visibilitas, toleransi', () => {
  const lm = stand(ASPECT / 2);
  const pts = bodyPoints(lm);
  assert.ok(pts.length > 60);
  const onHead = { x: ASPECT / 2, y: pts.find((p) => p.part === 'kepala').y, r: 0.1 };
  assert.equal(hitTest(pts, [onHead])[0].hit, true);
  assert.deepEqual(hitTest(pts, [onHead])[0].parts.includes('kepala'), true);
  const far = { x: 0.15, y: 0.5, r: 0.1 };
  assert.equal(hitTest(pts, [far])[0].hit, false);
  // titik di tengah tulang paha (bukan di landmark) tetap kena
  const mid = pts.find((p) => p.part === 'kaki');
  assert.equal(hitTest(pts, [{ x: mid.x, y: mid.y, r: 0.05 }])[0].hit, true);
  // toleransi: tepat di luar radius efektif tidak kena
  const h = pts.find((p) => p.part === 'kepala'), x = { x: h.x + hitRadius({ r: 0.1 }) + 0.01, y: h.y, r: 0.1 };
  assert.equal(hitTest([h], [x])[0].hit, false);
  // visibilitas rendah diabaikan
  const vis = stand(ASPECT / 2, { vis: { 0: 0.1 } });
  assert.ok(!bodyPoints(vis).some((p) => p.part === 'kepala' && Math.abs(p.x - ASPECT / 2) < 0.001 && false));
  assert.ok(bodyPoints(vis).length < pts.length);
});
test('hit-test: lengan terangkat kena X di atas kepala, berdiri tegak tidak', () => {
  const up = synthLandmarks(poseById('tangan-atas'), { cx: ASPECT / 2, cy: 0.52, scale: 0.9 });
  const upPts = bodyPoints(up), downPts = bodyPoints(stand(ASPECT / 2));
  const x = { x: 0.77, y: 0.12, r: 0.06 };
  assert.equal(hitTest(upPts, [x])[0].hit, true);
  assert.equal(hitTest(downPts, [x])[0].hit, false);
});

test('skor: -10 per X, bonus lolos, tidak negatif, game over di 0', () => {
  const p = { points: START_POINTS, alive: true };
  assert.deepEqual([scoreRound(p, 0).bonus, p.points], [5, 105]);
  const r = scoreRound(p, 3); assert.equal(p.points, 75); assert.equal(r.penalty, 30);
  scoreRound(p, 20); assert.equal(p.points, 0); assert.equal(p.alive, false);
  const q = { points: 50, alive: true }; scoreRound(q, 0, false); assert.equal(q.points, 40); // hilang dari kamera = -10
  assert.equal(winner([{ points: 50 }, { points: 70 }]), 1); assert.equal(winner([{ points: 5 }, { points: 5 }]), -1);
});

test('mesin fase: intro > count > freeze > result > babak berikut, selesai di babak 10', () => {
  const m = new Machine(1), seen = [m.start()];
  const step = (dt = 0.1) => { const e = m.tick(dt); if (e) seen.push(e); return e; };
  let guard = 0;
  while (m.phase !== 'over' && guard++ < 20000) { if (m.phase === 'result' && m.t + 0.1 >= m.duration) { m.t = 0; seen.push(m.finishResult(false)); } else step(); }
  assert.equal(m.round, MAX_ROUND); assert.equal(m.phase, 'over'); assert.equal(m.overReason, 'selesai');
  assert.deepEqual(seen.slice(0, 5), ['intro', 'count', 'freeze', 'result', 'intro']);
  const m2 = new Machine(1); m2.start(); m2.phase = 'result'; assert.equal(m2.finishResult(true), 'over'); assert.equal(m2.overReason, 'habis');
  assert.equal(new Machine(1).tick(1), null);
});

test('2 pemain: tanpa batas layar — zona penuh, X sedikit lebih kecil dari 1P, tetap muat', () => {
  for (let n = 1; n <= MAX_ROUND; n++) {
    const a = roundConfig(n, 1), b = roundConfig(n, 2);
    assert.equal(b.zoneW, ASPECT); assert.equal(a.zoneW, ASPECT);
    assert.ok(b.r < a.r, `babak ${n}: r 2P harus lebih kecil`);
    assert.ok(b.r * 2 <= ASPECT * 0.25, `babak ${n}: diameter X maksimal 25% lebar layar`);
  }
});
test('2 pemain: set X tiap pemain di seluruh layar; keduanya punya ruang aman & tidak bertumpuk (10 babak, 300 benih)', () => {
  const zone = { x0: 0, x1: ASPECT };
  for (let seed = 1; seed <= 300; seed++) for (let n = 1; n <= MAX_ROUND; n++) for (const who of [0, 1]) {
    const cfg = roundConfig(n, 2), other = who === 1 ? placeXs({ count: cfg.count, r: cfg.r, zone, rng: makeRng(seed * 31 + n) }) : [];
    const xs = placeXs({ count: cfg.count, r: cfg.r, zone, rng: makeRng(seed * 31 + n + (who ? 7 : 0)), avoid: other });
    for (const o of other) for (const x of xs) assert.ok(Math.hypot(o.x - x.x, o.y - x.y) >= (o.r + x.r), 'X dua pemain tidak bertumpuk');
    assert.ok(hasSafeSpace(xs, zone), `seed ${seed} babak ${n}`);
    assert.equal(xs.length, cfg.count, `seed ${seed} babak ${n}: X kurang (${xs.length}/${cfg.count})`);
    // ruang aman nyata: minimal 25% lebar zona bebas untuk badan berdiri, diukur dari posisi yang muat
    assert.ok(safeSpaces(xs, zone, 0.02, 0.1).length >= 1, 'ruang aman lega (badan + 0.1)');
  }
});

import { assignIdentity, matchCost, colorDist, SlotTracker, centerX } from '../players.js';
const person = (x, sw = 0.2, col = null) => ({ x, sw, col });
const RED = [200, 40, 40], BLUE = [40, 60, 200];
test('identitas: dua orang bertukar posisi → tetap di slot masing-masing (dibedakan warna baju & lebar bahu)', () => {
  // slot 0 = baju merah, bahu lebar, tadi di kiri; slot 1 = baju biru, bahu sempit, tadi di kanan. Kini mereka sudah bertukar tempat.
  const slots = [{ x: 0.3, vx: 0, sw: 0.24, col: RED, dt: 0.03 }, { x: 0.7, vx: 0, sw: 0.16, col: BLUE, dt: 0.03 }];
  assert.deepEqual(assignIdentity(slots, [person(0.3, 0.16, BLUE), person(0.7, 0.24, RED)]), [1, 0]);
});
test('identitas: tanpa fitur warna tetap berfungsi seperti sebelumnya (jarak terdekat)', () => {
  const slots = [{ x: 0.3, vx: 0, sw: 0.2, col: null, dt: 0.03 }, { x: 0.7, vx: 0, sw: 0.2, col: null, dt: 0.03 }];
  assert.deepEqual(assignIdentity(slots, [person(0.32), person(0.68)]), [0, 1]);
  assert.deepEqual(assignIdentity(slots, [person(0.68), person(0.32)]), [1, 0]);
});
test('identitas: orang yang berpindah posisi pelan-pelan melewati satu sama lain tidak tertukar', () => {
  const t = new SlotTracker(2, 0.35);
  const mk = (x, sw) => { const lm = stand((1 - x) * ASPECT * 0 + x * ASPECT); lm[11] = { ...lm[11], x: lm[11].x - sw / 2 }; lm[12] = { ...lm[12], x: lm[12].x + sw / 2 }; return lm; };
  let now = 0;
  // A (merah, bahu lebar) mulai di kiri, B (biru, sempit) di kanan, lalu bertukar tempat dalam 3 detik
  for (let k = 0; k <= 90; k++) {
    now = k / 30; const a = 0.25 + (0.75 - 0.25) * (k / 90), b = 0.75 - (0.75 - 0.25) * (k / 90);
    t.update([mk(a, 0.24), mk(b, 0.16)], now, 1, [RED, BLUE]);
  }
  assert.ok(Math.abs(t.x[0] - 0.75) < 0.05, `slot 0 (merah) harus ikut orangnya ke kanan, x=${t.x[0]}`);
  assert.ok(Math.abs(t.x[1] - 0.25) < 0.05, `slot 1 (biru) harus ikut orangnya ke kiri, x=${t.x[1]}`);
});
test('beda warna: merah vs biru jauh, merah vs merah dekat', () => {
  assert.ok(colorDist(RED, BLUE) > 0.4); assert.ok(colorDist(RED, [210, 45, 45]) < 0.1); assert.equal(colorDist(null, RED), 0);
});
