import test from 'node:test';
import assert from 'node:assert/strict';
import { POSES, matchPose, synthLandmarks, mir, angDiff, calibCheck, measure } from '../pose-lib.js';

const sc = (p, lm) => matchPose(p, lm).score;

test('pustaka minimal 24 pose, id unik, tiap level terisi', () => {
  assert.ok(POSES.length >= 24);
  assert.equal(new Set(POSES.map((p) => p.id)).size, POSES.length);
  for (const l of [1, 2, 3]) assert.ok(POSES.filter((p) => p.level === l).length >= 6);
});

test('tiap pose cocok dengan landmark sintetis dari definisinya (>=90)', () => {
  for (const p of POSES) assert.ok(sc(p, synthLandmarks(p)) >= 90, `${p.id}: ${sc(p, synthLandmarks(p))}`);
});

test('pose tidak cocok dengan pose lain yang berbeda jauh (<70)', () => {
  let pairs = 0;
  for (const a of POSES) for (const b of POSES) {
    if (a === b) continue;
    // beda jauh = ada segmen bersama dengan selisih sudut > 60 derajat atau selisih torso > 20
    const shared = Object.keys(a.ang).filter((k) => b.ang[k] !== undefined);
    const far = shared.filter((k) => angDiff(a.ang[k], b.ang[k]) > (k === 'torso' ? 20 : 60)).length;
    if (!far) continue;
    pairs++;
    assert.ok(sc(b, synthLandmarks(a)) < 70, `${a.id} vs ${b.id}: ${sc(b, synthLandmarks(a))}`);
  }
  assert.ok(pairs > 200);
});

test('invarian terhadap skala dan pergeseran badan', () => {
  for (const p of POSES) {
    for (const o of [{ scale: 0.6 }, { scale: 1.3, cx: 0.9 }, { scale: 0.8, cy: 0.5, cx: 0.7 }]) {
      assert.ok(Math.abs(sc(p, synthLandmarks(p, o)) - sc(p, synthLandmarks(p))) < 1, `${p.id} ${JSON.stringify(o)}`);
    }
  }
});

test('mirror: kiri/kanan tidak tertukar', () => {
  const l = POSES.find((p) => p.id === 'kiri-naik'), r = POSES.find((p) => p.id === 'kanan-naik');
  assert.ok(sc(l, synthLandmarks(l)) >= 90);
  assert.ok(sc(r, synthLandmarks(l)) < 60);
  // landmark kiri pemain (15) = tangan kiri layar (cermin): x mentah besar -> kiri layar
  const lm = synthLandmarks(l);
  assert.ok(lm[15].y < lm[11].y, 'tangan kiri di atas bahu');
  assert.ok(lm[15].x > lm[0].x, 'pada gambar mentah (tak dicermin) tangan kiri berada di x lebih besar');
  assert.equal(mir(mir(37)), 37);
  // condong kiri vs kanan
  const ck = POSES.find((p) => p.id === 'condong-kiri'), cr = POSES.find((p) => p.id === 'condong-kanan');
  assert.ok(sc(cr, synthLandmarks(ck)) < 50);
});

test('segmen visibility rendah diabaikan, bukan dihitung salah', () => {
  const p = POSES.find((x) => x.id === 'huruf-t');
  const lm = synthLandmarks(p, { vis: { 14: 0.1, 16: 0.1 } }); // lengan kanan tak terlihat
  const m = matchPose(p, lm);
  assert.equal(m.segs.rua.state, 'hidden');
  assert.equal(m.segs.rla.state, 'hidden');
  assert.equal(m.unseen, false);
  assert.ok(m.score >= 90);
  // pose lengan kiri: kaki tak terlihat tidak mengganggu karena segmen kaki tak relevan
  const lm2 = synthLandmarks(p, { vis: { 25: 0, 26: 0, 27: 0, 28: 0 } });
  assert.ok(sc(p, lm2) >= 90);
  // terlalu banyak segmen relevan hilang -> unseen, skor 0
  const lm3 = synthLandmarks(p, { vis: { 13: 0, 14: 0, 15: 0, 16: 0 } });
  const m3 = matchPose(p, lm3);
  assert.equal(m3.unseen, true); assert.equal(m3.score, 0);
});

test('berdiri biasa tidak mengunci pose lengan', () => {
  const rest = { ang: {} };
  const lm = synthLandmarks(rest);
  for (const p of POSES.filter((x) => x.level === 1 && !['serong-turun', 'peluk'].includes(x.id))) assert.ok(sc(p, lm) < 72, `${p.id} ${sc(p, lm)}`);
});

test('kalibrasi: seluruh badan harus terlihat', () => {
  const full = synthLandmarks({ ang: {} }, { scale: 1, cy: 0.5 });
  assert.equal(calibCheck(full).ok, true, calibCheck(full).hint);
  const part = synthLandmarks({ ang: {} }, { vis: { 27: 0.1, 28: 0.1 } });
  assert.equal(calibCheck(part).code, 'partial');
  assert.equal(calibCheck(synthLandmarks({ ang: {} }, { scale: 0.4 })).code, 'near');
  assert.equal(calibCheck(null).ok, false);
});

test('skor selalu dalam 0..100 dan measure tahan landmark kosong', () => {
  for (const p of POSES) { const s = sc(p, synthLandmarks(POSES[0])); assert.ok(s >= 0 && s <= 100); }
  assert.equal(measure(null).torso, null);
  assert.equal(matchPose(POSES[0], null).score, 0);
});

test('tiap pose punya tanda sudut unik dan pose pinggang/kuda-kuda tidak menyatukan tangan', () => {
  const sig = (p) => JSON.stringify(p.ang);
  assert.equal(new Set(POSES.map(sig)).size, POSES.length);
  const gap = (p) => Math.abs(synthLandmarks(p)[15].x - synthLandmarks(p)[16].x);
  for (const id of ['pinggang', 'kuda-kuda']) assert.ok(gap(POSES.find((p) => p.id === id)) > 0.14, id);
});
