// Pemakaian: node tools/shot.mjs <url> <out.png> [lebar=1280] [tinggi=720] [tunggu_ms=1500] [js-eval-opsional]
// Headless Chromium (tanpa jendela). Mencetak console error + fps rata-rata requestAnimationFrame.
import { createRequire } from 'node:module';
const require = createRequire('/Users/user/Documents/Development/projects/yolo-dev/play-party/node_modules/');
const { chromium } = require('playwright');
const [url, out, w = 1280, h = 720, wait = 1500, evalJs] = process.argv.slice(2);
const b = await chromium.launch({ headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: +w, height: +h } });
const errs = [];
p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
await p.goto(url);
await p.waitForTimeout(+wait);
if (evalJs) { try { console.log('eval:', JSON.stringify(await p.evaluate(evalJs))); } catch (e) { errs.push('eval: ' + e.message); } await p.waitForTimeout(400); }
const fps = await p.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 > 1500) r(n / ((performance.now() - t0) / 1000)); else requestAnimationFrame(f); }; requestAnimationFrame(f); }));
await p.screenshot({ path: out });
console.log('fps~', fps.toFixed(1), 'errors:', errs.length ? errs : 'none');
await b.close();
