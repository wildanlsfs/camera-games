import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mapCameraError, detectInAppBrowser, detectPlatform, cameraConstraintLadder, acquireCamera, isSecureOrigin, isMobileUA,
} from '../src/systems/CamAccess.ts';

const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const IG = IOS + ' Instagram 300.0';
const AND = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36';
const err = (name) => Object.assign(new Error(name), { name });

test('pemetaan error -> jenis', () => {
  assert.equal(mapCameraError(err('NotAllowedError'), { ua: AND }).kind, 'denied');
  assert.equal(mapCameraError(err('NotFoundError'), { ua: AND }).kind, 'nodevice');
  assert.equal(mapCameraError(err('NotReadableError'), { ua: AND }).kind, 'busy');
  assert.equal(mapCameraError(err('OverconstrainedError'), { ua: AND }).kind, 'overconstrained');
  assert.equal(mapCameraError(err('SecurityError'), { ua: AND }).kind, 'insecure');
  assert.equal(mapCameraError(err('CameraTimeout'), { ua: AND }).kind, 'timeout');
  assert.equal(mapCameraError(err('Weird'), { ua: AND }).kind, 'unknown');
  assert.equal(mapCameraError(null, { secure: false }).kind, 'insecure');
  assert.equal(mapCameraError(null, { hasMediaDevices: false, ua: AND }).kind, 'unsupported');
});

test('browser dalam aplikasi diarahkan ke Safari/Chrome', () => {
  assert.equal(detectInAppBrowser(IG), 'Instagram');
  assert.equal(detectInAppBrowser('... FBAN/FBIOS ...'), 'Facebook');
  assert.equal(detectInAppBrowser(AND), null);
  const m = mapCameraError(err('NotAllowedError'), { ua: IG });
  assert.equal(m.kind, 'inapp');
  assert.match(m.steps.join(' '), /Safari/);
  const n = mapCameraError(null, { ua: IG + ' ', hasMediaDevices: false });
  assert.equal(n.kind, 'inapp');
  assert.equal(n.canRetry, false);
});

test('langkah izin sesuai platform dan selalu ada tombol coba lagi untuk ditolak', () => {
  assert.equal(detectPlatform(IOS), 'ios');
  assert.equal(detectPlatform(AND), 'android');
  assert.match(mapCameraError(err('NotAllowedError'), { ua: IOS }).steps.join(' '), /Safari/);
  assert.match(mapCameraError(err('NotAllowedError'), { ua: AND }).steps.join(' '), /gembok/);
  assert.equal(mapCameraError(err('NotAllowedError'), { ua: AND }).canRetry, true);
});

test('origin aman', () => {
  assert.equal(isSecureOrigin({ protocol: 'http:', hostname: '192.168.1.5' }), false);
  assert.equal(isSecureOrigin({ protocol: 'http:', hostname: 'localhost' }), true);
  assert.equal(isSecureOrigin({ protocol: 'https:', hostname: 'a.b' }), true);
  assert.equal(isMobileUA(IOS), true);
});

test('tangga constraint: HP mulai dari resolusi rendah, ujungnya video:true', () => {
  const m = cameraConstraintLadder({ mobile: true, preferred: { width: { ideal: 1280 } } });
  assert.equal(m[0].video.width.ideal, 640);
  assert.equal(m[0].video.facingMode, 'user');
  assert.equal(m.at(-1).video, true);
  const d = cameraConstraintLadder({ mobile: false, preferred: { width: { ideal: 1280 } } });
  assert.equal(d[0].video.width.ideal, 1280);
});

test('acquireCamera: Overconstrained -> ulang dengan video:true; error lain langsung dilempar', async () => {
  const calls = [];
  const md = { async getUserMedia(c) { calls.push(c); if (c.video !== true) throw err('OverconstrainedError'); return { id: 's', getTracks: () => [] }; } };
  const s = await acquireCamera(md, cameraConstraintLadder({ mobile: true }));
  assert.equal(s.id, 's');
  assert.equal(calls.length, 2);
  const bad = { async getUserMedia() { throw err('NotAllowedError'); } };
  await assert.rejects(acquireCamera(bad, cameraConstraintLadder({ mobile: true })), { name: 'NotAllowedError' });
});

test('acquireCamera: timeout melepas stream yang datang terlambat', async () => {
  let stopped = 0;
  const md = { getUserMedia: () => new Promise((r) => setTimeout(() => r({ getTracks: () => [{ stop() { stopped++; } }] }), 40)) };
  await assert.rejects(acquireCamera(md, [{ video: true }], 10), { name: 'CameraTimeout' });
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(stopped, 1);
});
