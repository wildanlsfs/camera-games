// e2e 2 pemain: dua slot pose injeksi (kiri = biru, kanan = oranye) sampai ada poin tercatat.
import { createRequire } from 'node:module';
const require = createRequire('/Users/user/Documents/Development/projects/yolo-dev/play-party/node_modules/');
const { chromium } = require('playwright');
const base = process.argv[2] || 'http://localhost:8851/tenis-gerak/index.html';
const dir = new URL('../shots/', import.meta.url).pathname;
const b = await chromium.launch({ headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); }); p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
const ok = (c, msg) => { console.log((c ? 'OK   ' : 'FAIL ') + msg); if (!c) process.exitCode = 1; };
await p.goto(base + '?manual=1&seed=11'); await p.waitForTimeout(1000);
await p.click('text=Coba tanpa kamera'); await p.waitForTimeout(300);
await p.click('[data-mode="2p"]');
await p.evaluate(() => { window.__tg.S.source = 'pose'; });   // jalur kamera dengan pose injeksi
await p.evaluate(() => { for (const slot of [0, 1]) window.__injectPose({ cx: 0.5, sx: 0.5, sy: 0.4, sw: 0.2, wx: 0.5, wy: 0.6, slot }); });
await p.click('#btn-menu-play'); await p.waitForTimeout(1500);
ok(await p.evaluate(() => window.__tg.S.twoPlayer && window.__tg.game.running), 'mode 2 pemain berjalan');
const res = await p.evaluate(() => {
  const tg = window.__tg, m = tg.match; let skip = false, lastH = -2, sw = 0, moved = [0, 0], shotRally = null;
  const body = (x) => ({ cx: 0.5 + x, sx: 0.5 + x, sy: 0.4, sw: 0.2, wx: 0.5 + x, wy: 0.6 });
  for (let i = 0; i < 60 * 400 && m.phase !== 'over' && m.score.totalPoints < 4; i++) {
    const b = m.ball;
    if (m.lastHitter !== lastH) { lastH = m.lastHitter; skip = Math.random() < 0.3; }
    window.__injectPose({ ...body(Math.max(-0.26, Math.min(0.26, b.x / 4.6 * 0.26))), slot: 0 });
    window.__injectPose({ ...body(Math.max(-0.26, Math.min(0.26, b.x / 4.6 * 0.26))), slot: 1 });
    const srv = m.score.server;
    if (m.phase === 'serve' && i % 40 === 0) tg.swing(srv, { power: 0.5 });
    else if (m.phase === 'rally') { const side = m.lastHitter === 0 ? 1 : 0; if (m.canHit(side) && !skip) tg.swing(side, { power: 0.45, aim: (Math.random() - .5) * .6 }); }
    tg.step(1, 1 / 60);
  }
  return { points: m.score.totalPoints, hits: m.stats.hits, games: m.score.games, p1x: m.p[0].x, p2x: m.p[1].x };
});
console.log(JSON.stringify(res));
ok(res.points >= 2, 'poin tercatat: ' + res.points); ok(res.hits[0] > 0 && res.hits[1] > 0, 'kedua pemain memukul: ' + res.hits);
await p.evaluate(() => { const tg = window.__tg, m = tg.match; for (let i = 0; i < 1500; i++) { const body = (x) => ({ cx: 0.5 + x, sx: 0.5 + x, sy: 0.4, sw: 0.2, wx: 0.5 + x, wy: 0.6 }); window.__injectPose({ ...body(m.ball.x / 4.6 * .26), slot: 0 }); window.__injectPose({ ...body(m.ball.x / 4.6 * .26), slot: 1 }); if (m.phase === 'point') m.nextPoint(); if (m.phase === 'serve') tg.swing(m.score.server, { power: .5 }); else if (m.phase === 'rally') { const s = m.lastHitter === 0 ? 1 : 0; if (m.canHit(s)) tg.swing(s, { power: .4 }); } tg.step(1, 1 / 60); if (m.stats.pointHits >= 4 && m.ball.y > 0.8 && m.phase === 'rally') break; } });
await p.evaluate(() => { setInterval(() => { for (const slot of [0, 1]) window.__injectPose({ cx: 0.5 + (slot ? -0.1 : 0.12), sx: 0.5, sy: 0.4, sw: 0.2, wx: 0.62, wy: 0.5, slot }); }, 100); });
await p.waitForTimeout(1800); await p.screenshot({ path: dir + 'e2e-2p-reli-dua-pemain.png' });
console.log('console errors:', errs.length ? errs : 'none'); ok(errs.length === 0, 'tanpa console error');
await b.close();
