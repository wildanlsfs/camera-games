// Pemakaian: node test/mobile-check.mjs <baseUrl> [filter]   (mis. http://127.0.0.1:4173/ ; build dulu dengan VITE_BASE=/)
// Headless Chromium dengan emulasi HP. Screenshot ke test/mobile-shots/, ukuran elemen via getBoundingClientRect.
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire('/Users/user/Documents/Development/projects/yolo-dev/play-party/node_modules/');
const { chromium } = require('playwright');
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'mobile-shots');
const base = process.argv[2] || 'http://127.0.0.1:4173/';
const VPS = [[390, 844], [844, 390], [360, 640], [640, 360], [412, 915], [915, 412]];
const UA_IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'];
const problems = [];
const log = (...a) => console.log(...a);

const MEASURE = (sel) => {
  const W = innerWidth, H = innerHeight, out = [];
  for (const el of document.querySelectorAll(sel)) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    out.push({ id: el.id || el.className.toString().slice(0, 30), l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), W, H });
  }
  return out;
};

async function skipIntro(page) { try { await page.click('#btn-intro-skip', { timeout: 2500 }); await page.waitForTimeout(400); } catch {} }
async function mk(browser, w, h, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, userAgent: opts.ua, permissions: opts.denyAll ? [] : ['camera'] });
  if (opts.init) await ctx.addInitScript(opts.init);
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) errs.push(m.text()); });
  page.on('dialog', (d) => { problems.push('DIALOG ' + d.message()); d.dismiss(); });
  return { ctx, page, errs };
}
const denyInit = (name) => `navigator.mediaDevices.getUserMedia = () => Promise.reject(Object.assign(new Error('x'), {name:'${name}'}));`;

function check(tag, items, { center = false, allowOverflowIds = [] } = {}) {
  for (const i of items) {
    if (allowOverflowIds.some((a) => i.id.includes(a))) continue;
    if (i.l < -1 || i.t < -1 || i.r > i.W + 1 || i.b > i.H + 1) problems.push(`${tag}: ${i.id} keluar layar [${i.l},${i.t},${i.r},${i.b}] di ${i.W}x${i.H}`);
  }
  if (center) {
    const W = items[0]?.W, H = items[0]?.H;
    if (W) {
      const c = { l: W * 0.36, r: W * 0.64, t: H * 0.3, b: H * 0.62 };
      for (const i of items) if (i.l < c.r && i.r > c.l && i.t < c.b && i.b > c.t) problems.push(`${tag}: ${i.id} menimpa area tengah [${i.l},${i.t},${i.r},${i.b}]`);
    }
  }
}

const browser = await chromium.launch({ headless: true, args: ARGS });
const only = process.argv[3];
const HUDSEL = '#hud-topbar .hud-widget, #hud-flight-gauges > *, #hud-bottombar .btn-hud, #tracking-status-badge, #pip-webcam-container, #btn-touch-brake, #btn-touch-flap, #touch-stick-base, #hud-notification.visible';
const MODALSEL = '.game-modal-backdrop.visible .game-modal-card';

for (const [w, h] of VPS) {
  const tag = `${w}x${h}`;
  if (only && !tag.includes(only)) continue;
  // ---- Alur normal: welcome -> pra-izin -> kalibrasi -> (lewati) main ----
  {
    const { ctx, page, errs } = await mk(browser, w, h, { ua: UA_IOS });
    await page.goto(base); await page.waitForTimeout(1500);
    await page.screenshot({ path: `${OUT}/${tag}-0-intro.png` });
    check(`${tag} intro card`, await page.evaluate(MEASURE, MODALSEL));
    await page.click('#btn-intro-skip'); await page.waitForTimeout(500);
    await page.screenshot({ path: `${OUT}/${tag}-1-welcome.png` });
    check(`${tag} welcome card`, await page.evaluate(MEASURE, MODALSEL));
    const sc = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth }));
    if (sc.sw > sc.iw + 1) problems.push(`${tag} welcome: scroll horizontal ${sc.sw}>${sc.iw}`);
    await page.click('#btn-start-game'); await page.waitForTimeout(500);
    const camShown = await page.evaluate(() => document.getElementById('cam-modal').classList.contains('visible'));
    if (!camShown) problems.push(`${tag}: layar pra-izin tidak tampil`);
    const asked = await page.evaluate(() => !!document.getElementById('webcam-video').srcObject);
    if (asked) problems.push(`${tag}: kamera diminta sebelum tap Izinkan`);
    await page.screenshot({ path: `${OUT}/${tag}-2-preizin.png` });
    check(`${tag} preizin`, await page.evaluate(MEASURE, MODALSEL));
    const btn = await page.evaluate(() => { const r = document.getElementById('btn-cam-allow').getBoundingClientRect(); return [r.width, r.height]; });
    if (btn[1] < 44) problems.push(`${tag}: tombol Izinkan tinggi ${btn[1]}`);
    await page.click('#btn-cam-allow'); await page.waitForTimeout(2500);
    await page.screenshot({ path: `${OUT}/${tag}-3-kalibrasi.png` });
    check(`${tag} kalibrasi card`, await page.evaluate(MEASURE, MODALSEL));
    check(`${tag} kalibrasi hud`, await page.evaluate(MEASURE, '#pip-webcam-container'));
    const run = await page.evaluate(() => ({ s: !!document.getElementById('webcam-video').srcObject, cam: document.getElementById('cam-modal').classList.contains('visible') }));
    if (!run.s) problems.push(`${tag}: izin diberikan tapi stream kosong`);
    // rotasi: ubah viewport, stream harus tetap hidup
    await page.setViewportSize({ width: h, height: w }); await page.waitForTimeout(500);
    const live = await page.evaluate(() => document.getElementById('webcam-video').srcObject?.getVideoTracks()[0]?.readyState);
    if (live !== 'live') problems.push(`${tag}: kamera putus setelah rotasi (${live})`);
    await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(300);
    await page.click('#btn-skip-calibration'); await page.waitForTimeout(4500);
    await page.screenshot({ path: `${OUT}/${tag}-4-main-kamera.png` });
    const mm = await page.evaluate(MEASURE, HUDSEL);
    check(`${tag} main-kamera`, mm);
    // toggle visibilitas
    await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
    await page.waitForTimeout(300);
    const hidden = await page.evaluate(() => document.getElementById('webcam-video').srcObject === null);
    if (!hidden) problems.push(`${tag}: kamera tidak dihentikan saat tab tersembunyi`);
    await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
    await page.waitForTimeout(1500);
    const back = await page.evaluate(() => document.getElementById('webcam-video').srcObject?.getVideoTracks()[0]?.readyState);
    if (back !== 'live') problems.push(`${tag}: kamera tidak pulih saat kembali (${back})`);
    if (errs.length) problems.push(`${tag} errors: ${errs.join(' | ')}`);
    await ctx.close();
  }
  // ---- Mode tanpa kamera + modal lain ----
  {
    const { ctx, page, errs } = await mk(browser, w, h, { ua: UA_IOS });
    await page.goto(base); await page.waitForTimeout(1200); await skipIntro(page);
    await page.click('#btn-start-keyboard'); await page.waitForTimeout(3500);
    await page.screenshot({ path: `${OUT}/${tag}-5-main-sentuh.png` });
    const mm = await page.evaluate(MEASURE, HUDSEL);
    check(`${tag} main-sentuh`, mm);
    await page.evaluate(() => document.getElementById('hud-notification').className = 'hud-notification visible boost');
    await page.evaluate(() => { document.getElementById('hud-notification').textContent = '🦅 TERBANG! KEJAR CINCIN EMAS!'; });
    await page.screenshot({ path: `${OUT}/${tag}-5b-notif.png` });
    check(`${tag} notif`, await page.evaluate(MEASURE, '#hud-notification.visible'), { center: false });
    for (const [id, name] of [['help-modal', '6-bantuan'], ['hangar-modal', '7-hangar'], ['victory-modal', '8-menang'], ['game-over-modal', '9-kalah'], ['intro-modal', '10-intro']]) {
      await page.evaluate((i) => { document.querySelectorAll('.game-modal-backdrop.visible').forEach((e) => e.classList.remove('visible')); document.getElementById(i).classList.add('visible'); }, id);
      await page.waitForTimeout(450);
      await page.screenshot({ path: `${OUT}/${tag}-${name}.png` });
      const cards = await page.evaluate((i) => { const c = document.querySelector('#' + i + ' .game-modal-card'); const r = c.getBoundingClientRect(); return { r: r.right, l: r.left, sw: c.scrollWidth, cw: c.clientWidth, W: innerWidth }; }, id);
      if (cards.l < -1 || cards.r > cards.W + 1) problems.push(`${tag} ${id}: kartu keluar layar`);
      if (cards.sw > cards.cw + 1) problems.push(`${tag} ${id}: overflow horizontal di kartu`);
      // tombol utama dapat dicapai (kartu bisa discroll)
      const reach = await page.evaluate((i) => { const c = document.querySelector('#' + i + ' .game-modal-card'); const cs = getComputedStyle(c); const bd = document.getElementById(i); return { cardScroll: cs.overflowY, bdScroll: getComputedStyle(bd).overflowY, ch: c.clientHeight, sh: c.scrollHeight }; }, id);
      if (reach.sh > reach.ch + 1 && !/auto|scroll/.test(reach.cardScroll)) problems.push(`${tag} ${id}: isi terpotong tanpa scroll`);
    }
    if (errs.length) problems.push(`${tag} errors2: ${errs.join(' | ')}`);
    await ctx.close();
  }
}

// ---- Skenario izin pada satu viewport ----
const [pw, ph] = [390, 844];
for (const name of ['NotAllowedError', 'NotFoundError', 'NotReadableError', 'OverconstrainedError', 'SecurityError']) {
  const { ctx, page } = await mk(browser, pw, ph, { ua: UA_IOS, init: denyInit(name) });
  await page.goto(base); await page.waitForTimeout(1000); await skipIntro(page);
  await page.click('#btn-start-game'); await page.waitForTimeout(300);
  await page.click('#btn-cam-allow'); await page.waitForTimeout(800);
  const t = await page.evaluate(() => ({ title: document.getElementById('cam-title').textContent, retry: !document.getElementById('btn-cam-allow').hidden, dis: document.getElementById('btn-cam-allow').disabled }));
  log(name, '->', JSON.stringify(t));
  await page.screenshot({ path: `${OUT}/izin-${name}.png` });
  check(`izin ${name}`, await page.evaluate(MEASURE, MODALSEL));
  if (t.dis) problems.push(`${name}: tombol macet`);
  if (name !== 'SecurityError' && !t.retry) problems.push(`${name}: tak ada tombol coba lagi`);
  await ctx.close();
}
// ditolak lalu coba lagi berhasil
{
  const init = `(() => { const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); let n = 0; navigator.mediaDevices.getUserMedia = (c) => (n++ === 0) ? Promise.reject(Object.assign(new Error('x'), {name:'NotAllowedError'})) : real(c); })();`;
  const { ctx, page } = await mk(browser, pw, ph, { ua: UA_IOS, init });
  await page.goto(base); await page.waitForTimeout(1000); await skipIntro(page);
  await page.click('#btn-start-game'); await page.click('#btn-cam-allow'); await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}/izin-ditolak-lalu-coba-lagi-1.png` });
  await page.click('#btn-cam-allow'); await page.waitForTimeout(2500);
  const ok = await page.evaluate(() => ({ s: !!document.getElementById('webcam-video').srcObject, calib: document.getElementById('calibration-modal').classList.contains('visible') }));
  log('coba lagi ->', JSON.stringify(ok));
  if (!ok.s || !ok.calib) problems.push('ditolak lalu coba lagi tidak berhasil');
  await page.screenshot({ path: `${OUT}/izin-ditolak-lalu-coba-lagi-2.png` });
  await ctx.close();
}
// tidak ada kamera -> mode alternatif
{
  const { ctx, page } = await mk(browser, pw, ph, { ua: UA_IOS, init: denyInit('NotFoundError') });
  await page.goto(base); await page.waitForTimeout(1000); await skipIntro(page);
  await page.click('#btn-start-game'); await page.click('#btn-cam-allow'); await page.waitForTimeout(500);
  await page.click('#btn-cam-skip'); await page.waitForTimeout(2500);
  const ok = await page.evaluate(() => ({ touch: document.getElementById('touch-controls-layer').classList.contains('active'), cam: document.getElementById('cam-modal').classList.contains('visible') }));
  log('tanpa kamera ->', JSON.stringify(ok));
  if (!ok.touch || ok.cam) problems.push('mode alternatif tidak aktif');
  await ctx.close();
}
// browser dalam aplikasi
{
  const { ctx, page } = await mk(browser, pw, ph, { ua: UA_IOS + ' Instagram 300.0', init: denyInit('NotAllowedError') });
  await page.goto(base); await page.waitForTimeout(1000); await skipIntro(page);
  await page.click('#btn-start-game'); await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/izin-inapp-pra.png` });
  await page.click('#btn-cam-allow'); await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}/izin-inapp-ditolak.png` });
  await ctx.close();
}
await browser.close();
log(problems.length ? 'MASALAH:\n' + problems.join('\n') : 'TIDAK ADA MASALAH TERUKUR');
