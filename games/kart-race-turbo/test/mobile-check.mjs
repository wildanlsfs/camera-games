// node test/mobile-check.mjs http://127.0.0.1:4174/  — headless HP emulation, screenshots in test/mobile-shots/
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire('/Users/user/Documents/Development/projects/yolo-dev/play-party/node_modules/');
const { chromium } = require('playwright');
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'mobile-shots');
const base = process.argv[2] || 'http://127.0.0.1:4174/';
const VPS = (process.env.VPS || '390x844,844x390,360x640,640x360,412x915,915x412').split(',').map((v) => v.split('x').map(Number));
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'];
const problems = [];
const MEASURE = (sel) => { const W = innerWidth, H = innerHeight, o = []; for (const el of document.querySelectorAll(sel)) { const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) continue; const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) continue; o.push({ id: el.id || el.className.toString().slice(0, 28), l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), W, H }); } return o; };
function check(tag, items) { for (const i of items) if (i.l < -1 || i.t < -1 || i.r > i.W + 1 || i.b > i.H + 1) problems.push(`${tag}: ${i.id} keluar layar [${i.l},${i.t},${i.r},${i.b}] di ${i.W}x${i.H}`); }
async function mk(b, w, h, init, ua = UA) { const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, userAgent: ua, permissions: ['camera'] }); if (init) await ctx.addInitScript(init); const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('dialog', (d) => { problems.push('DIALOG ' + d.message()); d.dismiss(); }); return { ctx, page, errs }; }
const deny = (n) => `navigator.mediaDevices.getUserMedia = () => Promise.reject(Object.assign(new Error('x'), {name:'${n}'}));`;
const SCR = '.wz-step:not(.hidden), .overlay-modal:not(.hidden) .cream-card, #top-bar .pill-btn:not(.hidden)';
const HUD = '#top-bar .pill-btn:not(.hidden), #hud-p1 .hud-pill, #hud-p1 .energy-bar, #hud-p2 .hud-pill, #hud-p2 .energy-bar, #minimap-card, .webcam-pip, #steer-pad, [data-touch], #event-banner:not(.hidden)';
const b = await chromium.launch({ headless: true, args: ARGS });
for (const [w, h] of VPS) {
  const tag = `${w}x${h}`;
  const { ctx, page, errs } = await mk(b, w, h);
  await page.goto(base + '?debug'); await page.waitForFunction(() => window.__game && window.__game.getState); await page.waitForTimeout(1200);
  await page.screenshot({ path: `${OUT}/${tag}-1-menu.png` }); check(`${tag} menu`, await page.evaluate(MEASURE, SCR));
  for (const [i, sel] of [['2-multi', '#wz-mode-multi'], ['3-racer', '#wz-multi-screen']]) { await page.click(sel); await page.waitForTimeout(600); await page.screenshot({ path: `${OUT}/${tag}-${i}.png` }); check(`${tag} ${i}`, await page.evaluate(MEASURE, SCR)); }
  await page.evaluate(() => { window.__game.startMode('2p', 'island', 'rufus'); document.getElementById('debug-panel').classList.add('hidden'); }); await page.waitForTimeout(1500);
  await page.screenshot({ path: `${OUT}/${tag}-4-2p.png` }); check(`${tag} 2p`, await page.evaluate(MEASURE, HUD));
  await ctx.close();
  const c2 = await mk(b, w, h); const p = c2.page;
  await p.goto(base + '?debug'); await p.waitForFunction(() => window.__game && window.__game.getState); await p.waitForTimeout(800);
  await p.evaluate(() => window.__game.startMode('1p', 'island', 'rufus')); await p.waitForTimeout(1800);
  await p.evaluate(() => { document.getElementById('p1-item').textContent = '\u{1F680} ROCKET (tap PUNCH)'; document.getElementById('debug-panel').classList.add('hidden'); });
  await p.screenshot({ path: `${OUT}/${tag}-5-race1p.png` }); check(`${tag} race`, await p.evaluate(MEASURE, HUD));
  await p.evaluate(() => { const e = document.getElementById('event-banner'); e.textContent = 'LAP 2!'; e.classList.remove('hidden'); });
  await p.screenshot({ path: `${OUT}/${tag}-5b-banner.png` });
  await p.keyboard.press('Escape'); await p.waitForTimeout(400); await p.screenshot({ path: `${OUT}/${tag}-6-pause.png` }); check(`${tag} pause`, await p.evaluate(MEASURE, '#pause-modal:not(.hidden) .cream-card')); await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  await p.evaluate(() => window.__game.openCalibrationScreen('1p')); await p.waitForTimeout(700);
  await p.screenshot({ path: `${OUT}/${tag}-7-izin.png` }); check(`${tag} izin`, await p.evaluate(MEASURE, '#calib-modal:not(.hidden) .cream-card, #btn-start-cam, #btn-skip-cam'));
  const sc = await p.evaluate(() => { const c = document.querySelector('#calib-modal .cream-card'); const r = c.getBoundingClientRect(); const m = document.getElementById('calib-modal'); return { top: r.top, bot: r.bottom, H: innerHeight, scrollable: m.scrollHeight > m.clientHeight, ov: getComputedStyle(m).overflowY }; });
  if ((sc.top < 0 || sc.bot > sc.H) && !/auto|scroll/.test(sc.ov)) problems.push(`${tag} izin: kartu terpotong tanpa scroll ${JSON.stringify(sc)}`);
  await p.click('#btn-start-cam'); await p.waitForTimeout(3500);
  await p.screenshot({ path: `${OUT}/${tag}-8-kalibrasi.png`});
  if (!(await p.evaluate(() => !!document.getElementById('webcam-video').srcObject))) problems.push(`${tag}: stream kosong setelah izin`);
  await p.setViewportSize({ width: h, height: w }); await p.waitForTimeout(500);
  if ((await p.evaluate(() => document.getElementById('webcam-video').srcObject?.getVideoTracks()[0]?.readyState)) !== 'live') problems.push(`${tag}: kamera putus setelah rotasi`);
  await p.setViewportSize({ width: w, height: h });
  await p.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }); await p.waitForTimeout(300);
  if (!(await p.evaluate(() => document.getElementById('webcam-video').srcObject === null))) problems.push(`${tag}: kamera tidak berhenti saat hidden`);
  await p.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }); await p.waitForTimeout(1500);
  if ((await p.evaluate(() => document.getElementById('webcam-video').srcObject?.getVideoTracks()[0]?.readyState)) !== 'live') problems.push(`${tag}: kamera tidak pulih`);
  await p.evaluate(() => window.__game.startMode('1p', 'island', 'rufus')); await p.waitForTimeout(1500);
  await p.screenshot({ path: `${OUT}/${tag}-9-race-kamera.png` }); check(`${tag} race+kamera`, await p.evaluate(MEASURE, HUD));
  if (c2.errs.length) problems.push(`${tag} errors: ${c2.errs.join(' | ')}`);
  await c2.ctx.close();
}
for (const n of ['NotAllowedError', 'NotFoundError', 'NotReadableError', 'OverconstrainedError', 'SecurityError']) {
  const { ctx, page } = await mk(b, 390, 844, deny(n)); await page.goto(base + '?debug'); await page.waitForFunction(() => window.__game); 
  await page.evaluate(() => window.__game.openCalibrationScreen('1p')); await page.waitForTimeout(400);
  await page.click('#btn-start-cam'); await page.waitForTimeout(700);
  const t = await page.evaluate(() => ({ e: document.getElementById('calib-error').textContent.slice(0, 60), retry: !document.getElementById('btn-start-cam').classList.contains('hidden'), dis: document.getElementById('btn-start-cam').disabled, screen: document.body.dataset.screen }));
  console.log(n, JSON.stringify(t)); await page.screenshot({ path: `${OUT}/izin-${n}.png` });
  if (t.dis || t.screen !== 'calibrate' || !t.e) problems.push(`${n}: state tidak benar`);
  await ctx.close();
}
{ // ditolak lalu coba lagi
  const init = `(() => { const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); let n = 0; navigator.mediaDevices.getUserMedia = (c) => (n++ === 0) ? Promise.reject(Object.assign(new Error('x'), {name:'NotAllowedError'})) : real(c); })();`;
  const { ctx, page } = await mk(b, 390, 844, init); await page.goto(base + '?debug'); await page.waitForFunction(() => window.__game);
  await page.evaluate(() => window.__game.openCalibrationScreen('1p')); await page.click('#btn-start-cam'); await page.waitForTimeout(600);
  await page.click('#btn-start-cam'); await page.waitForTimeout(3000);
  const ok = await page.evaluate(() => ({ s: !!document.getElementById('webcam-video').srcObject, err: document.getElementById('calib-error').classList.contains('hidden') }));
  console.log('coba lagi', JSON.stringify(ok)); if (!ok.s || !ok.err) problems.push('coba lagi gagal');
  await page.screenshot({ path: `${OUT}/izin-coba-lagi-berhasil.png` }); await ctx.close();
}
{ // tanpa kamera -> lanjut tanpa kamera
  const { ctx, page } = await mk(b, 390, 844, deny('NotFoundError')); await page.goto(base + '?debug'); await page.waitForFunction(() => window.__game);
  await page.evaluate(() => window.__game.startMode('1p', 'island', 'rufus')); await page.waitForTimeout(500);
  await page.evaluate(() => window.__game.openCalibrationScreen('1p')); await page.click('#btn-start-cam'); await page.waitForTimeout(500); await page.click('#btn-skip-cam'); await page.waitForTimeout(500);
  console.log('tanpa kamera screen:', await page.evaluate(() => document.body.dataset.screen)); await ctx.close();
}
{ const { ctx, page } = await mk(b, 390, 844, deny('NotAllowedError'), UA + ' Instagram 300.0'); await page.goto(base + '?debug'); await page.waitForFunction(() => window.__game);
  await page.evaluate(() => window.__game.openCalibrationScreen('1p')); await page.waitForTimeout(400); await page.screenshot({ path: `${OUT}/izin-inapp-pra.png` }); await page.click('#btn-start-cam'); await page.waitForTimeout(600); await page.screenshot({ path: `${OUT}/izin-inapp-ditolak.png` }); await ctx.close(); }
await b.close();
console.log(problems.length ? 'MASALAH:\n' + problems.join('\n') : 'TIDAK ADA MASALAH TERUKUR');
