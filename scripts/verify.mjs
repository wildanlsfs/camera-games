#!/usr/bin/env node

import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const SCREENSHOT_PATH = path.join(DIST_DIR, 'portal-screenshot.png');

const PLAYWRIGHT_PATH = '/Users/user/Documents/Development/projects/yolo-dev/ujian-tempur/node_modules/playwright/index.mjs';

async function main() {
  console.log('🚀 Memulai verifikasi dist dan headless browser...');

  // 1. Jalankan python HTTP server pada port 8840
  console.log('🌐 Menjalankan server python3 -m http.server 8840 --directory dist ...');
  const server = spawn('python3', ['-m', 'http.server', '8840', '--directory', 'dist'], {
    cwd: ROOT_DIR,
    stdio: 'pipe'
  });

  server.stderr.on('data', (d) => {
    // console.log(`[server stderr]: ${d}`);
  });

  const cleanup = () => {
    try {
      console.log('🛑 Menghentikan server python http.server 8840...');
      server.kill('SIGTERM');
    } catch (e) {}
  };
  process.on('exit', cleanup);
  process.on('SIGINT', () => { cleanup(); process.exit(1); });

  // Tunggu server siap
  await new Promise((resolve) => setTimeout(resolve, 1500));

  // 2. Verifikasi HTTP 200 dengan curl / fetch untuk portal dan setiap game
  console.log('\n🔎 Menguji HTTP status code setiap game dan file JS utama:');

  // Baca file js utama birds dari dist/birds/index.html
  let birdsScript = '/birds/assets/index.js';
  try {
    const birdsHtml = fs.readFileSync(path.join(DIST_DIR, 'birds', 'index.html'), 'utf-8');
    const m = birdsHtml.match(/src="(\/birds\/assets\/index-[^"]+\.js)"/);
    if (m) birdsScript = m[1];
  } catch {}

  const endpoints = [
    { url: 'http://localhost:8840/', label: 'Portal Utama' },
    { url: 'http://localhost:8840/games.json', label: 'Portal games.json' },
    { url: 'http://localhost:8840/style.css', label: 'Portal style.css' },
    { url: 'http://localhost:8840/birds/', label: 'Game: birds' },
    { url: `http://localhost:8840${birdsScript}`, label: 'Game: birds JS bundle' },
    { url: 'http://localhost:8840/bolu-lari/', label: 'Game: bolu-lari' },
    { url: 'http://localhost:8840/bolu-lari/main.js', label: 'Game: bolu-lari JS main' },
    { url: 'http://localhost:8840/tebas-buah/', label: 'Game: tebas-buah' },
    { url: 'http://localhost:8840/tebas-buah/js/main.js', label: 'Game: tebas-buah JS main' },
    { url: 'http://localhost:8840/jagoan-kotak/', label: 'Game: jagoan-kotak' },
    { url: 'http://localhost:8840/jagoan-kotak/js/main.js', label: 'Game: jagoan-kotak JS main' },
    { url: 'http://localhost:8840/kart-race-turbo/', label: 'Game: kart-race-turbo' },
    { url: 'http://localhost:8840/kart-race-turbo/js/main.js', label: 'Game: kart-race-turbo JS main' },
    { url: 'http://localhost:8840/ikut-pose/', label: 'Game: ikut-pose' },
    { url: 'http://localhost:8840/ikut-pose/main.js', label: 'Game: ikut-pose JS main' }
  ];

  let allHttpOk = true;
  for (const ep of endpoints) {
    try {
      const res = await fetch(ep.url);
      const ok = res.status === 200;
      if (!ok) allHttpOk = false;
      const statusIco = ok ? '✅' : '❌';
      console.log(`  ${statusIco} ${res.status} : ${ep.label.padEnd(28)} -> ${ep.url}`);
    } catch (err) {
      allHttpOk = false;
      console.log(`  ❌ ERR : ${ep.label.padEnd(28)} -> ${err.message}`);
    }
  }

  // 3. Muat Playwright dan buka setiap halaman
  console.log('\n🎭 Menjalankan Headless Chrome via Playwright:');
  let playwrightModule;
  try {
    playwrightModule = await import(PLAYWRIGHT_PATH);
  } catch (err) {
    console.error('❌ Gagal mengimpor Playwright dari:', PLAYWRIGHT_PATH, err.message);
    cleanup();
    process.exit(1);
  }

  const { chromium } = playwrightModule;
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream'
    ]
  });

  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 }
  });

  const pagesToTest = [
    { url: 'http://localhost:8840/', name: 'portal' },
    { url: 'http://localhost:8840/birds/', name: 'birds' },
    { url: 'http://localhost:8840/bolu-lari/', name: 'bolu-lari' },
    { url: 'http://localhost:8840/tebas-buah/', name: 'tebas-buah' },
    { url: 'http://localhost:8840/jagoan-kotak/', name: 'jagoan-kotak' },
    { url: 'http://localhost:8840/kart-race-turbo/', name: 'kart-race-turbo' },
    { url: 'http://localhost:8840/ikut-pose/', name: 'ikut-pose' }
  ];

  const browserResults = {};

  for (const p of pagesToTest) {
    const consoleLogs = [];
    const consoleErrors = [];

    const onConsole = (msg) => {
      const text = msg.text();
      if (msg.type() === 'error') {
        consoleErrors.push(text);
      } else {
        consoleLogs.push(`[${msg.type()}] ${text}`);
      }
    };
    const onPageError = (err) => {
      consoleErrors.push(err.message || String(err));
    };

    page.on('console', onConsole);
    page.on('pageerror', onPageError);

    console.log(`  Memuat ${p.name} (${p.url}) ...`);
    try {
      await page.goto(p.url, { waitUntil: 'load', timeout: 15000 });
      await page.waitForTimeout(2000);

      if (p.name === 'portal') {
        await page.screenshot({ path: SCREENSHOT_PATH, fullPage: true });
        console.log(`  📸 Tangkapan layar portal disimpan ke: ${SCREENSHOT_PATH}`);
      }
    } catch (err) {
      consoleErrors.push(`Navigasi error: ${err.message}`);
    } finally {
      page.off('console', onConsole);
      page.off('pageerror', onPageError);
    }

    browserResults[p.name] = {
      errors: consoleErrors,
      logCount: consoleLogs.length
    };
  }

  await browser.close();
  cleanup();

  // 4. Laporan Browser Console Errors
  console.log('\n========================================');
  console.log('📋 LAPORAN KONSOL PER HALAMAN (HEADLESS CHROME)');
  console.log('========================================');

  for (const [name, res] of Object.entries(browserResults)) {
    console.log(`\n• Halaman: ${name.toUpperCase()}`);
    if (res.errors.length === 0) {
      console.log('  ✅ 0 error konsol.');
    } else {
      console.log(`  ⚠️ Ditemukan ${res.errors.length} pesan/error konsol:`);
      for (const e of res.errors) {
        // Deteksi apakah ini terkait CDN MediaPipe offline
        const isCdn = e.includes('mediapipe') || e.includes('cdn') || e.includes('fetch') || e.includes('wasm');
        const tag = isCdn ? '[Catatan: Model/WASM CDN loading]' : '[Aplikasi Error]';
        console.log(`     - ${tag}: ${e.slice(0, 150)}${e.length > 150 ? '...' : ''}`);
      }
    }
  }

  console.log('\n✨ Verifikasi selesai!');
  process.exit(allHttpOk ? 0 : 1);
}

main().catch((err) => {
  console.error('Fatal error during verification:', err);
  process.exit(1);
});
