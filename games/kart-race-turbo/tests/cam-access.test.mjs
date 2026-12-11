import test from 'node:test';
import assert from 'node:assert/strict';
import { mapCameraError, detectInAppBrowser, cameraConstraintLadder, acquireCamera, isSecureOrigin } from '../js/cam-access.js';

const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1';
const AND = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36';
const err = (name) => Object.assign(new Error(name), { name });

test('cam-access: error mapping per kind', () => {
  assert.equal(mapCameraError(err('NotAllowedError'), { ua: AND }).kind, 'denied');
  assert.equal(mapCameraError(err('NotFoundError'), { ua: AND }).kind, 'nodevice');
  assert.equal(mapCameraError(err('NotReadableError'), { ua: AND }).kind, 'busy');
  assert.equal(mapCameraError(err('OverconstrainedError'), { ua: AND }).kind, 'overconstrained');
  assert.equal(mapCameraError(err('SecurityError'), { ua: AND }).kind, 'insecure');
  assert.equal(mapCameraError(null, { secure: false }).kind, 'insecure');
  assert.equal(mapCameraError(null, { hasMediaDevices: false, ua: AND }).kind, 'unsupported');
  assert.equal(mapCameraError(err('NotAllowedError'), { ua: AND }).canRetry, true);
});
test('cam-access: in-app browsers point to Safari/Chrome', () => {
  assert.equal(detectInAppBrowser(IOS + ' Instagram 300'), 'Instagram');
  assert.equal(detectInAppBrowser(AND), null);
  assert.match(mapCameraError(err('NotAllowedError'), { ua: IOS + ' FBAN/FBIOS' }).steps.join(' '), /Safari/);
});
test('cam-access: ladder and fallback', async () => {
  const m = cameraConstraintLadder({ mobile: true, preferred: { width: { ideal: 1280 } } });
  assert.equal(m[0].video.width.ideal, 640);
  assert.equal(m.at(-1).video, true);
  const calls = [];
  const md = { async getUserMedia(c) { calls.push(c); if (c.video !== true) throw err('OverconstrainedError'); return { id: 's', getTracks: () => [] }; } };
  assert.equal((await acquireCamera(md, m)).id, 's');
  assert.equal(calls.length, 2);
  await assert.rejects(acquireCamera({ async getUserMedia() { throw err('NotAllowedError'); } }, m), { name: 'NotAllowedError' });
  assert.equal(isSecureOrigin({ protocol: 'http:', hostname: '10.0.0.2' }), false);
});
