// e2e headless via CDP (chrome-headless-shell dari cache Playwright). Jalankan: node test/e2e.mjs
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOT = process.env.SHOTS || path.join(root, 'test', 'screenshots'); fs.mkdirSync(SHOT, { recursive: true });
const CHROME = process.env.CHROME || fs.readdirSync(path.join(os.homedir(), 'Library/Caches/ms-playwright')).filter((d) => d.startsWith('chromium_headless_shell')).map((d) => { const b = path.join(os.homedir(), 'Library/Caches/ms-playwright', d); const sub = fs.readdirSync(b).find((x) => x.startsWith('chrome-headless-shell')); return path.join(b, sub, 'chrome-headless-shell'); })[0];
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const srv = http.createServer((q, r) => { const f = path.join(root, q.url.split('?')[0].replace(/\/$/, '/index.html')); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': mime[path.extname(f)] || 'application/octet-stream' }); r.end(d); } }); });
await new Promise((r) => srv.listen(0, r)); const base = `http://127.0.0.1:${srv.address().port}/`;
const port = 9300 + Math.floor(Math.random() * 500);
const proc = spawn(CHROME, [`--remote-debugging-port=${port}`, '--no-sandbox', '--window-size=1280,720', '--hide-scrollbars', '--use-gl=swiftshader', 'about:blank'], { stdio: 'ignore' });
let ws, id = 0; const pend = new Map(), errors = [];
for (let i = 0; i < 50 && !ws; i++) { try { const t = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); ws = new WebSocket(t.find((x) => x.type === 'page').webSocketDebuggerUrl); } catch { await new Promise((r) => setTimeout(r, 200)); } }
await new Promise((r) => (ws.onopen = r));
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value || a.description).join(' ')); };
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails)); return r.result.result.value; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(SHOT, name + '.png'), Buffer.from(r.result.data, 'base64')); };
const until = async (cond, ms = 20000, what = '') => { const t = Date.now(); while (Date.now() - t < ms) { if (await ev(cond)) return; await sleep(50); } throw new Error('timeout: ' + (what || cond)); };
let fails = 0; const check = (ok, msg) => { console.log((ok ? 'PASS ' : 'FAIL ') + msg); if (!ok) fails++; };
await send('Runtime.enable'); await send('Page.enable'); await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
const open = async (q) => { await send('Page.navigate', { url: base + 'index.html?' + q }); await sleep(600); await until('!!window.__game'); };
const lmJs = (pose, cx, cy = 0.52, sc = 0.9) => `__game.synthLandmarks(${pose ? `__game.poseById('${pose}')` : '{ang:{}}'}, {cx:${cx},cy:${cy},scale:${sc}})`;
const W = 16 / 9;
try {
  // ---- layar judul
  await open('debug=1&seed=7'); await shot('01-title');
  // ---- kalibrasi (kamera suntik): setengah badan dulu, lalu pas
  await ev(`__game.calib(1,true)`); await ev(`__window = 0; window.__injectPose(${lmJs(null, W / 2)}.map((p,i)=>({...p, visibility: i>=25?0.1:1})))`); await sleep(500); await shot('02-kalibrasi-gagal');
  check((await ev(`document.getElementById('calib-hint').textContent`)).toLowerCase().includes('mundur'), 'kalibrasi minta mundur saat kaki tak terlihat');
  await ev(`window.__injectPose(${lmJs(null, W / 2, 0.55, 0.8)})`); await sleep(400); await shot('03-kalibrasi-ok');
  await until(`__game.S.mode==='play'`, 6000, 'kalibrasi lolos -> main');
  check(true, 'kalibrasi otomatis lanjut ke game');
  // ---- 1P skenario LOLOS: badan tegak di posisi aman
  const safeX = `(()=>{const xs=__game.xs[0];const c=[...Array(60)].map((_,i)=>0.4+i*(${W}-0.8)/59);return c.find(cx=>xs.every(x=>Math.abs(x.x-cx)>x.r+0.2))??0.3;})()`;
  await until(`__game.m.phase==='intro'`, 3000); await shot('04-intro-pop');
  await until(`__game.m.phase==='count' && __game.m.left<2.9`, 9000); await shot('05-hitung-mundur');
  const sx = await ev(safeX); await ev(`window.__injectPose(${lmJs(null, sx)})`); await sleep(200);
  await until(`__game.m.phase==='freeze'`, 9000); await sleep(350); await shot('06-scan');
  await until(`__game.m.phase==='result'`, 4000); await sleep(500); await shot('07-lolos');
  const p1 = await ev(`__game.S.players[0].points`); check(p1 === 105, `lolos babak 1: poin 105 (dapat ${p1})`);
  // ---- skenario KENA: letakkan badan tepat di X pertama babak 2
  await until(`__game.m.phase==='count' && __game.m.round===2`, 12000);
  await ev(`(()=>{const x=__game.xs[0][0];window.__injectPose(__game.synthLandmarks({ang:{}},{cx:x.x,cy:x.y+0.1,scale:0.9}));})()`); await sleep(150);
  await until(`__game.m.phase==='result'`, 12000); await sleep(600); await shot('08-kena');
  const t2 = await ev(`__game.S.res[0].touched`), p2 = await ev(`__game.S.players[0].points`);
  check(t2 >= 1 && p2 < 105, `babak 2 kena ${t2} X, poin ${p2}`);
  // ---- babak 3 tampil (progresi: lebih banyak X)
  await until(`__game.m.phase==='intro' && __game.m.round===3`, 8000); await sleep(900);
  const c3 = await ev(`__game.xs[0].length`); check(c3 === 3, `babak 3 punya 3 X (dapat ${c3})`); await shot('09-babak3');
  // ---- GAME OVER: selalu berdiri di X sampai poin habis (SPEED dipercepat)
  await send('Page.reload'); await sleep(500); await until('!!window.__game');
  await open('debug=1&seed=3&speed=4'); await ev(`__game.start(1)`);
  for (let k = 0; k < 400 && (await ev(`__game.S.mode`)) === 'play'; k++) {
    await ev(`(()=>{const x=__game.xs[0];if(x&&x[0]&&__game.m.phase==='count'){const q=x[0];window.__injectPose(__game.synthLandmarks({ang:{}},{cx:q.x,cy:q.y+0.1,scale:0.9}));}})()`); await sleep(100);
  }
  await until(`__game.S.mode==='summary'`, 30000, 'game over'); await shot('10-game-over');
  const pts = await ev(`__game.S.players[0].points`), why = await ev(`__game.m.overReason`);
  check(pts === 0 && why === 'habis', `game over: poin ${pts}, alasan ${why}`);
  // ---- 2 pemain
  await open('debug=1&seed=11&speed=2'); await ev(`__game.start(2)`);
  await until(`__game.m.phase==='count'`, 6000);
  await ev(`(()=>{const a=__game.xs[0],b=__game.xs[1];const L=cx=>__game.synthLandmarks({ang:{}},{cx,cy:0.55,scale:0.8});
    const safe=(xs,z0,z1)=>{for(let cx=z0+0.3;cx<z1-0.3;cx+=0.02) if(xs.every(x=>Math.abs(x.x-cx)>x.r+0.2)) return cx; return (z0+z1)/2;};
    window.__injectPose([L(safe(a,0,${W / 2})), L(${W * 0.75})]); window.__b=b; })()`);
  await ev(`(()=>{const q=__game.xs[1][0];window.__injectPose([__game.synthLandmarks({ang:{}},{cx:${(W / 2) * 0.5 + 0},cy:0.55,scale:0.8}), __game.synthLandmarks({ang:{}},{cx:q.x,cy:q.y+0.1,scale:0.8})]);})()`);
  await sleep(1500); await shot('11-dua-pemain-hitung');
  await until(`__game.m.phase==='result'`, 12000); await sleep(600); await shot('12-dua-pemain-hasil');
  const pp = await ev(`__game.S.players.map(p=>p.points)`); check(pp.length === 2 && pp[1] < 100, `2 pemain: poin ${pp}`);
  await ev(`__game.showMenu()`);
  await ev(`__game.S.n=2;__game.start(2)`);
  check((await ev(`document.getElementById('calib-title').textContent`)).length > 0, 'elemen kalibrasi ada');
  check(errors.length === 0, 'tidak ada console error' + (errors.length ? ': ' + errors.join(' | ') : ''));
} catch (e) { console.log('FAIL exception', e.message); fails++; await shot('zz-error').catch(() => {}); }
ws.close(); proc.kill(); srv.close();
console.log(fails ? `E2E GAGAL (${fails})` : 'E2E LULUS'); process.exit(fails ? 1 : 0);
