// e2e headless: title -> calibration (injected pose) -> menu -> full set vs Mudah -> result. Screenshots in shots/.
import { createRequire } from 'node:module';
const require = createRequire('/Users/user/Documents/Development/projects/yolo-dev/play-party/node_modules/');
const { chromium } = require('playwright');
const base = process.argv[2] || 'http://localhost:8851/tenis-gerak/index.html';
const dir = new URL('../shots/', import.meta.url).pathname;
const b = await chromium.launch({ headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); }); p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
const shot = (n) => p.screenshot({ path: dir + n });
const ok = (c, msg) => { console.log((c ? 'OK   ' : 'FAIL ') + msg); if (!c) process.exitCode = 1; };
await p.goto(base + '?manual=1&seed=7'); await p.waitForTimeout(1200); await shot('01-judul.png');
// calibration via injected pose (simulate camera mode: show calibration screen directly)
await p.evaluate(() => { document.querySelector('#scr-title button, .btn-camera')?.id; });
await p.click('text=Coba tanpa kamera'); await p.waitForTimeout(500);
ok(await p.evaluate(() => document.querySelector('#scr-menu').classList.contains('is-active') || !document.querySelector('#scr-menu').hidden), 'menu tampil setelah judul');
await shot('02-menu.png');
// calibration test with injected pose through the camera path's logic
const calib = await p.evaluate(async () => {
  const tg = window.__tg; const out = {};
  tg.S.source = 'pose';
  for (let i = 0; i < 40; i++) window.__injectPose({ cx: 0.5, sx: 0.5, sy: 0.4, sw: 0.2, wx: 0.62, wy: 0.2 });
  out.body = tg.pose.body && tg.pose.body.sw; return out;
});
ok(calib.body === 0.2, 'pose injeksi diterima: ' + JSON.stringify(calib));
await p.evaluate(() => { window.__tg.S.source = 'keyboard'; });
await p.click('#btn-menu-play'); await p.waitForTimeout(400);
const started = await p.evaluate(() => !!window.__tg.match && window.__tg.game.running);
ok(started, 'pertandingan dimulai'); await shot('03-servis.png');
// play: drive via injected swings (pose path) with a bot
const res = await p.evaluate(async () => {
  const tg = window.__tg, m = tg.match; const log = { hits: 0, whiffs: 0, points: [], frames: 0, firstHit: false };
  let serveWait = 0, shots = 0, skip = false, lastH = -2;
  for (let i = 0; i < 60 * 600 && m.phase !== 'over'; i++) {
    const b = m.ball;
    if (m.lastHitter !== lastH) { lastH = m.lastHitter; skip = Math.random() < 0.22; }
    if (m.phase === 'serve' && m.score.server === 0) { serveWait++; if (serveWait === 30) { window.__injectPose({ cx: 0.5, sx: 0.5, sy: 0.4, sw: 0.2, wx: 0.5, wy: 0.2 }); tg.swing(0, { power: 0.5, aim: 0, stroke: 'forehand' }); serveWait = 0; } }
    else if (m.phase === 'rally' && m.lastHitter === 1 && b.z > 0) {
      // follow the ball laterally via pose (body x) the way a player would
      const bx = b.x; const px = Math.max(-1, Math.min(1, bx / 4.6));
      window.__injectPose({ cx: 0.5 + px * 0.26, sx: 0.5, sy: 0.4, sw: 0.2, wx: 0.5, wy: 0.6 });
      if (!skip && m.canHit(0)) { tg.swing(0, { power: 0.4, aim: (Math.random() - 0.5) * 0.6 }); }
    }
    tg.step(1, 1 / 60); log.frames++;
    if (shots === 0 && m.stats.hits[0] >= 2 && m.phase === 'rally') { shots = 1; log.shotAt = i; }
  }
  return { over: m.phase === 'over', games: m.score.games, hits: m.stats.hits, rallies: m.stats.rallies, frames: log.frames, shotAt: log.shotAt };
});
console.log(JSON.stringify(res));
ok(res.over, 'set selesai'); ok(res.hits[0] > 0, 'bola berhasil dipukul pemain: ' + res.hits[0]); ok(res.rallies.length >= 3, 'poin tercatat: ' + res.rallies.length);
await p.waitForTimeout(2200); await shot('06-hasil-kalah.png');
ok(await p.evaluate(() => !document.querySelector('#scr-result').hidden), 'layar hasil tampil');
// mid-rally screenshot on a fresh match
await p.evaluate(() => window.__tg.startMatch());
await p.evaluate(() => { const tg = window.__tg, m = tg.match; for (let i = 0; i < 600; i++) { if (m.phase === 'serve' && m.score.server === 0) tg.swing(0, { power: 0.5 }); if (m.phase === 'rally' && m.lastHitter === 1) { m.setTarget(0, m.ball.x, 11); if (m.canHit(0)) tg.swing(0, { power: 0.4 }); } tg.step(1, 1 / 60); if (m.stats.pointHits >= 4 && m.ball.y > 1 && m.phase === 'rally' && Math.abs(m.ball.z) < 6) break; } });
await p.waitForTimeout(600); await shot('04-reli-sungguhan.png');
// smash: pukulan sangat kuat -> bintang
await p.evaluate(() => { const tg = window.__tg, m = tg.match; for (let i = 0; i < 1500; i++) { if (m.phase === 'point') m.nextPoint(); if (m.phase === 'serve') tg.swing(m.score.server, { power: 1 }); else if (m.phase === 'rally' && m.lastHitter === 1) { m.setTarget(0, m.ball.x, 11); if (m.canHit(0)) { tg.swing(0, { power: 1 }); break; } } tg.step(1, 1 / 60); } for (let i = 0; i < 8; i++) tg.step(1, 1 / 60); });
await shot('05-smash-bintang.png');
// pertandingan menang: bot sempurna melawan Mudah
await p.evaluate(() => { window.__tg.setLevel('mudah'); window.__tg.startMatch(); });
const win = await p.evaluate(() => { const tg = window.__tg, m = tg.match; let pl = 0; for (let i = 0; i < 60 * 900 && m.phase !== 'over'; i++) { if (m.phase === 'point' && m.pointTimer > 0.3) m.nextPoint(); if (m.phase === 'serve' && m.score.server === 0 && i % 50 === 0) tg.swing(0, { power: 0.6, aim: 0.3 }); else if (m.phase === 'rally' && m.lastHitter === 1) { m.setTarget(0, m.ball.x, 11.2); if (m.canHit(0)) tg.swing(0, { power: 0.55, aim: m.p[1].x > 0 ? -0.6 : 0.6 }); } tg.step(1, 1 / 60); } return { over: m.phase === 'over', games: m.score.games }; });
console.log(JSON.stringify(win)); await p.waitForTimeout(2500); await shot(win.games[0] > win.games[1] ? '07-hasil-menang.png' : '07-hasil-kalah-lagi.png');
ok(win.over, 'set kedua selesai ' + win.games);
await p.setViewportSize({ width: 360, height: 640 }); await p.evaluate(() => { window.__tg.startMatch(); }); await p.waitForTimeout(1500); await p.evaluate(() => { const tg = window.__tg, m = tg.match; for (let i = 0; i < 400; i++) { if (m.phase === 'serve') tg.swing(m.score.server, { power: .5 }); tg.step(1, 1 / 60); } }); await shot('08-portrait-360x640.png');
console.log('console errors:', errs.length ? errs : 'none'); ok(errs.length === 0, 'tanpa console error');
await b.close();
