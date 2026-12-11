import test from 'node:test';
import assert from 'node:assert/strict';
import { camErrorInfo, detectInApp, detectPlatform, constraintLadder, openCameraStream } from '../js/cam-access.js';

const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605 Safari/604';
const IG = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) AppleWebKit Mobile/15E148 Instagram 300.0';
const AND = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) Chrome/120 Mobile Safari/537';

test('deteksi browser dalam aplikasi', () => {
  assert.equal(detectInApp(IG), true);
  assert.equal(detectInApp('Mozilla/5.0 (Linux; Android 12; wv) Chrome/99 FBAV/400'), true);
  assert.equal(detectInApp(IOS), false);
  assert.equal(detectInApp(AND), false);
  assert.equal(detectPlatform(IOS), 'ios'); assert.equal(detectPlatform(AND), 'android'); assert.equal(detectPlatform('X11 Linux'), 'other');
});
test('pemetaan error -> pesan', () => {
  assert.equal(camErrorInfo({ name: 'NotAllowedError' }, { ua: IOS }).kind, 'denied');
  assert.match(camErrorInfo({ name: 'NotAllowedError' }, { ua: IOS }).steps.join(' '), /Safari/);
  assert.match(camErrorInfo({ name: 'NotAllowedError' }, { ua: AND }).steps.join(' '), /gembok/);
  assert.equal(camErrorInfo({ name: 'NotAllowedError' }, { ua: IG }).kind, 'inapp');
  assert.equal(camErrorInfo({ name: 'NotFoundError' }).kind, 'notfound');
  assert.equal(camErrorInfo({ name: 'NotReadableError' }).kind, 'busy');
  assert.equal(camErrorInfo({ name: 'OverconstrainedError' }).kind, 'constraint');
  assert.equal(camErrorInfo({ name: 'SecurityError' }, { ua: AND }).kind, 'security');
  assert.equal(camErrorInfo({ name: 'Aneh' }).kind, 'unknown');
  assert.equal(camErrorInfo(null, { secure: false }).kind, 'insecure');
  assert.equal(camErrorInfo(null, { hasMediaDevices: false, ua: IG }).kind, 'inapp');
  assert.equal(camErrorInfo(null, { hasMediaDevices: false, ua: AND }).kind, 'unsupported');
  assert.equal(camErrorInfo({ name: 'NotAllowedError' }, { ua: AND }).canRetry, true);
});
test('tangga constraint', () => {
  const l = constraintLadder({ facingMode: 'user', width: { ideal: 1280 } });
  assert.equal(l.length, 3); assert.equal(l[2], true); assert.equal(l[1].width.ideal, 640);
  assert.equal(constraintLadder(null).length, 2);
});
test('openCameraStream: Overconstrained -> ulang, ditolak -> langsung lempar', async () => {
  const calls = [];
  const md = { getUserMedia: async (c) => { calls.push(c.video); if (c.video !== true) throw Object.assign(new Error('x'), { name: 'OverconstrainedError' }); return 'STREAM'; } };
  assert.equal(await openCameraStream(md, { facingMode: 'user' }), 'STREAM');
  assert.equal(calls.length, 3); assert.equal(calls.at(-1), true);
  let n = 0;
  const deny = { getUserMedia: async () => { n++; throw Object.assign(new Error('d'), { name: 'NotAllowedError' }); } };
  await assert.rejects(() => openCameraStream(deny, null), { name: 'NotAllowedError' });
  assert.equal(n, 1);
});
