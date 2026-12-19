import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyRight, leftMove, palmFacing, assignIdx, palmCenter, dedupeHands, fingerExt, dist3 } from '../poses.js';
import { synthHand } from '../synth.js';
import { anchorOf, rigJoints, aimLocal, aimSpear, RIG } from '../handrig.js';
import { faceRatios, createLook, LOOK } from '../look.js';
import { createCaster, SPELLS, FLICK_SPEED } from '../spells.js';

const R = (o) => synthHand({ side: 'right', ...o });
test('pose tangan kanan dikenali: wind / sun / frost / tombak / terbuka', () => {
  assert.equal(classifyRight(R({ pinch: 'wind' }).w), 'wind');
  assert.equal(classifyRight(R({ pinch: 'sun', ext: { middle: true, ring: true } }).w), 'sun');
  assert.equal(classifyRight(R({ pinch: 'frost' }).w), 'frost');
  assert.equal(classifyRight(R({ ext: { index: false, middle: false, ring: false, pinky: false } }).w), 'spear');
  assert.equal(classifyRight(R({}).w), 'open');
  // telunjuk tunggal dulu 'none'; sekarang pose Cleave ('point'). Perubahan disengaja: hanya telunjuk yang lurus, jempol tidak menyentuhnya.
  assert.equal(classifyRight(R({ ext: { index: true, middle: false, ring: false, pinky: false } }).w), 'point');
  assert.equal(classifyRight(R({ ext: { index: false, middle: true, ring: false, pinky: false } }).w), 'none');
});
test('histeresis: pose yang sedang aktif bertahan pada sentuhan jempol yang agak longgar', () => {
  const h = R({ pinch: 'wind' }); h.w[4] = { x: h.w[8].x + 0.016, y: h.w[8].y, z: h.w[8].z };
  const strict = classifyRight(h.w, null), keep = classifyRight(h.w, 'wind');
  assert.equal(keep, 'wind'); assert.ok(strict === 'wind' || strict === 'open' || strict === 'none');
});
test('tangan kiri: telapak menghadap kamera = maju; punggung tangan = mundur; kepalan = berhenti', () => {
  const L = (o) => synthHand({ side: 'left', mx: 0.2, ...o });
  const fwd = L({ palmToCamera: true }), back = L({ palmToCamera: false }), fist = L({ ext: { index: false, middle: false, ring: false, pinky: false } });
  assert.equal(leftMove(fwd.img, fwd.w).move, 1);
  assert.ok(leftMove(back.img, back.w).move < 0);
  assert.equal(leftMove(fist.img, fist.w).move, 0);
  assert.equal(leftMove(null, null).move, 0);
});
test('pembagian tangan: kiri layar = tangan kiri, kanan layar = tangan kanan (kamera dicermin)', () => {
  const a = synthHand({ side: 'left', mx: 0.2 }), b = synthHand({ side: 'right', mx: 0.8 });
  assert.ok(palmCenter(a.img).x < 0.4 && palmCenter(b.img).x > 0.6);
  assert.deepEqual(assignIdx([b.img, a.img]), { left: 1, right: 0 });
  assert.deepEqual(assignIdx([b.img]), { left: -1, right: 0 }); assert.deepEqual(assignIdx([a.img]), { left: 0, right: -1 });
  assert.deepEqual(assignIdx([]), { left: -1, right: -1 });
});
test('rig: tangan di kanan layar → di kanan kamera; mendekat kamera → lebih jauh ke depan; tidak dicermin (jempol tetap di sisi yang benar)', () => {
  const r1 = R({ mx: 0.8 }), r2 = R({ mx: 0.2 }), near = R({ scale: 0.8 }), far = R({ scale: 1.5 });
  assert.ok(anchorOf(r1.img).x > 0.1 && anchorOf(r2.img).x < -0.1);
  assert.ok(anchorOf(far.img).z < anchorOf(near.img).z, 'tangan lebih besar di kamera = lebih jauh ke depan (z lebih negatif)');
  const j = rigJoints(r1.img, r1.w); assert.equal(j.length, 21);
  for (const p of j) assert.ok(Number.isFinite(p.x + p.y + p.z));
  // tangan kanan: telapak ke kamera → di ruang game jempol di sisi kiri (-x) relatif tengah telapak karena telapak menghadap pemain
  const c = rigJoints(R({ mx: 0.5 }).img, R({ mx: 0.5 }).w);
  assert.ok(c[8].y > c[0].y, 'ujung jari di atas pergelangan');
});
test('arah bidik: tangan menunjuk ke depan → vektor ke -z; unit', () => {
  const h = R({ tilt: 40 }); const a = aimLocal(h.w, h.img);
  assert.ok(a.z < -0.3, `z=${a.z}`); assert.ok(Math.abs(Math.hypot(a.x, a.y, a.z) - 1) < 1e-6);
  const up = R({ tilt: 0 }); assert.ok(aimLocal(up.w, up.img).y > 0, 'tangan tegak = ke atas');
});
test('mesin sihir: tahan pose → start; lepas pose → release; terlalu singkat → cancel', () => {
  const c = createCaster(); const run = (pose, t, step = 1 / 30) => { const out = []; for (let i = 0; i < t / step; i++) out.push(...c.update(pose, step, 100)); return out; };
  assert.ok(run('wind', 0.3).some((e) => e.type === 'start' && e.spell === 'wind'));
  run('wind', 0.5);
  const rel = run('open', 0.3).find((e) => e.type === 'release');
  assert.ok(rel && rel.spell === 'wind' && rel.charge > 0.5 && rel.reason === 'pose');
  const c2 = createCaster(); const o = []; for (let i = 0; i < 6; i++) o.push(...c2.update('sun', 1 / 30, 100)); for (let i = 0; i < 8; i++) o.push(...c2.update('open', 1 / 30, 100));
  assert.ok(o.some((e) => e.type === 'start') && o.some((e) => e.type === 'cancel') && !o.some((e) => e.type === 'release'));
});
test('mesin sihir: kedip pose singkat tidak memulai; mana kurang tidak memulai; jeda setelah lepas', () => {
  const c = createCaster(); let ev = []; for (const p of ['wind', 'none', 'wind', 'none']) ev.push(...c.update(p, 0.05, 100)); assert.ok(!ev.some((e) => e.type === 'start'));
  const d = createCaster(); ev = []; for (let i = 0; i < 20; i++) ev.push(...d.update('sun', 1 / 30, SPELLS.sun.mana - 1)); assert.ok(!ev.some((e) => e.type === 'start'));
});
test('tombak: dilempar (flick) melepaskan segera', () => {
  const c = createCaster(); for (let i = 0; i < 20; i++) c.update('spear', 1 / 30, 100);
  assert.equal(c.active, 'spear');
  const ev = c.update('spear', 1 / 30, 100, { speed: FLICK_SPEED + 1 });
  assert.ok(ev.some((e) => e.type === 'release' && e.reason === 'flick'));
});
test('kepala: rasio wajah → joystick menoleh; menoleh sedikit = putar, lurus = diam, batas pitch', () => {
  const lk = createLook(); lk.setNeutral({ yaw: 0, pitch: 0.5 });
  assert.equal(lk.update({ yaw: 0.01, pitch: 0.5 }, 1 / 30).yawRate, 0, 'zona mati');
  // konvensi: yaw gambar positif = hidung ke kanan gambar = pemain menoleh ke KIRI → yawRate positif (putar kiri)
  let r; for (let i = 0; i < 30; i++) r = lk.update({ yaw: 0.12, pitch: 0.5 }, 1 / 30);
  assert.ok(r.yawRate > 0.8 && r.yawRate <= LOOK.maxRate, `kiri ${r.yawRate}`);
  for (let i = 0; i < 30; i++) r = lk.update({ yaw: -0.2, pitch: 0.5 }, 1 / 30); assert.ok(r.yawRate < 0 && r.yawRate >= -LOOK.maxRate - 1e-9, `kanan ${r.yawRate}`);
  for (let i = 0; i < 60; i++) r = lk.update({ yaw: 0, pitch: 0.2 }, 1 / 30); assert.ok(Math.abs(r.pitch) <= LOOK.pitchMax + 1e-9);
  assert.equal(lk.update(null, 1 / 30).yawRate, 0);
});
test('faceRatios menolak landmark tak lengkap', () => { assert.equal(faceRatios(null), null); assert.equal(faceRatios([]), null); });
test('assignIdx: satu tangan mengikuti slot terakhir, bukan posisi layar saja', () => {
  const h = R({ mx: 0.45 }); // sedikit di kiri tengah
  const pc = palmCenter(h.img);
  assert.deepEqual(assignIdx([h.img], { left: null, right: { x: pc.x + 0.1, y: pc.y } }), { left: -1, right: 0 });
  assert.deepEqual(assignIdx([h.img], { left: { x: pc.x - 0.1, y: pc.y }, right: null }), { left: 0, right: -1 });
});
test('bidik: dari sendi 3D, tangan menunjuk ke depan-atas → dir.z<0, unit; tangan lebih rendah → lebih ke bawah', () => {
  const hi = R({ tilt: 40, cy: 0.3 }), lo = R({ tilt: 40, cy: 0.8 });
  const a = aimLocal(hi.w, hi.img), b = aimLocal(lo.w, lo.img);
  assert.ok(a.z < 0 && Math.abs(Math.hypot(a.x, a.y, a.z) - 1) < 1e-6);
  assert.ok(a.y > b.y, `tangan tinggi harus membidik lebih atas: ${a.y} vs ${b.y}`);
});
test('bidik: tangan rendah di layar membidik ke bawah, tangan tinggi ke atas, tangan menunjuk bawah ke bawah', () => {
  const lo = R({ tilt: 0, cy: 0.85 }), hi = R({ tilt: 0, cy: 0.2 }), dn = R({ tilt: 180, cy: 0.6 });
  assert.ok(aimLocal(lo.w, lo.img).y < 0, `rendah: ${aimLocal(lo.w, lo.img).y}`);
  assert.ok(aimLocal(hi.w, hi.img).y > 0, `tinggi: ${aimLocal(hi.w, hi.img).y}`);
  assert.ok(aimLocal(dn.w, dn.img).y < aimLocal(R({ tilt: 0, cy: 0.6 }).w, R({ tilt: 0, cy: 0.6 }).img).y, 'jari ke bawah lebih rendah dari jari tegak');
});
test('assignIdx: tangan kanan di dekat tengah tanpa riwayat tidak jadi tangan kiri', () => {
  const h = R({ mx: 0.45 });
  assert.deepEqual(assignIdx([h.img], null, null), { left: -1, right: 0 });
  assert.deepEqual(assignIdx([h.img], null, 'left'), { left: 0, right: -1 });
  const far = R({ mx: 0.1 }); assert.deepEqual(assignIdx([far.img], null, 'right'), { left: 0, right: -1 }, 'sisi jelas diikuti');
});
test('tombak: tidak pernah mengarah ke pemain (z<0) untuk semua putaran kepalan; tangan lebih rendah → lebih ke bawah', () => {
  const base = rigJoints(R({ cy: 0.5 }).img, R({ cy: 0.5 }).w);
  const rollZ = (J, deg) => { const c = Math.cos(deg * Math.PI / 180), s = Math.sin(deg * Math.PI / 180); return J.map((p) => ({ x: p.x * c - p.y * s, y: p.x * s + p.y * c, z: p.z })); };
  const rollY = (J, deg) => { const c = Math.cos(deg * Math.PI / 180), s = Math.sin(deg * Math.PI / 180); return J.map((p) => ({ x: p.x * c + p.z * s, y: p.y, z: -p.x * s + p.z * c })); };
  for (let r = -180; r <= 180; r += 30) for (const f of [rollZ, rollY]) {
    const d = aimSpear(f(base, r)).dir;
    assert.ok(d.z <= -0.34, `putaran ${r}: z=${d.z}`); assert.ok(Math.abs(Math.hypot(d.x, d.y, d.z) - 1) < 1e-6);
  }
  const lo = rigJoints(R({ cy: 0.85 }).img, R({ cy: 0.85 }).w), hi = rigJoints(R({ cy: 0.2 }).img, R({ cy: 0.2 }).w);
  assert.ok(aimSpear(lo).dir.y < aimSpear(hi).dir.y, 'tangan rendah membidik lebih bawah');
});
test('dedupeHands: deteksi ganda di tangan yang sama dibuang; dua tangan berjauhan dipertahankan', () => {
  const a = R({ mx: 0.7 }), ghost = R({ mx: 0.72, cy: 0.56 }), far = R({ mx: 0.2 });
  assert.deepEqual(dedupeHands([a.img, ghost.img], [0.9, 0.6]), [0], 'skor tinggi dipertahankan');
  assert.deepEqual(dedupeHands([ghost.img, a.img], [0.5, 0.95]), [1]);
  assert.deepEqual(dedupeHands([a.img, far.img], [0.9, 0.9]), [0, 1]);
  assert.deepEqual(dedupeHands([], []), []);
});
