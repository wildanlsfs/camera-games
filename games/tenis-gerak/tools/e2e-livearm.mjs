// e2e lengan live: suntik landmark, periksa sudut sendi karakter berubah sesuai, ambil screenshot (tangan tinggi, lurus ke samping, forehand, backhand).
import { createRequire } from 'node:module';
const require = createRequire('/Users/user/Documents/Development/projects/yolo-dev/play-party/node_modules/');
const { chromium } = require('playwright');
const base = process.argv[2] || 'http://localhost:8851/tenis-gerak/index.html';
const dir = new URL('../shots/', import.meta.url).pathname;
const b = await chromium.launch({ headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); }); p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
const ok = (c, msg) => { console.log((c ? 'OK   ' : 'FAIL ') + msg); if (!c) process.exitCode = 1; };
await p.goto(base + '?manual=1&seed=5'); await p.waitForTimeout(1000);
await p.click('text=Coba tanpa kamera'); await p.waitForTimeout(300);
await p.evaluate(() => { window.__tg.S.source = 'pose'; window.__injectPose({ wx: 0.5, wy: 0.6 }); });
await p.click('#btn-menu-play'); await p.waitForTimeout(1500);
// pose: the injected wrist drives the arm. Each pose is injected for ~0.5 s of sim so the 50 ms EMA and the 120 ms blend settle.
const pose = (o) => p.evaluate(async (o) => { const tg = window.__tg; const m = tg.match; m.phase = 'serve'; for (let i = 0; i < 40; i++) { window.__injectPose({ sw: 0.2, sx: 0.5, sy: 0.4, ...o }); tg.step(1, 1 / 60); tg.sync(1, 1 / 60); } return tg.chars[0].liveArmAngles('right'); }, o);
const hang = await pose({ wx: 0.62, wy: 0.62, ex: 0.6, ey: 0.52 });
const up = await pose({ wx: 0.6, wy: 0.12, ex: 0.6, ey: 0.26 });
const side = await pose({ wx: 0.82, wy: 0.4, ex: 0.7, ey: 0.4 });
console.log(JSON.stringify({ hang, up, side }));
ok(up.shoulderLift > hang.shoulderLift + 80, `bahu naik saat tangan diangkat: ${hang.shoulderLift.toFixed(0)} -> ${up.shoulderLift.toFixed(0)}`);
ok(Math.abs(side.shoulderLift - 90) < 25, `tangan lurus ke samping ~90 derajat: ${side.shoulderLift.toFixed(0)}`);
const lw = await p.evaluate(() => window.__tg.chars[0].liveWeight); ok(lw > 0.95, 'bobot lengan live penuh: ' + lw.toFixed(2));
const shot = async (name, o) => { await pose(o); await p.evaluate(() => { window.__tg.cam && 0; }); await p.screenshot({ path: dir + name }); };
await p.evaluate(() => { document.querySelector('#hud') && (document.body.dataset.cam = 'close'); window.__tg.closeCam && window.__tg.closeCam(true); });
await shot('live-1-tangan-tinggi.png', { wx: 0.6, wy: 0.12, ex: 0.6, ey: 0.26 });
await shot('live-2-tangan-ke-samping.png', { wx: 0.82, wy: 0.4, ex: 0.7, ey: 0.4 });
await shot('live-3-forehand-akhir.png', { wx: 0.36, wy: 0.5, ex: 0.5, ey: 0.48 });
await shot('live-4-backhand-akhir.png', { wx: 0.78, wy: 0.52, ex: 0.68, ey: 0.46 });
// hand-over to the clips when the landmarks vanish (low visibility): weight returns to 0 within ~150 ms
await p.evaluate(() => { const tg = window.__tg; const s = tg.slots[0]; s.lastSeen = -99; for (let i = 0; i < 20; i++) { tg.step(1, 1 / 60); tg.sync(1, 1 / 60); } });
ok((await p.evaluate(() => window.__tg.chars[0].liveWeight)) < 0.05, 'lengan kembali ke klip saat landmark hilang');
console.log('console errors:', errs.length ? errs : 'none'); ok(errs.length === 0, 'tanpa console error');
await b.close();
