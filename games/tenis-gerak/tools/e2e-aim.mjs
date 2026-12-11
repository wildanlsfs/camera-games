// e2e bidikan: reli dengan penanda bidikan (ring) + pemain mengubah zona dengan panah; periksa bola mendarat dekat ring.
import { createRequire } from 'node:module';
const require = createRequire('/Users/user/Documents/Development/projects/yolo-dev/play-party/node_modules/');
const { chromium } = require('playwright');
const base = process.argv[2] || 'http://localhost:8851/tenis-gerak/index.html';
const dir = new URL('../shots/', import.meta.url).pathname;
const b = await chromium.launch({ headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); }); p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
const ok = (c, msg) => { console.log((c ? 'OK   ' : 'FAIL ') + msg); if (!c) process.exitCode = 1; };
await p.goto(base + '?manual=1&seed=9&autostart=1&level=mudah'); await p.waitForTimeout(2000);
const r = await p.evaluate(() => {
  const tg = window.__tg, m = tg.match; let landings = [], rings = [], pending = null, last = null;
  for (let i = 0; i < 60 * 200 && landings.length < 4; i++) {
    if (m.phase === 'point' && m.pointTimer > 0.3) m.nextPoint();
    if (m.phase === 'serve' && m.score.server === 0 && i % 50 === 0) tg.swing(0, { power: 0.5 });
    if (m.phase === 'rally' && m.lastHitter === 1) { m.setTarget(0, m.ball.x, 11); if (m.canHit(0)) { tg.swing(0, { power: 0.5 }); } }
    for (const e of m.tick(1 / 60)) { if (e.type === 'hit') { last = e.side === 0 && !e.serve ? { x: e.tx, z: e.tz } : null; } else if (e.type === 'bounce' && e.side === 1 && last) { landings.push({ x: e.x, z: e.z }); rings.push(last); last = null; } }
    tg.sync(1, 1 / 60);
  }
  return { landings, rings: rings.slice(0, landings.length) };
});
const d = r.landings.map((l, i) => Math.hypot(l.x - r.rings[i].x, l.z - r.rings[i].z));
console.log('landings', r.landings.length, 'jarak ke ring (m):', d.map((x) => x.toFixed(2)).join(' '));
ok(r.landings.length >= 3 && d.every((x) => x < 1.6), 'bola mendarat dekat ring bidikan');
await p.evaluate(() => { const tg = window.__tg, m = tg.match; for (let i = 0; i < 60 * 60; i++) { if (m.phase === 'point' && m.pointTimer > 0.3) m.nextPoint(); if (m.phase === 'serve' && m.score.server === 0) tg.swing(0, { power: 0.5 }); if (m.phase === 'rally' && m.lastHitter === 1 && m.ball.z > 2 && m.ball.vz > 0) break; m.setTarget(0, m.ball.x, 11); tg.step(1, 1 / 60); } tg.sync(6, 1 / 60); });
await p.waitForTimeout(300); await p.screenshot({ path: dir + "09-reli-penanda-bidikan.png", timeout: 120000 });
console.log('console errors:', errs.length ? errs : 'none'); ok(errs.length === 0, 'tanpa console error');
await b.close();
