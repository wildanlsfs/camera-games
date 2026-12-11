// node test/skip-check.mjs <url> <WxH>  : jalur nyata menu -> kalibrasi -> "Play Without Camera" -> balapan, tanpa kamera
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire('/Users/user/Documents/Development/projects/yolo-dev/play-party/node_modules/');
const { chromium } = require('playwright');
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'mobile-shots');
const [w, h] = (process.argv[3] || '390x844').split('x').map(Number);
const b = await chromium.launch({ headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, permissions: [] });
await ctx.addInitScript(`navigator.mediaDevices.getUserMedia = () => Promise.reject(Object.assign(new Error('x'), {name:'NotFoundError'}));`);
const p = await ctx.newPage();
await p.goto(process.argv[2]); await p.waitForTimeout(1200);
for (const sel of ['#wz-mode-solo', '#wz-racer-next', '#wz-circuit-next', '#wz-start']) { await p.click(sel); await p.waitForTimeout(500); }
console.log('setelah start:', await p.evaluate(() => document.body.dataset.screen));
await p.screenshot({ path: `${OUT}/${w}x${h}-kal-kartu.png` });
const box = await p.evaluate(() => { const c = document.querySelector('#calib-modal .cream-card').getBoundingClientRect(); const m = document.getElementById('calib-modal'); return { top: Math.round(c.top), bottom: Math.round(c.bottom), H: innerHeight, scroll: m.scrollHeight > m.clientHeight + 1 }; });
console.log('kartu kalibrasi', JSON.stringify(box));
await p.click('#btn-start-cam'); await p.waitForTimeout(800);
await p.screenshot({ path: `${OUT}/${w}x${h}-kal-error.png` });
await p.click('#btn-skip-cam'); await p.waitForTimeout(1500);
console.log('setelah skip:', await p.evaluate(() => document.body.dataset.screen));
await p.screenshot({ path: `${OUT}/${w}x${h}-kal-lanjut-balapan.png` });
await b.close();
