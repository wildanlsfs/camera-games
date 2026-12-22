import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyCamError, constraintLadder, detectEnv, CameraSession, gumTimed } from '../cam-access.js';

const E = (name) => Object.assign(new Error(name), { name });
const base = { ios: false, android: true, inApp: false, secure: true, hasMedia: true };

test('pemetaan error getUserMedia -> jenis + pesan Indonesia', () => {
  assert.equal(classifyCamError(E('NotAllowedError'), base).kind, 'denied');
  assert.match(classifyCamError(E('NotAllowedError'), base).steps.join(' '), /gembok/);
  assert.match(classifyCamError(E('NotAllowedError'), { ...base, ios: true, android: false }).steps.join(' '), /Safari/);
  assert.equal(classifyCamError(E('NotFoundError'), base).kind, 'nodevice');
  assert.equal(classifyCamError(E('NotReadableError'), base).kind, 'busy');
  assert.equal(classifyCamError(E('OverconstrainedError'), base).kind, 'overconstrained');
  assert.equal(classifyCamError(E('SecurityError'), { ...base, secure: false }).kind, 'insecure');
  assert.equal(classifyCamError(E('ModelLoadError'), base).kind, 'model');
  assert.equal(classifyCamError(E('Aneh'), base).kind, 'unknown');
});
test('browser dalam aplikasi diarahkan ke Chrome/Safari; tanpa mediaDevices', () => {
  const r = classifyCamError(E('NotAllowedError'), { ...base, inApp: true });
  assert.equal(r.kind, 'inapp'); assert.match(r.steps.join(' '), /Chrome/);
  assert.match(classifyCamError(E('NotAllowedError'), { ...base, inApp: true, ios: true, android: false }).steps.join(' '), /Safari/);
  assert.equal(classifyCamError(E('TypeError'), { ...base, hasMedia: false, secure: false }).kind, 'insecure');
  assert.equal(classifyCamError(E('TypeError'), { ...base, hasMedia: false }).kind, 'unsupported');
});
test('constraint berlapis: ideal rendah di HP, fallback video:true', () => {
  const m = constraintLadder({ mobile: true });
  assert.equal(m[0].video.facingMode, 'user'); assert.equal(m[0].video.width.ideal, 640); assert.equal(m[0].video.frameRate.ideal, 30);
  assert.equal(m[1].video, true); assert.equal(constraintLadder({})[0].video.width.ideal, 1280);
});
test('detectEnv membaca user agent', () => {
  assert.equal(detectEnv({ userAgent: 'Mozilla/5.0 (iPhone) AppleWebKit Instagram 300', mediaDevices: {} }, { hostname: 'x', protocol: 'https:' }).inApp, true);
  assert.equal(detectEnv({ userAgent: 'Mozilla/5.0 (Linux; Android 13) Chrome/120 Mobile Safari/537', mediaDevices: { getUserMedia() {} } }, { hostname: 'x', protocol: 'https:' }).inApp, false);
});
test('CameraSession: OverconstrainedError mengulang dengan video:true; stream lama dihentikan', async () => {
  const calls = []; let stopped = 0;
  const stream = { getTracks: () => [{ stop: () => stopped++ }], getVideoTracks: () => [{ addEventListener() {} }] };
  const nav = { userAgent: 'x', mediaDevices: { async getUserMedia(c) { calls.push(c); if (c.video !== true) throw E('OverconstrainedError'); return stream; } } };
  const video = { setAttribute() {}, play: async () => {}, srcObject: null };
  const s = new CameraSession(video, { nav });
  await s.open(); assert.equal(calls.length, 2); assert.equal(s.live, true);
  await s.open(); assert.equal(stopped, 1); // stream lama dihentikan sebelum meminta baru
});
test('CameraSession: ditolak lalu coba lagi berhasil', async () => {
  let n = 0; const stream = { getTracks: () => [], getVideoTracks: () => [{ addEventListener() {} }] };
  const nav = { userAgent: 'x', mediaDevices: { async getUserMedia() { if (n++ === 0) throw E('NotAllowedError'); return stream; } } };
  const s = new CameraSession({ setAttribute() {}, play: async () => {} }, { nav });
  await assert.rejects(s.open(), { name: 'NotAllowedError' }); assert.equal(s.state, 'error');
  await s.open(); assert.equal(s.live, true);
});

test('play() yang menggantung (browser TV) → CameraTimeout + kamera dilepas, bukan macet selamanya', async () => {
  let stopped = 0;
  const stream = { getTracks: () => [{ stop() { stopped++; } }], getVideoTracks: () => [{ addEventListener() {} }] };
  const nav = { userAgent: 'x', mediaDevices: { getUserMedia: async () => stream } };
  const video = { setAttribute() {}, play: () => new Promise(() => {}), srcObject: null, videoWidth: 0 };
  const s = new CameraSession(video, { nav, playTimeoutMs: 30 });
  await assert.rejects(s.open(), (e) => e.name === 'CameraTimeout');
  assert.equal(stopped, 1); assert.equal(s.state, 'error');
  assert.equal(classifyCamError(E('CameraTimeout'), base).kind, 'timeout');
});
test('play() lambat tapi gambar sudah ada (videoWidth>0) → tetap lanjut', async () => {
  const stream = { getTracks: () => [], getVideoTracks: () => [{ addEventListener() {} }] };
  const nav = { userAgent: 'x', mediaDevices: { getUserMedia: async () => stream } };
  const video = { setAttribute() {}, play: () => new Promise(() => {}), srcObject: null, videoWidth: 640 };
  const s = new CameraSession(video, { nav, playTimeoutMs: 30 });
  await s.open(); assert.equal(s.state, 'live');
});

test('NotReadable pada percobaan pertama → coba constraint lebih longgar (webcam TV/USB)', async () => {
  const calls = [];
  const stream = { getTracks: () => [], getVideoTracks: () => [{ addEventListener() {} }] };
  const nav = { userAgent: 'x', mediaDevices: { getUserMedia: async (c) => { calls.push(c); if (calls.length === 1) throw E('NotReadableError'); return stream; } } };
  const video = { setAttribute() {}, play: async () => {}, srcObject: null, videoWidth: 640 };
  const s = new CameraSession(video, { nav });
  await s.open();
  assert.equal(calls.length, 2); assert.equal(s.state, 'live');
});

const okStream = () => ({ getTracks: () => [{ stop() {} }], getVideoTracks: () => [{ addEventListener() {} }] });
test('webcam USB di TV: semua pengaturan umum gagal -> dibuka lewat deviceId', async () => {
  const calls = [];
  const md = { enumerateDevices: async () => [{ kind: 'audioinput', deviceId: 'a' }, { kind: 'videoinput', deviceId: 'usb1' }],
    getUserMedia: async (c) => { calls.push(c.video); if (!c.video.deviceId) throw E('NotReadableError'); return okStream(); } };
  const s = new CameraSession({ setAttribute() {}, play: async () => {}, videoWidth: 640 }, { nav: { userAgent: 'x', mediaDevices: md } });
  await s.open(); assert.equal(s.live, true); assert.equal(calls.at(-1).deviceId.exact, 'usb1');
});
test('terbuka tapi tanpa gambar -> percobaan berikutnya memakai pengaturan lain', async () => {
  const calls = []; let good = false;
  const md = { getUserMedia: async (c) => { calls.push(c.video); good = c.video === true; return okStream(); } };
  const video = { setAttribute() {}, play: () => (good ? Promise.resolve() : new Promise(() => {})), videoWidth: 0 };
  const s = new CameraSession(video, { nav: { userAgent: 'x', mediaDevices: md }, playTimeoutMs: 20 });
  await assert.rejects(s.open(), (e) => e.noFrames === true); await s.open();
  assert.equal(calls.at(-1), true); assert.equal(s.live, true);
});
test('izin ditolak tidak dicoba berulang; getUserMedia yang diam diberi batas waktu', async () => {
  let n = 0; const s = new CameraSession({}, { nav: { userAgent: 'x', mediaDevices: { getUserMedia: async () => { n++; throw E('NotAllowedError'); } } } });
  await assert.rejects(s.open(), { name: 'NotAllowedError' }); assert.equal(n, 1);
  await assert.rejects(gumTimed({ getUserMedia: () => new Promise(() => {}) }, {}, 20), { name: 'CameraTimeout' });
});
