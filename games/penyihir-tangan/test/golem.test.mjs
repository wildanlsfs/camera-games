import test from 'node:test';
import assert from 'node:assert/strict';
import { FIELDS, IDLE, walkPose, attackPose, attackGlow, ATTACK, ATTACK_KEYS, hurtPose, HURT_T, deathPose, DEATH_T, spawnPose, SPAWN_T, idlePose, sample, addDelta } from '../golem-anim.js';

const finite = (p) => FIELDS.every((f) => Number.isFinite(p[f]));
const maxStep = (fn, T, n = 400) => { let m = 0, prev = fn(0); for (let i = 1; i <= n; i++) { const p = fn((T * i) / n); for (const f of FIELDS) m = Math.max(m, Math.abs(p[f] - prev[f])); prev = p; } return m; };

test('semua pose berisi angka berhingga di seluruh durasi', () => {
  for (let t = 0; t <= 2.4; t += 0.02) assert.ok(finite(attackPose(t)), `attack ${t}`);
  for (let t = 0; t <= 1; t += 0.02) assert.ok(finite(walkPose(t)) && finite(idlePose(t * 5)));
  for (let t = 0; t <= DEATH_T + 0.5; t += 0.02) assert.ok(finite(deathPose(t)));
  for (let t = 0; t <= SPAWN_T + 0.3; t += 0.02) assert.ok(finite(spawnPose(t)));
  for (let t = 0; t <= HURT_T + 0.2; t += 0.01) assert.ok(finite(hurtPose(t)));
});
test('siklus jalan mulus: awal = akhir, kaki bergantian (kiri maju saat kanan mundur)', () => {
  const a = walkPose(0), b = walkPose(1); for (const f of FIELDS) assert.ok(Math.abs(a[f] - b[f]) < 1e-9, f);
  const q = walkPose(0.25); assert.ok(q.llh * q.lrh < 0, 'ayunan kaki berlawanan');
  assert.ok(Math.abs(walkPose(0.25).llh + walkPose(0.75).llh) < 1e-6, 'simetris setengah siklus');
});
test('serangan punya tahap berurutan: antisipasi (mundur) → angkat → banting cepat → dampak → pulih ke diam', () => {
  const ant = attackPose(ATTACK.anticT), up = attackPose(ATTACK.topT), hit = attackPose(ATTACK.impactT + 0.12), end = attackPose(ATTACK.total);
  assert.ok(ant.alx > IDLE.alx + 0.3, 'antisipasi: lengan ditarik ke belakang');
  assert.ok(up.alx < -2.4 && up.arx < -2.4, 'lengan terangkat tinggi di atas kepala');
  assert.ok(hit.alx > up.alx + 1.5, 'lengan sudah turun saat dampak');
  for (const f of FIELDS) assert.ok(Math.abs(end[f] - IDLE[f]) < 1e-6, `pulih ${f}`);
  assert.ok(ant.drop < 0, 'berjongkok saat antisipasi');
  assert.ok(ATTACK.anticT < ATTACK.topT && ATTACK.topT < ATTACK.impactT && ATTACK.impactT < ATTACK.total);
});
test('prinsip: menumpuk LAMBAT, melepas SANGAT CEPAT', () => {
  const windup = ATTACK.topT - ATTACK.anticT, slam = ATTACK.impactT - ATTACK.topT;
  assert.ok(slam < windup * 0.2, `banting ${slam}s vs penumpukan ${windup}s`);
  const avg = (a, b) => Math.abs(attackPose(b).alx - attackPose(a).alx) / (b - a);
  assert.ok(avg(ATTACK.topT, ATTACK.impactT) > 5 * avg(ATTACK.anticT, ATTACK.topT), 'kecepatan rata-rata banting > 5x penumpukan');
  // dan juga di titik tercepat saat mengangkat, banting tetap lebih cepat
  const peakUp = Math.max(...Array.from({ length: 40 }, (_, i) => { const a = ATTACK.anticT + i * 0.02; return avg(a, a + 0.02); }));
  assert.ok(avg(ATTACK.topT, ATTACK.impactT) > 1.8 * peakUp, `puncak angkat ${peakUp.toFixed(1)} vs banting ${avg(ATTACK.topT, ATTACK.impactT).toFixed(1)} rad/s`);
});
test('cahaya inti: naik saat menumpuk, puncak di dampak, lalu padam', () => {
  assert.ok(attackGlow(0.5) < attackGlow(1.2) && attackGlow(1.2) <= attackGlow(ATTACK.impactT) && attackGlow(ATTACK.total - 0.05) < attackGlow(ATTACK.impactT + 0.1));
});
test('kena pukul: tersentak lalu kembali ke pose asal; mati: berakhir tenggelam & rebah', () => {
  const h = hurtPose(0.07); assert.ok(h.lean < IDLE.lean - 0.3); const e = hurtPose(HURT_T); for (const f of FIELDS) assert.ok(Math.abs(e[f] - IDLE[f]) < 1e-6);
  const d = deathPose(DEATH_T); assert.ok(d.sink > 1.5 && d.fall > 1);
  const s0 = spawnPose(0), s1 = spawnPose(SPAWN_T); assert.ok(s0.sink > 2 && Math.abs(s1.sink) < 1e-6, 'muncul dari tanah');
});
test('tidak ada loncatan pose mendadak kecuali memang dentuman (langkah per frame 1/400 durasi kecil)', () => {
  assert.ok(maxStep(walkPose, 1) < 0.1); assert.ok(maxStep(spawnPose, SPAWN_T) < 0.12); assert.ok(maxStep(hurtPose, HURT_T) < 0.2); assert.ok(maxStep(deathPose, DEATH_T) < 0.15);
});
test('addDelta menjumlahkan selisih dari pose diam', () => {
  const o = addDelta(walkPose(0.1), hurtPose(0.07), 1); assert.ok(o.lean < walkPose(0.1).lean);
  assert.deepEqual(addDelta(IDLE, IDLE, 1), IDLE);
  assert.equal(sample([{ t: 0, p: {} }, { t: 1, p: { drop: 1 } }], 2).drop, 1);
});
