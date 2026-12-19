import test from 'node:test';
import assert from 'node:assert/strict';
import { createPunch, inPunchReach, createShake, createBall, MOVES, BALLS } from '../moves.js';
import { createCleave, clampSeg, segDist, cutHits, CLEAVE } from '../cleave.js';
import { synthHand } from '../synth.js';
import { classifyRight, isPinch, isPalmUp, palmNormal } from '../poses.js';

const run = (sm, steps, dt = 0.016) => { const out = []; for (const s of steps) { const n = Math.round(s.t / dt); for (let i = 0; i < n; i++) out.push(...sm.update({ ...s.in, dt })); } return out; };

test('pukulan: kepalan cepat ke depan memukul, lambat/menyamping/terbuka tidak', () => {
  const p = createPunch(); let hit = 0;
  for (let i = 0; i < 10; i++) if (p.update(true, { x: 0, y: 0, z: -3.2 }, 0.016)) hit++;
  assert.equal(hit, 1, 'satu pukulan lalu jeda');
  const q = createPunch(); let h2 = 0;
  for (let i = 0; i < 10; i++) { if (q.update(true, { x: 0.2, y: 0, z: -0.8 }, 0.016)) h2++; if (q.update(true, { x: 3.5, y: 0, z: -0.3 }, 0.016)) h2++; if (q.update(false, { x: 0, y: 0, z: -4 }, 0.016)) h2++; }
  assert.equal(h2, 0);
});
test('pukulan: tanpa sasaran dalam jangkauan jeda tidak terpakai', () => {
  const p = createPunch();
  for (let i = 0; i < 10; i++) assert.equal(p.update(true, { x: 0, y: 0, z: -3.5 }, 0.016, false), null);
  assert.ok(p.update(true, { x: 0, y: 0, z: -3.5 }, 0.016, true));
});
test('jangkauan pukulan: depan dekat ya, jauh/di belakang tidak', () => {
  assert.ok(inPunchReach(0, 0, 0, 0, -2, 1));
  assert.ok(!inPunchReach(0, 0, 0, 0, -9, 1));
  assert.ok(!inPunchReach(0, 0, 0, 0, 2.6, 1), 'di belakang pemain tidak terjangkau');
  assert.ok(inPunchReach(0, 0, Math.PI / 2, -2, 0, 1), 'ikut arah hadap (yaw)');
});
test('goyangan: bolak-balik cukup besar terdeteksi, gerak pelan/satu arah tidak', () => {
  const s = createShake(); let n = 0, t = 0;
  for (let i = 0; i < 40; i++) { t += 0.02; if (s.update(Math.sin(t * 22) * 0.12, t)) n++; }
  assert.ok(n >= 1, 'goyangan terbaca');
  const q = createShake(); let m = 0; t = 0;
  for (let i = 0; i < 200; i++) { t += 0.02; if (q.update(Math.sin(t * 2) * 0.12, t)) m++; }
  for (let i = 0; i < 100; i++) { t += 0.02; if (q.update(i * 0.01, t)) m++; }
  assert.equal(m, 0, 'gerak pelan dan satu arah bukan goyangan');
  const r = createShake(); let k = 0; t = 0; for (let i = 0; i < 100; i++) { t += 0.02; if (r.update(Math.sin(t * 22) * 0.02, t)) k++; } assert.equal(k, 0, 'getar kecil diabaikan');
});
test('bola elemen: alur muncul → ganti → kepal → lempar', () => {
  const b = createBall();
  let ev = run(b, [{ t: 0.4, in: { palmUp: true } }]);
  assert.deepEqual(ev.map((e) => e.type), ['spawn']); assert.equal(ev[0].element, 'fire');
  ev = run(b, [{ t: 0.1, in: { palmUp: true } }, { t: 0.02, in: { palmUp: true, shake: true } }, { t: 0.1, in: { palmUp: true } }]);
  assert.deepEqual(ev.map((e) => e.type), ['switch']); assert.equal(b.element, 'bolt');
  ev = run(b, [{ t: 0.7, in: { palmUp: true, shake: true } }]); // jeda antar ganti mencegah lompat dua elemen sekaligus
  assert.equal(ev.filter((e) => e.type === 'switch').length, 1); assert.equal(b.element, 'water');
  ev = run(b, [{ t: 0.1, in: { fist: true } }]); assert.deepEqual(ev.map((e) => e.type), ['lock']); assert.equal(b.state, 'locked');
  ev = run(b, [{ t: 0.3, in: { fist: true, speed: 0.5 } }]); assert.equal(ev.length, 0, 'tanpa ayunan tidak terlempar');
  ev = run(b, [{ t: 0.05, in: { fist: true, speed: 3 } }]); assert.deepEqual(ev.map((e) => e.type), ['throw']); assert.equal(ev[0].element, 'water'); assert.equal(b.state, 'idle');
});
test('bola elemen: batal bila tangan lepas, mana kurang tidak muncul, tidak langsung muncul lagi', () => {
  const b = createBall(); run(b, [{ t: 0.4, in: { palmUp: true } }]);
  const ev = run(b, [{ t: 0.6, in: {} }]); assert.deepEqual(ev.map((e) => e.type), ['cancel']);
  const c = createBall(); assert.equal(run(c, [{ t: 1, in: { palmUp: true, mana: 5 } }]).length, 0, 'mana kurang');
  const d = createBall(); run(d, [{ t: 0.4, in: { palmUp: true } }, { t: 0.1, in: { fist: true } }]); const e2 = run(d, [{ t: 0.3, in: { fist: true, speed: 4 } }]);
  assert.equal(e2.filter((e) => e.type === 'throw').length, 1);
  assert.equal(run(d, [{ t: 0.1, in: { palmUp: true } }]).length, 0, 'jeda setelah lempar');
});
test('bola elemen: lempar dengan mana tidak cukup dibatalkan, mana dipakai hanya saat lempar', () => {
  const b = createBall(); run(b, [{ t: 0.4, in: { palmUp: true } }, { t: 0.1, in: { fist: true } }]);
  const ev = run(b, [{ t: 0.3, in: { fist: true, speed: 4, mana: 1 } }]); assert.equal(ev[0].type, 'cancel'); assert.ok(BALLS.fire.mana > 1);
});

test('Cleave: masuk setelah telunjuk ditahan, garis dari pinch, tebasan saat pinch dilepas', () => {
  const c = createCleave();
  let ev = run(c, [{ t: 0.1, in: { point: true } }]); assert.equal(ev.length, 0);
  ev = run(c, [{ t: 0.3, in: { point: true } }]); assert.deepEqual(ev.map((e) => e.type), ['enter']); assert.equal(c.state, 'aim');
  ev = run(c, [{ t: 0.05, in: { pinch: true, pos: { x: -0.5, y: 0.2 } } }]); assert.equal(ev[0].type, 'anchor');
  run(c, [{ t: 0.05, in: { pinch: true, pos: { x: 0.4, y: -0.3 } } }]);
  ev = run(c, [{ t: 0.05, in: { pinch: false, pos: null } }]); assert.equal(ev[0].type, 'fire');
  assert.ok(Math.abs(ev[0].a.x + 0.5) < 1e-9 && Math.abs(ev[0].b.x - 0.4) < 1e-9); assert.equal(c.state, 'idle');
});
test('Cleave: garis terlalu pendek tidak menebas, batas panjang dijaga, batas waktu & tangan hilang & kepal membatalkan', () => {
  const mk = () => { const c = createCleave(); run(c, [{ t: 0.4, in: { point: true } }]); return c; };
  let c = mk(); run(c, [{ t: 0.05, in: { pinch: true, pos: { x: 0, y: 0 } } }, { t: 0.05, in: { pinch: true, pos: { x: 0.05, y: 0 } } }]);
  let ev = run(c, [{ t: 0.05, in: {} }]); assert.deepEqual(ev.map((e) => e.type), ['short']); assert.equal(c.state, 'aim');
  c = mk(); run(c, [{ t: 0.05, in: { pinch: true, pos: { x: 0, y: 0 } } }, { t: 0.05, in: { pinch: true, pos: { x: 9, y: 0 } } }]); assert.ok(Math.hypot(c.b.x - c.a.x, c.b.y - c.a.y) <= CLEAVE.maxLen + 1e-9);
  c = mk(); ev = run(c, [{ t: CLEAVE.maxFreeze + 0.2, in: {} }]); assert.equal(ev.at(-1).type, 'cancel'); assert.equal(c.state, 'idle');
  c = mk(); ev = run(c, [{ t: 0.8, in: { lost: true } }]); assert.equal(ev.at(-1).type, 'cancel');
  c = mk(); ev = run(c, [{ t: 0.7, in: { fist: true } }]); assert.equal(ev.at(-1).type, 'cancel');
  const d = createCleave(); assert.equal(run(d, [{ t: 1, in: { point: true, mana: 1 } }]).length, 0, 'mana kurang');
});
test('Cleave: geometri garis (jarak titik ke ruas, klem, kena/tidak)', () => {
  assert.ok(Math.abs(segDist({ x: 0, y: 1 }, { x: -1, y: 0 }, { x: 1, y: 0 }) - 1) < 1e-9);
  assert.ok(Math.abs(segDist({ x: 3, y: 0 }, { x: -1, y: 0 }, { x: 1, y: 0 }) - 2) < 1e-9, 'di luar ujung = jarak ke ujung');
  const p = clampSeg({ x: 0, y: 0 }, { x: 10, y: 0 }, 2); assert.ok(Math.abs(p.x - 2) < 1e-9);
  assert.ok(cutHits({ x: 0, y: 0.2 }, 0.3, { x: -1, y: 0 }, { x: 1, y: 0 }));
  assert.ok(!cutHits({ x: 0, y: 0.6 }, 0.3, { x: -1, y: 0 }, { x: 1, y: 0 }));
});

const W = (o) => synthHand({ side: 'right', ...o }).w;
test('pose: telunjuk ke atas = point; pinch jempol-telunjuk; telapak ke atas', () => {
  assert.equal(classifyRight(W({ ext: { middle: false, ring: false, pinky: false } })), 'point');
  assert.notEqual(classifyRight(W({ ext: { index: false, middle: false, ring: false, pinky: false } })), 'point', 'kepalan bukan point');
  assert.ok(isPinch(W({ pinch: 'wind' })) && !isPinch(W({})));
  // telapak menghadap ke atas: jari ke arah kamera dan jari menjauhi kamera sama-sama terbaca; telapak menghadap kamera / bawah tidak
  assert.ok(isPalmUp(W({ palmToCamera: false, tilt: 90 })), 'telapak atas, jari ke kamera');
  assert.ok(isPalmUp(W({ palmToCamera: true, tilt: -90 })), 'telapak atas, jari menjauhi kamera');
  assert.ok(!isPalmUp(W({ palmToCamera: true, tilt: 0 })), 'telapak menghadap kamera ≠ telapak ke atas');
  assert.ok(!isPalmUp(W({ palmToCamera: true, tilt: 90 })), 'telapak ke bawah');
  assert.ok(!isPalmUp(W({ palmToCamera: false, tilt: -90 })), 'telapak ke bawah');
  assert.ok(!isPalmUp(W({ ext: { index: false, middle: false, ring: false, pinky: false }, palmToCamera: false, tilt: 90 })), 'kepalan bukan telapak terbuka');
  const n = palmNormal(W({ palmToCamera: false, tilt: 90 })); assert.ok(Math.abs(Math.hypot(n.x, n.y, n.z) - 1) < 1e-6);
});
