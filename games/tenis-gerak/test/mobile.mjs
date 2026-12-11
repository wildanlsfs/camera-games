// Uji HP headless (tanpa jendela): node test/mobile.mjs  -> screenshot ke test/mobile-shots/, ukur HUD, uji skenario izin kamera.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
const require = createRequire('/Users/user/Documents/Development/projects/yolo-dev/play-party/node_modules/');
const { chromium } = require('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'test', 'mobile-shots'); fs.mkdirSync(OUT, { recursive: true });
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const srv = http.createServer((q, r) => { const f = path.join(root, q.url.split('?')[0].replace(/\/$/, '/index.html')); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': mime[path.extname(f)] || 'application/octet-stream' }); r.end(d); } }); });
await new Promise((r) => srv.listen(0, r)); const base = `http://127.0.0.1:${srv.address().port}/index.html`;
const VPS = [[390, 844], [844, 390], [360, 640], [640, 360], [412, 915], [915, 412]];
const STUB = `export const FilesetResolver={forVisionTasks:async()=>({})};export const PoseLandmarker={createFromOptions:async()=>({detectForVideo:()=>({landmarks:[]}),setOptions(){}})};`;
const DENY = (name) => `navigator.mediaDevices.getUserMedia = async () => { const e = new Error('x'); e.name = ${JSON.stringify(name)}; throw e; };`;
const browser = await chromium.launch({ headless: true, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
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
  const vis = (el) => { const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.05) return false; for (let e = el; e; e = e.parentElement) { if (e.hidden && !e.classList.contains('screen')) return false; const c = getComputedStyle(e); if (c.visibility === 'hidden' || c.display === 'none') return false; } return true; };
  const sel = '#hud-scoreboard, #pip-wrap, #pip2-wrap, #hud-power, .hud-controls, .icon-btn, #hud-big-msg, #toast-box, .screen.is-active .modal-card, .screen.is-active .title-wrap, .screen.is-active .calib-card, .screen.is-active button, .screen.is-active h1, .screen.is-active h2, .cg-card, .cg button, .cg h2, .cg p, .cg li';
  for (const el of document.querySelectorAll(sel)) {
    if (!vis(el)) continue; const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
    const sc = el.closest('.screen, .cg, .modal-card'); const canScroll = sc && sc.scrollHeight > sc.clientHeight + 1 && getComputedStyle(sc).overflowY !== 'visible';
    if (r.left < -0.5 || r.right > vw + 0.5 || (!canScroll && (r.top < -0.5 || r.bottom > vh + 0.5))) bad.push((el.id || el.className) + ` [${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)},${Math.round(r.bottom)}] vp ${vw}x${vh}`);
    if (el.tagName === 'BUTTON' && (r.height < 43.5 || r.width < 43.5)) bad.push('target kecil ' + (el.id || el.textContent.trim()) + ` ${Math.round(r.width)}x${Math.round(r.height)}`);
  }
  // HUD permanen tidak menutupi area aksi inti (tengah 40% x 40%)
  const cx0 = vw * 0.3, cx1 = vw * 0.7, cy0 = vh * 0.3, cy1 = vh * 0.7;
  if (document.body.dataset.activeScreen === 'play') for (const el of document.querySelectorAll('#hud-scoreboard, #pip-wrap, #pip2-wrap, #hud-power, .hud-controls, #toast-box, #hud-big-msg')) {
    if (!vis(el)) continue; const r = el.getBoundingClientRect(); if (!r.width) continue;
    if (r.left < cx1 && r.right > cx0 && r.top < cy1 && r.bottom > cy0) bad.push('menutupi area tengah: ' + (el.id || el.className));
  }
  // nama pemain tidak terpotong
  for (const el of document.querySelectorAll('.player-name')) { if (!vis(el)) continue; if (el.scrollWidth > el.clientWidth + 0.5) bad.push('nama terpotong: ' + el.textContent + ` ${el.scrollWidth}>${el.clientWidth}`); }
  // toast/big-msg tidak beririsan dengan PiP, papan skor, bar kekuatan, kontrol
  const R = (e) => e.getBoundingClientRect(), hit = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  for (const t of document.querySelectorAll('#toast-box, #hud-big-msg')) { if (!vis(t)) continue; const tr = R(t); if (!tr.width) continue;
    for (const o of document.querySelectorAll('#pip-wrap, #pip2-wrap, #hud-scoreboard, #hud-power, .hud-controls')) { if (vis(o) && hit(tr, R(o))) bad.push(`${t.id} beririsan dengan ${o.id || o.className}`); } }
  const de = document.documentElement; if (de.scrollWidth > vw + 1 || de.scrollHeight > vh + 1) bad.push(`scroll dokumen ${de.scrollWidth}x${de.scrollHeight}`);
  return bad;
};
const tag = (w, h) => `${w}x${h}`;
async function shotMeasure(p, name, vp) { await p.waitForTimeout(250); await p.screenshot({ path: path.join(OUT, `${name}-${tag(...vp)}.png`) }); const bad = await p.evaluate(MEASURE); check(bad.length === 0, `${name} ${tag(...vp)} HUD dalam layar${bad.length ? ': ' + bad.join(' | ') : ''}`); }

// 1) Layar per viewport
for (const vp of VPS) {
  const { c, p } = await ctxFor(vp);
  await p.goto(base + '?debug&manual=1&seed=7'); await p.waitForFunction('!!window.__tg'); await p.waitForTimeout(700);
  await shotMeasure(p, 'title', vp);
  await p.click('#btn-start-nocam'); await p.waitForTimeout(500); await shotMeasure(p, 'menu', vp);
  await p.evaluate(() => { document.querySelector('[data-mode="2p"]').click(); }); await p.waitForTimeout(200); await shotMeasure(p, 'menu-2p', vp);
  await p.evaluate(() => { document.querySelector('[data-mode="1p"]').click(); });
  await p.click('#btn-menu-play'); await p.waitForTimeout(900); await p.evaluate(() => window.__tg.hud.toast('Servis: angkat tangan lalu ayunkan!', 8000, 'info')); await p.waitForTimeout(300); await shotMeasure(p, 'play-1p-nocam', vp);
  await p.evaluate(() => { window.__tg.S.source = 'pose'; window.__injectPose({ cx: 0.5, sx: 0.5, sy: 0.4, sw: 0.2, wx: 0.5, wy: 0.2 }); const h = document.getElementById('hud'); }); await p.waitForTimeout(500);
  await p.evaluate(() => { const hud = window.__tg; }); await shotMeasure(p, 'play-1p-pose', vp);
  await p.keyboard.press('Escape').catch(() => {}); await p.click('#btn-pause').catch(() => {}); await p.waitForTimeout(500); await shotMeasure(p, 'pause', vp);
  await c.close();
}
{ for (const vp of VPS) {
  const { c, p } = await ctxFor(vp);
  await p.goto(base + '?debug&manual=1&seed=7&autostart=1&mode=2p'); await p.waitForFunction('!!window.__tg && !!window.__tg.match'); await p.waitForTimeout(700);
  await p.evaluate(() => { window.__tg.S.source = 'pose'; window.__injectPose({ cx: 0.5, sx: 0.5, sy: 0.4, sw: 0.2, wx: 0.5, wy: 0.2, slot: 0 }); window.__injectPose({ cx: 0.5, sx: 0.5, sy: 0.4, sw: 0.2, wx: 0.5, wy: 0.2, slot: 1 }); }); await p.waitForTimeout(300);
  await p.evaluate(() => window.__tg.startMatch()); await p.waitForTimeout(800); await p.evaluate(() => window.__tg.hud.toast('Servis: angkat tangan lalu ayunkan!', 8000, 'info')); await p.waitForTimeout(400); await shotMeasure(p, 'play-2p', vp);
  await p.evaluate(() => { const m = window.__tg.match; m.score.games[0] = 3; m.score.over = true; m.score.winner = 0; }); 
  await c.close();
} }
// 3) Skenario izin
async function perm(name, init, steps, vp = [390, 844]) {
  const { c, p } = await ctxFor(vp, init);
  await p.goto(base + '?debug&manual=1'); await p.waitForFunction('!!window.__tg'); await p.waitForTimeout(600);
  try { await steps(p, vp); } catch (e) { check(false, `${name}: ${e.message}`); }
  await c.close();
}
const gateState = (p) => p.evaluate(() => (document.getElementById('cam-gate') || {}).dataset?.state || '');
await perm('diizinkan', null, async (p, vp) => {
  await p.click('#btn-start-camera'); await p.waitForSelector('#cam-gate'); check((await gateState(p)) === 'pre', 'pra-izin tampil, kamera belum dipanggil otomatis');
  check(await p.evaluate(() => !document.getElementById('cam').srcObject), 'getUserMedia belum dipanggil sebelum tap');
  await shotMeasure(p, 'izin-pra', vp);
  await p.click('#cam-gate button[data-a=allow]'); await p.waitForFunction(() => !document.getElementById('cam-gate') && document.getElementById('scr-calib').classList.contains('is-active'), null, { timeout: 8000 });
  check(await p.evaluate(() => !!document.getElementById('cam').srcObject), 'diizinkan: stream terpasang, masuk kalibrasi');
  await p.waitForTimeout(300); await shotMeasure(p, 'izin-ok-calib', vp);
});
for (const n of ['NotAllowedError', 'NotFoundError', 'NotReadableError', 'SecurityError']) {
  await perm('tolak-' + n, DENY(n), async (p, vp) => {
    await p.click('#btn-start-camera'); await p.click('#cam-gate button[data-a=allow]'); await p.waitForFunction(() => (document.getElementById('cam-gate').dataset.state || '').startsWith('err-'), null, { timeout: 5000 });
    check(true, `${n} -> ${await gateState(p)}`); await shotMeasure(p, 'izin-err-' + n, vp);
  });
}
await perm('ditolak lalu coba lagi berhasil', 'window.__n=0; const o=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); navigator.mediaDevices.getUserMedia = async (c) => { if (window.__n++ === 0) { const e = new Error("x"); e.name = "NotAllowedError"; throw e; } return o(c); };', async (p) => {
  await p.click('#btn-start-camera'); await p.click('#cam-gate button[data-a=allow]'); await p.waitForFunction(() => (document.getElementById('cam-gate').dataset.state || '') === 'err-denied');
  await p.click('#cam-gate button[data-a=allow]'); await p.waitForFunction(() => !document.getElementById('cam-gate') && document.getElementById('scr-calib').classList.contains('is-active'), null, { timeout: 8000 });
  check(true, 'ditolak lalu Coba lagi berhasil masuk kalibrasi');
});
await perm('tanpa kamera', DENY('NotFoundError'), async (p) => {
  await p.click('#btn-start-camera'); await p.click('#cam-gate button[data-a=allow]'); await p.waitForFunction(() => (document.getElementById('cam-gate').dataset.state || '') === 'err-nodevice');
  await p.click('#cam-gate button[data-a=skip]'); await p.waitForFunction(() => !document.getElementById('cam-gate'));
  check(await p.evaluate(() => __tg.S.source === 'keyboard' && document.getElementById('scr-menu').classList.contains('is-active')), 'tidak ada kamera -> mode tanpa kamera (menu pengaturan tampil)');
});
await perm('browser dalam aplikasi', DENY('NotAllowedError') + 'Object.defineProperty(navigator,"userAgent",{get:()=>"Mozilla/5.0 (Linux; Android 13) AppleWebKit Chrome/120 Mobile Safari/537 Instagram 300"});', async (p, vp) => {
  await p.click('#btn-start-camera'); await p.click('#cam-gate button[data-a=allow]'); await p.waitForFunction(() => (document.getElementById('cam-gate').dataset.state || '') === 'err-inapp');
  check(true, 'in-app browser -> arahan buka Chrome/Safari'); await shotMeasure(p, 'izin-err-inapp', vp);
});
// siklus hidup: tab disembunyikan menghentikan track, kembali memulihkan; rotasi tidak memutus
await perm('siklus hidup', null, async (p) => {
  await p.click('#btn-start-camera'); await p.click('#cam-gate button[data-a=allow]'); await p.waitForFunction(() => !document.getElementById('cam-gate'), null, { timeout: 8000 });
  const live = () => p.evaluate(() => { const s = document.getElementById('cam').srcObject; return !!s && s.getTracks().some((t) => t.readyState === 'live'); });
  check(await live(), 'kamera hidup'); await p.setViewportSize({ width: 844, height: 390 }); await p.waitForTimeout(400); check(await live(), 'rotasi tidak memutus kamera');
  await p.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); }); await p.waitForTimeout(200);
  check(!(await live()), 'tab disembunyikan -> track dihentikan');
  await p.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); }); await p.waitForTimeout(800);
  check(await live(), 'kembali -> kamera dipulihkan');
});
await browser.close(); srv.close();
check(errs.length === 0, 'tanpa pageerror/dialog' + (errs.length ? ': ' + errs.join(' | ') : ''));
console.log(fails ? `\n${fails} GAGAL` : '\nSEMUA LULUS'); process.exit(fails ? 1 : 0);
