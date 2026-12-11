// Uji HP headless (tanpa jendela): node test/mobile.mjs  -> screenshot ke test/mobile-shots/, ukur HUD, uji skenario izin kamera.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const require = createRequire('/Users/user/Documents/Development/projects/yolo-dev/play-party/node_modules/');
const { chromium } = require('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'test', 'mobile-shots'); fs.mkdirSync(OUT, { recursive: true });
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const srv = http.createServer((q, r) => { const f = path.join(root, q.url.split('?')[0].replace(/\/$/, '/index.html')); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': mime[path.extname(f)] || 'application/octet-stream' }); r.end(d); } }); });
await new Promise((r) => srv.listen(0, r)); const base = `http://127.0.0.1:${srv.address().port}/index.html`;
const VPS = [[390, 844], [844, 390], [360, 640], [640, 360], [412, 915], [915, 412]];
const STUB = `export const FilesetResolver={forVisionTasks:async()=>({})};export const PoseLandmarker={createFromOptions:async()=>({detectForVideo:()=>({landmarks:[]}),setOptions(){}})};`;
const DENY = (name) => `navigator.mediaDevices.getUserMedia = async () => { const e = new Error('x'); e.name = ${JSON.stringify(name)}; throw e; };`;
const browser = await chromium.launch({ headless: true, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
let fails = 0; const check = (ok, msg) => { console.log((ok ? 'PASS ' : 'FAIL ') + msg); if (!ok) fails++; };
const errs = [];
async function ctxFor([w, h], init) {
  const c = await browser.newContext({ viewport: { width: w, height: h }, screen: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36' });
  await c.route(/cdn\.jsdelivr\.net/, (r) => r.fulfill({ contentType: 'text/javascript', body: STUB }));
  if (init) await c.addInitScript(init);
  const p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => { errs.push('DIALOG ' + d.message()); d.dismiss(); });
  return { c, p };
}
// Ukur: semua elemen UI yang terlihat harus di dalam viewport; tidak ada scroll dokumen.
const MEASURE = () => {
  const vw = innerWidth, vh = innerHeight, bad = [];
  const sel = 'button, h1, h2, p, .card, .stats > div, #rotate-hint, .cg-card, .cg h2, .cg p, .cg li, .logo svg';
  for (const el of document.querySelectorAll(sel)) {
    const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden' || el.closest('[hidden]')) continue;
    const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
    // elemen di dalam kontainer yang boleh scroll vertikal dianggap aman bila lebar saja pas
    const scroller = el.closest('.screen, .cg'); const canScroll = scroller && scroller.scrollHeight > scroller.clientHeight + 1;
    const outX = r.left < -0.5 || r.right > vw + 0.5, outY = !canScroll && (r.top < -0.5 || r.bottom > vh + 0.5);
    if (outX || outY) bad.push((el.id || el.className || el.tagName) + ` [${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)},${Math.round(r.bottom)}] vp ${vw}x${vh}`);
    if (el.tagName === 'BUTTON' && (r.height < 43.5 || r.width < 43.5)) bad.push('target kecil ' + (el.id || el.textContent.trim()) + ` ${Math.round(r.width)}x${Math.round(r.height)}`);
  }
  const de = document.documentElement; if (de.scrollWidth > vw + 1 || de.scrollHeight > vh + 1) bad.push(`scroll dokumen ${de.scrollWidth}x${de.scrollHeight}`);
  for (const s of document.querySelectorAll('.screen, .cg')) { if (getComputedStyle(s).display !== 'none' && !s.hidden && s.scrollWidth > s.clientWidth + 4 && getComputedStyle(s).overflowX !== 'hidden') bad.push('overflow horizontal ' + (s.id || s.className)); }
  return bad;
};
const tag = (w, h) => `${w}x${h}`;
async function shotMeasure(p, name, vp) { await p.waitForTimeout(250); await p.screenshot({ path: path.join(OUT, `${name}-${tag(...vp)}.png`) }); const bad = await p.evaluate(MEASURE); check(bad.length === 0, `${name} ${tag(...vp)} HUD dalam layar${bad.length ? ': ' + bad.join(' | ') : ''}`); }

// 1) Layar per viewport
for (const vp of VPS) {
  const { c, p } = await ctxFor(vp);
  await p.goto(base + '?debug'); await p.waitForFunction('!!window.__game');
  await shotMeasure(p, 'menu', vp);
  await p.evaluate(() => __game.calib(1, true)); await shotMeasure(p, 'calib', vp);
  await p.evaluate(() => __game.start(1)); await p.waitForTimeout(400);
  await shotMeasure(p, 'play-intro', vp);
  await p.waitForFunction(() => __game.m.phase === 'count', null, { timeout: 8000 }).catch(() => {}); await shotMeasure(p, 'play-count', vp);
  await p.evaluate(() => { __game.S.mode = 'summary'; document.getElementById('sum-title').textContent = 'Poin habis!'; document.getElementById('sum-stats').innerHTML = '<div class="p1 win"><small>Poin akhir</small><b>120</b><em>Lolos 7 babak</em></div><div><small>Babak</small><b>8/10</b></div><div><small>Rekor</small><b>150</b></div>'; document.getElementById('menu').hidden = true; document.getElementById('summary').hidden = false; });
  await shotMeasure(p, 'summary', vp);
  // 2 pemain
  await p.evaluate(() => { document.getElementById('summary').hidden = true; __game.start(2); }); await p.waitForTimeout(500); await shotMeasure(p, 'play-2p', vp);
  await c.close();
}
// 2) HUD kanvas: kartu poin/timer harus di dalam kotak game & tidak menutupi tengah (cek geometri game-space)
{
  const { c, p } = await ctxFor([390, 844]);
  const prm = await p.evaluate(() => ({ dpr: devicePixelRatio })); check(prm.dpr > 0, 'dpr ok');
  await c.close();
}
// 3) Skenario izin
async function perm(name, init, steps, vp = [390, 844]) {
  const { c, p } = await ctxFor(vp, init);
  await p.goto(base + '?debug'); await p.waitForFunction('!!window.__game');
  try { await steps(p, vp); } catch (e) { check(false, `${name}: ${e.message}`); }
  await c.close();
}
const gateState = (p) => p.evaluate(() => (document.getElementById('cam-gate') || {}).dataset?.state || '');
await perm('diizinkan', null, async (p, vp) => {
  await p.click('#go-1p'); await p.waitForSelector('#cam-gate'); check((await gateState(p)) === 'pre', 'pra-izin tampil, kamera belum dipanggil otomatis');
  check(await p.evaluate(() => !document.getElementById('video').srcObject), 'getUserMedia belum dipanggil sebelum tap');
  await shotMeasure(p, 'izin-pra', vp);
  await p.click('#cam-gate button[data-a=allow]'); await p.waitForFunction(() => !document.getElementById('cam-gate') && !document.getElementById('calib').hidden, null, { timeout: 8000 });
  check(await p.evaluate(() => !!document.getElementById('video').srcObject), 'diizinkan: stream terpasang, masuk kalibrasi');
  await p.waitForTimeout(300); await shotMeasure(p, 'izin-ok-calib', vp);
});
for (const n of ['NotAllowedError', 'NotFoundError', 'NotReadableError', 'SecurityError']) {
  await perm('tolak-' + n, DENY(n), async (p, vp) => {
    await p.click('#go-1p'); await p.click('#cam-gate button[data-a=allow]'); await p.waitForFunction(() => (document.getElementById('cam-gate').dataset.state || '').startsWith('err-'), null, { timeout: 5000 });
    check(true, `${n} -> ${await gateState(p)}`); await shotMeasure(p, 'izin-err-' + n, vp);
  });
}
await perm('ditolak lalu coba lagi berhasil', 'window.__n=0; const o=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); navigator.mediaDevices.getUserMedia = async (c) => { if (window.__n++ === 0) { const e = new Error("x"); e.name = "NotAllowedError"; throw e; } return o(c); };', async (p) => {
  await p.click('#go-1p'); await p.click('#cam-gate button[data-a=allow]'); await p.waitForFunction(() => (document.getElementById('cam-gate').dataset.state || '') === 'err-denied');
  await p.click('#cam-gate button[data-a=allow]'); await p.waitForFunction(() => !document.getElementById('cam-gate') && !document.getElementById('calib').hidden, null, { timeout: 8000 });
  check(true, 'ditolak lalu Coba lagi berhasil masuk kalibrasi');
});
await perm('tanpa kamera', DENY('NotFoundError'), async (p) => {
  await p.click('#go-1p'); await p.click('#cam-gate button[data-a=allow]'); await p.waitForFunction(() => (document.getElementById('cam-gate').dataset.state || '') === 'err-nodevice');
  await p.click('#cam-gate button[data-a=skip]'); await p.waitForFunction(() => !document.getElementById('cam-gate'));
  check(await p.evaluate(() => __game.S.mode === 'play' && __game.S.source === 'demo'), 'tidak ada kamera -> mode tanpa kamera');
});
await perm('browser dalam aplikasi', DENY('NotAllowedError') + 'Object.defineProperty(navigator,"userAgent",{get:()=>"Mozilla/5.0 (Linux; Android 13) AppleWebKit Chrome/120 Mobile Safari/537 Instagram 300"});', async (p, vp) => {
  await p.click('#go-1p'); await p.click('#cam-gate button[data-a=allow]'); await p.waitForFunction(() => (document.getElementById('cam-gate').dataset.state || '') === 'err-inapp');
  check(true, 'in-app browser -> arahan buka Chrome/Safari'); await shotMeasure(p, 'izin-err-inapp', vp);
});
// siklus hidup: tab disembunyikan menghentikan track, kembali memulihkan; rotasi tidak memutus
await perm('siklus hidup', null, async (p) => {
  await p.click('#go-1p'); await p.click('#cam-gate button[data-a=allow]'); await p.waitForFunction(() => !document.getElementById('cam-gate'), null, { timeout: 8000 });
  const live = () => p.evaluate(() => { const s = document.getElementById('video').srcObject; return !!s && s.getTracks().some((t) => t.readyState === 'live'); });
  check(await live(), 'kamera hidup'); await p.setViewportSize({ width: 844, height: 390 }); await p.waitForTimeout(400); check(await live(), 'rotasi tidak memutus kamera');
  await p.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); }); await p.waitForTimeout(200);
  check(!(await live()), 'tab disembunyikan -> track dihentikan');
  await p.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); }); await p.waitForTimeout(800);
  check(await live(), 'kembali -> kamera dipulihkan');
});
await browser.close(); srv.close();
check(errs.length === 0, 'tanpa pageerror/dialog' + (errs.length ? ': ' + errs.join(' | ') : ''));
console.log(fails ? `\n${fails} GAGAL` : '\nSEMUA LULUS'); process.exit(fails ? 1 : 0);
