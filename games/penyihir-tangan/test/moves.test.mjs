import test from 'node:test';
import assert from 'node:assert/strict';
import { createPunch, inPunchReach, createShake, createCircle, createBall, createFistLatch, handSpeed, MOVES, BALLS } from '../moves.js';
import { createCleave, clampSeg, segDist, cutHits, CLEAVE } from '../cleave.js';
import { synthHand } from '../synth.js';
import { classifyRight, isPinch, isPalmUp, palmNormal } from '../poses.js';

const run = (sm, steps, dt = 0.016) => { const out = []; for (const s of steps) { const n = Math.round(s.t / dt); for (let i = 0; i < n; i++) out.push(...sm.update({ ...s.in, dt })); } return out; };

test('pukulan: kepalan cepat ke depan memukul, lambat/menyamping/terbuka tidak', () => {
  const p = createPunch(); let hit = 0;
  for (let i = 0; i < 10; i++) if (p.update(true, { x: 0, y: 0, z: -3.2 }, 0.016)) hit++;
  assert.equal(hit, 1, 'satu pukulan lalu jeda');
  const q = createPunch(); let h2 = 0;
  for (let i = 0; i < 10; i++) { if (q.update(true, { x: 0.2, y: 0, z: -0.4 }, 0.016)) h2++; if (q.update(true, { x: 3.5, y: 0, z: -0.3 }, 0.016)) h2++; if (q.update(false, { x: 0, y: 0, z: -4 }, 0.016)) h2++; }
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
// arah telapak: UP ke atas, FWD ke depan (kamera), side(d) miring d derajat ke samping
const UP = { x: 0, y: -1, z: 0 }, FWD = { x: 0, y: -0.1, z: -1 }, side = (d) => ({ x: Math.sin(d * Math.PI / 180), y: -Math.cos(d * Math.PI / 180), z: 0 });
/** Gerakkan arah telapak melalui titik-titik [normal, detik]; palmUp dihitung seperti di game (ambang 0,45). */
const sweep = (b, from, pts, extra = {}, dt = 0.016) => { const out = []; let a = from; for (const [to, T] of pts) { const n = Math.max(1, Math.round(T / dt)); for (let i = 1; i <= n; i++) { const k = i / n, q = { x: a.x + (to.x - a.x) * k, y: a.y + (to.y - a.y) * k, z: a.z + (to.z - a.z) * k }, m = Math.hypot(q.x, q.y, q.z) || 1; const nn = { x: q.x / m, y: q.y / m, z: q.z / m }; out.push(...b.update({ palmUp: -nn.y > 0.45, normal: nn, dt, ...extra })); } a = to; } return out; };
const held = () => { const b = createBall(); assert.deepEqual(sweep(b, UP, [[UP, 0.5]]).map((e) => e.type), ['spawn']); return b; }, types = (ev) => ev.map((e) => e.type);
test('bola elemen: telapak ke atas memunculkan, telapak ke depan menembak', () => {
  const b = held(); assert.equal(b.element, 'fire'); const ev = sweep(b, UP, [[FWD, 0.25], [FWD, 0.2]]); assert.deepEqual(types(ev), ['fire']); assert.equal(ev[0].element, 'fire'); assert.equal(b.state, 'idle');
});
test('bola elemen: miring lalu kembali = ganti satu kali; miring ditahan = ganti satu kali', () => {
  const b = held(); assert.deepEqual(types(sweep(b, UP, [[side(65), 0.15], [side(65), 0.05], [UP, 0.15], [UP, 0.4]])), ['switch']); assert.equal(b.element, 'bolt');
  assert.deepEqual(types(sweep(b, UP, [[side(-65), 0.15], [side(-65), 1], [UP, 0.2], [UP, 0.4]])), ['switch'], 'ditahan lama tetap satu, arah sebaliknya juga bisa'); assert.equal(b.element, 'water');
  assert.deepEqual(types(sweep(b, UP, [[side(20), 0.2], [side(-20), 0.3], [UP, 0.2]])), [], 'goyah kecil tidak mengganti');
});
test('bola elemen: ayunan sekencang apa pun tidak menembak selama telapak masih ke atas', () => {
  const b = held(); for (const fw of [-4, 4, 0]) assert.deepEqual(types(sweep(b, UP, [[UP, 0.5]], { fw })), []); assert.equal(b.state, 'held');
});
test('bola elemen: memutar telapak ke depan lewat samping menembakkan elemen yang terlihat, cepat maupun pelan', () => {
  for (const T of [0.12, 0.25, 0.4]) { const b = held(), ev = sweep(b, UP, [[side(70), T / 2], [FWD, T / 2], [FWD, 0.25]]), f = ev.find((e) => e.type === 'fire'); assert.ok(f, `T ${T}`); assert.equal(f.element, 'fire', `T ${T}`); }
});
test('bola elemen: putaran tangan melingkar mengganti; gerak lurus dan diam tidak', () => {
  const c = createCircle(); let n = 0; for (let t = 0; t < 1.6; t += 0.016) if (c.update(0.1 * Math.cos(t * 7.85), 0.1 * Math.sin(t * 7.85), 0.016)) n++; assert.ok(n >= 1 && n <= 2, `${n}`);
  const d = createCircle(); let m = 0; for (let t = 0; t < 3; t += 0.016) if (d.update(0.2 * Math.sin(t * 6), 0, 0.016)) m++; for (let t = 0; t < 2; t += 0.016) if (d.update(0.003 * Math.sin(t * 40), 0.003 * Math.cos(t * 40), 0.016)) m++; assert.equal(m, 0);
  const b = held(); assert.deepEqual(types(b.update({ palmUp: true, normal: UP, spin: true, dt: 0.016 })), ['switch']);
});
test('bola elemen: batal bila tangan hilang/mengepal, mana kurang, kedip deteksi ditoleransi', () => {
  const b = held(); assert.deepEqual(types(run(b, [{ t: 0.5, in: {} }])), [], 'hilang 0,5 dtk'); assert.deepEqual(types(run(b, [{ t: 0.4, in: {} }])), ['cancel']);
  const f = held(); assert.deepEqual(types(run(f, [{ t: 0.9, in: { normal: UP, fist: true } }])), ['cancel']);
  assert.equal(run(createBall(), [{ t: 1, in: { palmUp: true, normal: UP, mana: 5 } }]).length, 0); const q = held(), ev = sweep(q, UP, [[FWD, 0.2], [FWD, 0.2]], { mana: 1 }); assert.deepEqual(types(ev), ['cancel']); assert.equal(ev[0].reason, 'mana'); assert.ok(BALLS.fire.mana > 1);
});
test('bola elemen: tangan diam dengan getar kamera (20 fps) tidak berganti atau menembak sendiri; gerak sengaja tetap terbaca', () => {
  let a = 7; const rnd = () => { a = (a * 16807) % 2147483647; return a / 2147483647 - 0.5; }, dt = 0.016; let cam = 0, seen = UP;
  const go = (b, T, f, amp) => { const ev = []; for (let t = 0; t < T; t += dt) { cam += dt; if (cam >= 0.05) { cam = 0; const q = f(t / T); seen = { x: q.x + rnd() * amp, y: q.y + rnd() * amp, z: q.z + rnd() * amp }; } const m = Math.hypot(seen.x, seen.y, seen.z); ev.push(...b.update({ palmUp: -seen.y / m > 0.45, normal: { x: seen.x / m, y: seen.y / m, z: seen.z / m }, dt })); } return ev; };
  const mixTo = (A, B) => (k) => ({ x: A.x + (B.x - A.x) * k, y: A.y + (B.y - A.y) * k, z: A.z + (B.z - A.z) * k }); let sw = 0, fire = 0;
  for (let i = 0; i < 20; i++) { const b = createBall(); assert.deepEqual(types(go(b, 6, () => UP, 0.5)), ['spawn'], `diam #${i}`);
    const e1 = [...go(b, 0.2, mixTo(UP, side(65)), 0.3), ...go(b, 0.12, () => side(65), 0.3), ...go(b, 0.2, mixTo(side(65), UP), 0.3), ...go(b, 0.5, () => UP, 0.3)]; if (types(e1).join() === 'switch') sw++;
    const e2 = [...go(b, 0.25, mixTo(UP, FWD), 0.3), ...go(b, 0.35, () => FWD, 0.3)]; if (types(e2).join() === 'fire') fire++; }
  assert.ok(sw >= 19, `ganti ${sw}/20`); assert.ok(fire >= 19, `tembak ${fire}/20`);
});
test('bola elemen: sesudah menembak, balik telapak ke atas langsung memunculkan bola lagi', () => {
  const b = held(); assert.deepEqual(types(sweep(b, UP, [[FWD, 0.2], [FWD, 0.2], [UP, 0.2], [UP, 0.35]])), ['fire', 'spawn']);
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

test('ambang ayunan: lempar/tinju yang terukur ±1,2–1,3 sekarang terbaca, diam/getar tidak', () => {
  assert.ok(handSpeed({ x: 0, y: 1.06, z: -0.79 }) >= MOVES.throwSpeed, 'lempar biasa terukur (naik 1.06, maju .79)');
  assert.ok(handSpeed({ x: 0, y: 0.23, z: -1.18 }) >= MOVES.punchSpeed, 'tinju sedang ke kamera terukur');
  assert.ok(handSpeed({ x: 0.07, y: 0.01, z: -0.04 }) < MOVES.punchSpeed * 0.2, 'getar landmark jauh di bawah ambang');
  const p = createPunch(); let hit = 0; for (let i = 0; i < 10; i++) if (p.update(true, { x: 0, y: 0.23, z: -1.18 }, 0.016)) hit++; assert.equal(hit, 1);
  const q = createPunch(); let n = 0; for (let i = 0; i < 10; i++) if (q.update(true, { x: 1.5, y: 0, z: -0.05 }, 0.016)) n++; assert.equal(n, 0, 'ayun menyamping cepat bukan tinju ke depan');
});
test('kunci kepalan sisa: setelah lempar/pukul kepalan tertutup tidak dibaca sampai tangan dibuka sekali', () => {
  const L = createFistLatch(); assert.equal(L.filter(true, 0.016), true, 'tanpa kunci kepalan dibaca');
  L.arm(); for (let i = 0; i < 60; i++) assert.equal(L.filter(true, 0.016), false, 'kepalan sisa diabaikan walau lama');
  for (let i = 0; i < 4; i++) L.filter(false, 0.016); assert.equal(L.filter(false, 0.016), false); assert.equal(L.on, true, 'belum cukup lama terbuka');
  for (let i = 0; i < 10; i++) L.filter(false, 0.016); assert.equal(L.on, false); assert.equal(L.filter(true, 0.016), true, 'kepalan baru dibaca lagi');
  L.arm(); L.filter(false, 0.05); L.filter(true, 0.016); L.filter(false, 0.05); assert.equal(L.on, true, 'kepalan lagi sebelum terbuka cukup lama mengulang hitungan');
});
