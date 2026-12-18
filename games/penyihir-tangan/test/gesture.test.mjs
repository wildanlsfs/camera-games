import test from 'node:test';
import assert from 'node:assert/strict';
import { handShape, createCaster, aimPoint, SPELLS } from '../gesture.js';

// tangan sintetis: pergelangan di bawah, jari ke atas. ext = [telunjuk, tengah, manis, kelingking]
function hand(ext, cx = 0.5, cy = 0.7) {
  const lm = Array.from({ length: 21 }, () => ({ x: cx, y: cy }));
  lm[0] = { x: cx, y: cy };
  const bases = [[5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]];
  bases.forEach((f, i) => {
    const x = cx - 0.06 + i * 0.04;
    lm[f[0]] = { x, y: cy - 0.12 }; lm[f[1]] = { x, y: cy - 0.17 };
    if (ext[i]) { lm[f[2]] = { x, y: cy - 0.21 }; lm[f[3]] = { x, y: cy - 0.25 }; }
    else { lm[f[2]] = { x, y: cy - 0.14 }; lm[f[3]] = { x, y: cy - 0.1 }; }
  });
  lm[1] = { x: cx + 0.05, y: cy - 0.03 }; lm[2] = { x: cx + 0.08, y: cy - 0.06 }; lm[3] = { x: cx + 0.09, y: cy - 0.08 }; lm[4] = { x: cx + 0.1, y: cy - 0.1 };
  return lm;
}
const TUNJUK = hand([1, 0, 0, 0]), DUA = hand([1, 1, 0, 0]), KEPAL = hand([0, 0, 0, 0]), BUKA = hand([1, 1, 1, 1]);

test('bentuk tangan dikenali', () => {
  assert.equal(handShape(TUNJUK), 'tunjuk'); assert.equal(handShape(DUA), 'dua');
  assert.equal(handShape(KEPAL), 'kepal'); assert.equal(handShape(BUKA), 'buka');
  assert.equal(handShape(hand([1, 0, 1, 0])), 'lain'); assert.equal(handShape(null), 'none');
});
test('bidikan dicermin: tangan di kiri kamera mentah = kanan layar', () => {
  assert.ok(aimPoint(hand([1, 0, 0, 0], 0.2)).x > 0.7);
});
const feed = (c, seq) => { const out = []; let t = 0; for (const [lm, n] of seq) for (let i = 0; i < n; i++) { t += 1 / 30; out.push(c.update(handShape(lm), t, 100)); } return out; };
test('tunjuk → bola api beruntun sesuai jeda', () => {
  const c = createCaster(); const casts = feed(c, [[TUNJUK, 60]]).filter((o) => o.cast === 'api').length;
  assert.ok(casts >= 5 && casts <= 6, `api ${casts}`);
});
test('dua jari → tombak es', () => { assert.ok(feed(createCaster(), [[DUA, 10]]).some((o) => o.cast === 'es')); });
test('kepal ditahan lalu buka → petir; kepal sebentar tidak', () => {
  assert.ok(feed(createCaster(), [[KEPAL, 20], [BUKA, 6]]).some((o) => o.cast === 'petir'));
  assert.ok(!feed(createCaster(), [[KEPAL, 6], [BUKA, 6]]).some((o) => o.cast === 'petir'));
});
test('telapak terbuka ditahan → perisai, bukan serangan', () => {
  const out = feed(createCaster(), [[BUKA, 20]]); assert.ok(out.at(-1).shield); assert.ok(!out.some((o) => o.cast));
});
test('kedip 1 frame tidak memicu sihir lain (anti kedip)', () => {
  const out = feed(createCaster(), [[BUKA, 10], [DUA, 1], [BUKA, 10]]); assert.ok(!out.some((o) => o.cast === 'es'));
});
test('mana kurang → sihir tidak keluar', () => {
  const c = createCaster(); let t = 0, any = false; for (let i = 0; i < 20; i++) { t += 1 / 30; if (c.update('dua', t, SPELLS.es.mana - 1).cast) any = true; } assert.ok(!any);
});

import { assignHands, createStick, palmPoint } from '../gesture.js';
test('pembagian tangan: sisi kiri layar = gerak, kanan = sihir (kamera dicermin)', () => {
  const a = hand([1, 1, 1, 1], 0.8), b = hand([1, 0, 0, 0], 0.2); // x mentah 0.8 = kiri layar
  const r = assignHands([b, a]); assert.equal(r.left, a); assert.equal(r.right, b);
  assert.equal(assignHands([a]).left, a); assert.equal(assignHands([b]).right, b);
  assert.deepEqual(assignHands([]), { left: null, right: null });
});
test('joystick tangan kiri: diam = berhenti, naik = maju, geser = samping, hilang = berhenti, muncul lagi = netral baru', () => {
  const s = createStick();
  assert.deepEqual(s.update({ x: 0.25, y: 0.6 }, 0), { x: 0, y: 0, active: true });
  assert.equal(s.update({ x: 0.26, y: 0.59 }, 0.1).y, 0);                  // goyang kecil = zona mati
  assert.equal(s.update({ x: 0.25, y: 0.45 }, 0.2).y, 1);                  // naik jauh = maju penuh
  assert.ok(s.update({ x: 0.25, y: 0.7 }, 0.3).y < 0);                     // turun = mundur
  assert.ok(s.update({ x: 0.35, y: 0.6 }, 0.4).x > 0);                     // geser kanan
  assert.deepEqual(s.update(null, 0.7), { x: 0, y: 0, active: false });
  assert.equal(s.update({ x: 0.4, y: 0.4 }, 2).y, 0);                      // muncul lagi: titik netral baru
});
test('titik telapak dicermin', () => { assert.ok(palmPoint(hand([1, 1, 1, 1], 0.8)).x < 0.3); });
