import test from 'node:test';
import assert from 'node:assert/strict';
import { trailCurve, createRing, fillRibbon, createPool, particleLook, spawnCount, chargeState, crossedReady } from '../vfx-core.js';

test('kurva trail: kepala penuh, ekor 0; alpha memudar lebih cepat dari lebar', () => {
  assert.deepEqual(trailCurve(0), { w: 1, a: 1 }); assert.equal(trailCurve(1).w, 0); assert.equal(trailCurve(1).a, 0);
  for (const u of [0.2, 0.5, 0.8]) assert.ok(trailCurve(u).a < trailCurve(u).w, `u=${u}`);
  assert.ok(trailCurve(0.5).w > trailCurve(0.7).w);
});
test('ring buffer: kapasitas tetap, timpa tertua, prune berdasarkan umur (panjang tetap lepas dari fps)', () => {
  const r = createRing(8), o = {}; for (let i = 0; i < 20; i++) r.push(i, 0, 0, i * 0.01);
  assert.equal(r.n, 8); r.get(0, o); assert.equal(o.x, 19); r.get(7, o); assert.equal(o.x, 12);
  r.prune(0.19, 0.05); assert.ok(r.n <= 6 && r.n >= 4, `n=${r.n}`);
  // fps rendah (sampel jarang) dan tinggi (rapat) → sama-sama hanya memuat ~life detik
  const lo = createRing(64), hi = createRing(64); for (let i = 0; i < 30; i++) lo.push(i, 0, 0, i / 10); for (let i = 0; i < 60; i++) hi.push(i, 0, 0, i / 30);
  lo.prune(3, 0.5); hi.prune(2, 0.5); const t = {}; lo.get(lo.n - 1, t); const a = 3 - t.t; hi.get(hi.n - 1, t); const b = 2 - t.t; assert.ok(a <= 0.5 && b <= 0.5);
});
test('pita: sisi menghadap kamera (tegak lurus arah & ke-kamera), tidak NaN saat diam', () => {
  const r = createRing(16); for (let i = 0; i < 6; i++) r.push(i * 0.5, 0, 0, i * 0.02);
  const pos = new Float32Array(32 * 3), al = new Float32Array(32), sd = new Float32Array(32), n = fillRibbon(r, 0.1, 0.5, { x: 2, y: 3, z: 5 }, 0.2, pos, al, sd);
  assert.equal(n, 6); const dx = pos[0] - pos[3], dy = pos[1] - pos[4], dz = pos[2] - pos[5];
  assert.ok(Math.abs(dx) < 1e-6, 'sisi tegak lurus arah gerak (sumbu x)'); assert.ok(Math.hypot(dx, dy, dz) > 0.35 && Math.hypot(dx, dy, dz) <= 0.4001, 'lebar penuh di kepala');
  assert.equal(sd[0], 1); assert.equal(sd[1], -1);
  const s = createRing(8); for (let i = 0; i < 4; i++) s.push(1, 1, 1, i * 0.01);
  const p2 = new Float32Array(16 * 3), a2 = new Float32Array(16), s2 = new Float32Array(16); fillRibbon(s, 0.05, 0.5, { x: 0, y: 0, z: 5 }, 0.2, p2, a2, s2);
  assert.ok([...p2.slice(0, 24)].every(Number.isFinite), 'objek diam tidak menghasilkan NaN');
  for (let i = 1; i < n; i++) assert.ok(al[i * 2] <= al[(i - 1) * 2] + 1e-9, 'alpha menurun ke ekor');
});
test('pool partikel: batas maks, swap-remove benar (tak ada yang terlewat), umur habis → mati', () => {
  const p = createPool(5); for (let i = 0; i < 7; i++) p.spawn({ x: i, y: 0, z: 0, life: 0.1 + i * 0.1 });
  assert.equal(p.alive, 5); assert.equal(p.spawn({ x: 0, y: 0, z: 0, life: 1 }), -1);
  // umur: 0.1, 0.2, 0.3, 0.4, 0.5 (yang ke-6 dan ke-7 ditolak karena penuh)
  p.update(0.25); assert.equal(p.alive, 3, 'yang berumur 0.1 dan 0.2 mati'); p.update(0.15); assert.equal(p.alive, 1, 'tersisa yang berumur 0.5');
  const pos = new Float32Array(15), col = new Float32Array(15), sz = new Float32Array(5), al = new Float32Array(5);
  assert.equal(p.fill(pos, col, sz, al), 1); assert.equal(pos[0], 4, 'yang tersisa memang partikel ke-5 (x=4)'); assert.ok(Number.isFinite(sz[0]) && al[0] >= 0 && al[0] <= 1);
  p.update(5); assert.equal(p.alive, 0);
  // semua partikel mati sekaligus saat satu update besar (uji loop swap-remove tidak melewatkan elemen)
  const q = createPool(50); for (let i = 0; i < 50; i++) q.spawn({ x: 0, y: 0, z: 0, life: 0.1 }); q.update(0.5); assert.equal(q.alive, 0);
});
test('partikel: kecepatan, drag eksponensial (tak bergantung fps), gravitasi', () => {
  const run = (dt) => { const p = createPool(2); p.spawn({ x: 0, y: 0, z: 0, vx: 10, life: 5, drag: 2 }); for (let t = 0; t < 1 - 1e-9; t += dt) p.update(dt); const o = new Float32Array(6); p.fill(o, new Float32Array(6), new Float32Array(2), new Float32Array(2)); return o[0]; };
  assert.ok(Math.abs(run(1 / 60) - run(1 / 20)) < 0.35, `${run(1 / 60)} vs ${run(1 / 20)}`);
  const g = createPool(1); g.spawn({ x: 0, y: 5, z: 0, life: 5, grav: 10 }); g.update(1); const o = new Float32Array(3); g.fill(o, new Float32Array(3), new Float32Array(1), new Float32Array(1)); assert.ok(o[1] < 5);
});
test('tampilan partikel: muncul cepat lalu memudar', () => {
  assert.ok(particleLook(0, 0.1, 0).alpha < particleLook(0.1, 0.1, 0).alpha); assert.ok(particleLook(0.9, 0.1, 0).alpha < particleLook(0.3, 0.1, 0).alpha); assert.equal(particleLook(1, 0.1, 0).alpha, 0);
});
test('laju lahir tetap: sisa pecahan dibawa antar frame', () => {
  let carry = 0, total = 0; for (let i = 0; i < 100; i++) { const r = spawnCount(37, 1 / 60, carry); carry = r.carry; total += r.n; } assert.ok(Math.abs(total - 37 * 100 / 60) <= 1);
});
test('tahap charge: level naik monoton sampai 1, ready tepat di minCharge, laju partikel naik; denyut hanya sekali', () => {
  const m = 0.3; let prev = chargeState(0, m);
  for (let c = 0.01; c <= 1.2; c += 0.01) { const s = chargeState(c, m); assert.ok(s.level >= prev.level && s.rate >= prev.rate); prev = s; }
  assert.equal(chargeState(0.29, m).ready, false); assert.equal(chargeState(0.3, m).ready, true); assert.equal(chargeState(5, m).level, 1);
  let fired = 0, p = 0; for (let c = 0; c <= 1; c += 1 / 60) { if (crossedReady(p, c, m)) fired++; p = c; } assert.equal(fired, 1);
});
