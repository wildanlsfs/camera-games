#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const GAMES_JSON_PATH = path.join(ROOT_DIR, 'games.json');
const PORTAL_DIR = path.join(ROOT_DIR, 'portal');

console.log('🚀 Memulai proses build monorepo camera-games...\n');

// 1. Validasi games.json
if (!fs.existsSync(GAMES_JSON_PATH)) {
  console.error('❌ FATAL: File games.json tidak ditemukan di root repositori!');
  process.exit(1);
}

let gamesList;
try {
  gamesList = JSON.parse(fs.readFileSync(GAMES_JSON_PATH, 'utf-8'));
} catch (err) {
  console.error('❌ FATAL: Gagal membaca/parsing games.json:', err.message);
  process.exit(1);
}

if (!Array.isArray(gamesList) || gamesList.length === 0) {
  console.error('❌ FATAL: games.json harus berupa array non-kosong!');
  process.exit(1);
}

// 2. Validasi setiap folder game di games.json (fail loudly jika ada yang hilang)
for (const game of gamesList) {
  if (!game.name) {
    console.error('❌ FATAL: Entri game di games.json tidak memiliki properti "name"!', game);
    process.exit(1);
  }
  if (!fs.existsSync(path.join(PORTAL_DIR, 'covers', `${game.name}.webp`))) {
    console.error(`❌ FATAL: Sampul "portal/covers/${game.name}.webp" tidak ditemukan!`);
    process.exit(1);
  }
  const gameFolder = path.join(ROOT_DIR, 'games', game.name);
  if (!fs.existsSync(gameFolder)) {
    console.error(`❌ FATAL: Folder game "games/${game.name}" tidak ditemukan di disk!`);
    console.error(`Pastikan folder games/${game.name} tersedia sebelum melakukan build.`);
    process.exit(1);
  }
}

// 3. Bersihkan dan siapkan direktori dist/
console.log('🧹 Membersihkan direktori dist/ ...');
if (fs.existsSync(DIST_DIR)) {
  fs.rmSync(DIST_DIR, { recursive: true, force: true });
}
fs.mkdirSync(DIST_DIR, { recursive: true });

// 4. Salin portal ke dist/
console.log('📦 Menyalin portal menu ke dist/ ...');
if (fs.existsSync(path.join(PORTAL_DIR, 'index.html'))) {
  fs.copyFileSync(path.join(PORTAL_DIR, 'index.html'), path.join(DIST_DIR, 'index.html'));
} else {
  console.error('❌ FATAL: portal/index.html tidak ditemukan!');
  process.exit(1);
}

if (fs.existsSync(path.join(PORTAL_DIR, 'style.css'))) {
  fs.copyFileSync(path.join(PORTAL_DIR, 'style.css'), path.join(DIST_DIR, 'style.css'));
}

// Sampul game untuk portal
if (fs.existsSync(path.join(PORTAL_DIR, 'covers'))) {
  fs.cpSync(path.join(PORTAL_DIR, 'covers'), path.join(DIST_DIR, 'covers'), { recursive: true });
}

// Halaman diagnosa kamera (untuk TV)
fs.cpSync(path.join(PORTAL_DIR, 'cek-kamera'), path.join(DIST_DIR, 'cek-kamera'), { recursive: true });

// Salin games.json ke dist/ agar bisa di-fetch oleh portal
fs.copyFileSync(GAMES_JSON_PATH, path.join(DIST_DIR, 'games.json'));

// Helper untuk menyalin direktori secara rekursif dengan filter
function copyDirFiltered(src, dest, ignoreNames) {
  fs.mkdirSync(dest, { recursive: true });
  const entries = fs.readdirSync(src, { withFileTypes: true });

  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);

    if (ignoreNames.includes(entry.name)) {
      continue;
    }
    if (entry.name.endsWith('.log') || entry.name === '.DS_Store' || entry.name === 'bun.lock') {
      continue;
    }

    if (entry.isDirectory()) {
      copyDirFiltered(srcPath, destPath, ignoreNames);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

// Helper untuk menghitung ukuran direktori dalam bytes
function getDirectorySize(dirPath) {
  let total = 0;
  if (!fs.existsSync(dirPath)) return 0;
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      total += getDirectorySize(fullPath);
    } else if (entry.isFile()) {
      const stat = fs.statSync(fullPath);
      total += stat.size;
    }
  }
  return total;
}

// 5. Build atau salin setiap game
const sizes = {};
const ignoredInPlainCopy = ['node_modules', 'dist', 'test', 'tests', 'tools', 'docs', '.git', '.DS_Store', 'shots'];

for (const game of gamesList) {
  const gameSrc = path.join(ROOT_DIR, 'games', game.name);
  const gameDest = path.join(DIST_DIR, game.name);
  const pkgPath = path.join(gameSrc, 'package.json');

  let hasCustomBuild = false;
  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
      if (pkg.scripts && pkg.scripts.build) {
        hasCustomBuild = true;
      }
    } catch (e) {
      // Abaikan jika gagal parse package.json
    }
  }

  if (hasCustomBuild) {
    console.log(`🔨 Membangun game "${game.name}" dengan npm run build (base: /${game.name}/) ...`);

    // Pastikan node_modules terinstall
    if (!fs.existsSync(path.join(gameSrc, 'node_modules'))) {
      console.log(`   📦 Menjalankan npm install di games/${game.name} ...`);
      execSync('npm install', { cwd: gameSrc, stdio: 'inherit' });
    }

    // Jalankan build dengan VITE_BASE yang sesuai
    execSync('npm run build', {
      cwd: gameSrc,
      env: { ...process.env, VITE_BASE: `${(process.env.SITE_BASE || "").replace(/\/$/, "")}/${game.name}/` },
      stdio: 'inherit'
    });

    const localDist = path.join(gameSrc, 'dist');
    if (!fs.existsSync(localDist)) {
      console.error(`❌ FATAL: Hasil build game "${game.name}" tidak ditemukan di ${localDist}!`);
      process.exit(1);
    }

    copyDirFiltered(localDist, gameDest, []);
  } else {
    console.log(`📄 Menyalin game plain JS "${game.name}" ke dist/${game.name}/ ...`);
    copyDirFiltered(gameSrc, gameDest, ignoredInPlainCopy);
  }

  const bytes = getDirectorySize(gameDest);
  sizes[game.name] = bytes;
}

// Portal index + css + games.json size
const portalSize = getDirectorySize(DIST_DIR) - Object.values(sizes).reduce((a, b) => a + b, 0);
sizes['portal (index+css+json)'] = portalSize;

// 6. Tampilkan laporan ukuran dan peringatan batas
console.log('\n========================================');
console.log('📊 LAPORAN UKURAN DISTRIBUTI (dist/)');
console.log('========================================');

const WARN_PER_GAME_MB = 8.0;
const WARN_TOTAL_MB = 300.0;
let totalBytes = 0;
const warnings = [];

for (const [name, bytes] of Object.entries(sizes)) {
  totalBytes += bytes;
  const mb = bytes / (1024 * 1024);
  const isOver = mb > WARN_PER_GAME_MB && name !== 'portal (index+css+json)';
  const statusStr = isOver ? `⚠️ > ${WARN_PER_GAME_MB} MB` : '✅ OK';
  console.log(`  - ${name.padEnd(25)}: ${mb.toFixed(2).padStart(7)} MB  [${statusStr}]`);

  if (isOver) {
    warnings.push(`Game "${name}" berukuran ${mb.toFixed(2)} MB (melebihi ambang batas ${WARN_PER_GAME_MB} MB).`);
  }
}

const totalMB = totalBytes / (1024 * 1024);
console.log('----------------------------------------');
console.log(`  TOTAL DIST SIZE           : ${totalMB.toFixed(2).padStart(7)} MB`);
console.log('========================================\n');

if (totalMB > WARN_TOTAL_MB) {
  warnings.push(`Total ukuran dist (${totalMB.toFixed(2)} MB) melebihi ambang batas ${WARN_TOTAL_MB} MB (Batas soft GitHub Pages 1 GB).`);
}

if (warnings.length > 0) {
  console.warn('⚠️  PERINGATAN UKURAN:');
  for (const w of warnings) {
    console.warn(`   • ${w}`);
  }
  console.warn('   (Catatan: Game yang memuat model/WASM MediaPipe lokal membutuhkan ruang lebih besar untuk offline/instant play).\n');
}

console.log('✨ Build selesai dengan sukses!\n');
