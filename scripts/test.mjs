#!/usr/bin/env node

import { spawnSync } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

console.log('🧪 Menjalankan pengujian untuk semua game di monorepo...\n');

const results = [];

// 1. ikut-pose: node --test test/*.test.js
const ikutPoseDir = path.join(ROOT_DIR, 'games', 'ikut-pose');
if (fs.existsSync(ikutPoseDir)) {
  console.log('▶️ [ikut-pose] Menjalankan test unit: node --test test/*.test.js ...');
  const res = spawnSync('node', ['--test', 'test/*.test.js'], {
    cwd: ikutPoseDir,
    stdio: 'inherit',
    shell: true
  });
  results.push({
    name: 'ikut-pose',
    command: 'node --test test/*.test.js',
    exitCode: res.status,
    passed: res.status === 0
  });
  console.log(res.status === 0 ? '✅ [ikut-pose] Semua tes LULUS\n' : '❌ [ikut-pose] Ada tes GAGAL\n');
}

// 1b. dodge-x: node --test test/*.test.js
const dodgeDir = path.join(ROOT_DIR, 'games', 'dodge-x');
if (fs.existsSync(path.join(dodgeDir, 'test'))) {
  console.log('▶️ [dodge-x] Menjalankan test unit: node --test test/*.test.js ...');
  const res = spawnSync('node', ['--test', 'test/*.test.js'], { cwd: dodgeDir, stdio: 'inherit', shell: true });
  results.push({ name: 'dodge-x', command: 'node --test test/*.test.js', exitCode: res.status, passed: res.status === 0 });
  console.log(res.status === 0 ? '✅ [dodge-x] Semua tes LULUS\n' : '❌ [dodge-x] Ada tes GAGAL\n');
}

// 1c. panjat-tebing: node --test test/*.test.js
const panjatDir = path.join(ROOT_DIR, 'games', 'panjat-tebing');
if (fs.existsSync(path.join(panjatDir, 'test'))) {
  console.log('▶️ [panjat-tebing] Menjalankan test unit: node --test test/*.test.js ...');
  const res = spawnSync('node', ['--test', 'test/*.test.js'], { cwd: panjatDir, stdio: 'inherit', shell: true });
  results.push({ name: 'panjat-tebing', command: 'node --test test/*.test.js', exitCode: res.status, passed: res.status === 0 });
  console.log(res.status === 0 ? '✅ [panjat-tebing] Semua tes LULUS\n' : '❌ [panjat-tebing] Ada tes GAGAL\n');
}

// 1c. arung-jeram: node --test test/*.test.js
const arungDir = path.join(ROOT_DIR, 'games', 'arung-jeram');
if (fs.existsSync(path.join(arungDir, 'test'))) {
  console.log('▶️ [arung-jeram] Menjalankan test unit: node --test test/*.test.js ...');
  const res = spawnSync('node', ['--test', 'test/*.test.js'], { cwd: arungDir, stdio: 'inherit', shell: true });
  results.push({ name: 'arung-jeram', command: 'node --test test/*.test.js', exitCode: res.status, passed: res.status === 0 });
  console.log(res.status === 0 ? '✅ [arung-jeram] Semua tes LULUS\n' : '❌ [arung-jeram] Ada tes GAGAL\n');
}

// 1c. matras-terbang: node --test test/*.test.js
const matrasDir = path.join(ROOT_DIR, 'games', 'matras-terbang');
if (fs.existsSync(path.join(matrasDir, 'test'))) {
  console.log('▶️ [matras-terbang] Menjalankan test unit: node --test test/*.test.js ...');
  const res = spawnSync('node', ['--test', 'test/*.test.js'], { cwd: matrasDir, stdio: 'inherit', shell: true });
  results.push({ name: 'matras-terbang', command: 'node --test test/*.test.js', exitCode: res.status, passed: res.status === 0 });
  console.log(res.status === 0 ? '✅ [matras-terbang] Semua tes LULUS\n' : '❌ [matras-terbang] Ada tes GAGAL\n');
}

// 1c. pemadam-api: node --test test/*.test.js
const pemadamDir = path.join(ROOT_DIR, 'games', 'pemadam-api');
if (fs.existsSync(path.join(pemadamDir, 'test'))) {
  console.log('▶️ [pemadam-api] Menjalankan test unit: node --test test/*.test.js ...');
  const res = spawnSync('node', ['--test', 'test/*.test.js'], { cwd: pemadamDir, stdio: 'inherit', shell: true });
  results.push({ name: 'pemadam-api', command: 'node --test test/*.test.js', exitCode: res.status, passed: res.status === 0 });
  console.log(res.status === 0 ? '✅ [pemadam-api] Semua tes LULUS\n' : '❌ [pemadam-api] Ada tes GAGAL\n');
}

// 1c. layang-layang: node --test test/*.test.js
const layangDir = path.join(ROOT_DIR, 'games', 'layang-layang');
if (fs.existsSync(path.join(layangDir, 'test'))) {
  console.log('▶️ [layang-layang] Menjalankan test unit: node --test test/*.test.js ...');
  const res = spawnSync('node', ['--test', 'test/*.test.js'], { cwd: layangDir, stdio: 'inherit', shell: true });
  results.push({ name: 'layang-layang', command: 'node --test test/*.test.js', exitCode: res.status, passed: res.status === 0 });
  console.log(res.status === 0 ? '✅ [layang-layang] Semua tes LULUS\n' : '❌ [layang-layang] Ada tes GAGAL\n');
}

// 1c. papan-selancar: node --test test/*.test.js
const selancarDir = path.join(ROOT_DIR, 'games', 'papan-selancar');
if (fs.existsSync(path.join(selancarDir, 'test'))) {
  console.log('▶️ [papan-selancar] Menjalankan test unit: node --test test/*.test.js ...');
  const res = spawnSync('node', ['--test', 'test/*.test.js'], { cwd: selancarDir, stdio: 'inherit', shell: true });
  results.push({ name: 'papan-selancar', command: 'node --test test/*.test.js', exitCode: res.status, passed: res.status === 0 });
  console.log(res.status === 0 ? '✅ [papan-selancar] Semua tes LULUS\n' : '❌ [papan-selancar] Ada tes GAGAL\n');
}

// 1c. jelajah-langit: node --test test/*.test.js
const jelajahDir = path.join(ROOT_DIR, 'games', 'jelajah-langit');
if (fs.existsSync(path.join(jelajahDir, 'test'))) {
  console.log('▶️ [jelajah-langit] Menjalankan test unit: node --test test/*.test.js ...');
  const res = spawnSync('node', ['--test', 'test/*.test.js'], { cwd: jelajahDir, stdio: 'inherit', shell: true });
  results.push({ name: 'jelajah-langit', command: 'node --test test/*.test.js', exitCode: res.status, passed: res.status === 0 });
  console.log(res.status === 0 ? '✅ [jelajah-langit] Semua tes LULUS\n' : '❌ [jelajah-langit] Ada tes GAGAL\n');
}

// 1c. lompat-angka: node --test test/*.test.js
const lompatDir = path.join(ROOT_DIR, 'games', 'lompat-angka');
if (fs.existsSync(path.join(lompatDir, 'test'))) {
  console.log('▶️ [lompat-angka] Menjalankan test unit: node --test test/*.test.js ...');
  const res = spawnSync('node', ['--test', 'test/*.test.js'], { cwd: lompatDir, stdio: 'inherit', shell: true });
  results.push({ name: 'lompat-angka', command: 'node --test test/*.test.js', exitCode: res.status, passed: res.status === 0 });
  console.log(res.status === 0 ? '✅ [lompat-angka] Semua tes LULUS\n' : '❌ [lompat-angka] Ada tes GAGAL\n');
}

// 1d. game belajar: node --test test/*.test.js
for (const name of ['tangkap-hijaiyah', 'pasar-buah', 'kebun-kebaikan', 'bagi-sedekah']) {
  const dir = path.join(ROOT_DIR, 'games', name);
  if (!fs.existsSync(path.join(dir, 'test'))) continue;
  console.log(`▶️ [${name}] Menjalankan test unit: node --test test/*.test.js ...`);
  const res = spawnSync('node', ['--test', 'test/*.test.js'], { cwd: dir, stdio: 'inherit', shell: true });
  results.push({ name, command: 'node --test test/*.test.js', exitCode: res.status, passed: res.status === 0 });
  console.log(res.status === 0 ? `✅ [${name}] Semua tes LULUS\n` : `❌ [${name}] Ada tes GAGAL\n`);
}

// 1c. penyihir-tangan: node --test test/*.test.mjs
const wizDir = path.join(ROOT_DIR, 'games', 'penyihir-tangan');
if (fs.existsSync(path.join(wizDir, 'test'))) {
  console.log('▶️ [penyihir-tangan] Menjalankan test unit: node --test test/*.test.mjs ...');
  const res = spawnSync('node', ['--test', 'test/*.test.mjs'], { cwd: wizDir, stdio: 'inherit', shell: true });
  results.push({ name: 'penyihir-tangan', command: 'node --test test/*.test.mjs', exitCode: res.status, passed: res.status === 0 });
  console.log(res.status === 0 ? '✅ [penyihir-tangan] Semua tes LULUS\n' : '❌ [penyihir-tangan] Ada tes GAGAL\n');
}

// 2. kart-race-turbo: node --test tests/*.test.mjs
const kartDir = path.join(ROOT_DIR, 'games', 'kart-race-turbo');
if (fs.existsSync(kartDir)) {
  console.log('▶️ [kart-race-turbo] Menjalankan test suite: node --test tests/*.test.mjs ...');
  const res = spawnSync('node', ['--test', 'tests/*.test.mjs'], {
    cwd: kartDir,
    stdio: 'inherit',
    shell: true
  });
  results.push({
    name: 'kart-race-turbo',
    command: 'node --test tests/*.test.mjs',
    exitCode: res.status,
    passed: res.status === 0,
    note: 'Dua tes balance diketahui red/gagal dari sebelumnya (tidak dilonggarkan/diubah)'
  });
  console.log(res.status === 0 ? '✅ [kart-race-turbo] Semua tes LULUS\n' : '⚠️ [kart-race-turbo] Tes selesai dengan kegagalan yang diketahui (balance tests)\n');
}

// 2b. bolu-lari + birds: device-mode (isTvLike, BlankWatch)
const boluDir = path.join(ROOT_DIR, 'games', 'bolu-lari');
if (fs.existsSync(path.join(boluDir, 'test'))) {
  console.log('▶️ [bolu-lari] Menjalankan test unit: node --test test/*.test.mjs ...');
  const res = spawnSync('node', ['--test', 'test/*.test.mjs'], { cwd: boluDir, stdio: 'inherit', shell: true });
  results.push({
    name: 'bolu-lari',
    command: 'node --test test/*.test.mjs',
    exitCode: res.status,
    passed: res.status === 0,
    note: 'Termasuk paritas games/birds/src/systems/DeviceMode.ts'
  });
  console.log(res.status === 0 ? '✅ [bolu-lari] Semua tes LULUS\n' : '❌ [bolu-lari] Ada tes GAGAL\n');
}

// 2c. tenis-gerak: fisika, skor, AI, deteksi ayunan, pemetaan gerak, simulasi bot
const tenisDir = path.join(ROOT_DIR, 'games', 'tenis-gerak');
if (fs.existsSync(path.join(tenisDir, 'test'))) {
  console.log('▶️ [tenis-gerak] Menjalankan test unit: node --test test/*.test.mjs ...');
  const res = spawnSync('node', ['--test', 'test/*.test.mjs'], { cwd: tenisDir, stdio: 'inherit', shell: true });
  results.push({ name: 'tenis-gerak', command: 'node --test test/*.test.mjs', exitCode: res.status, passed: res.status === 0 });
  console.log(res.status === 0 ? '✅ [tenis-gerak] Semua tes LULUS\n' : '❌ [tenis-gerak] Ada tes GAGAL\n');
}

// 3. birds: cek jika ada pengujian
const birdsDir = path.join(ROOT_DIR, 'games', 'birds');
if (fs.existsSync(birdsDir)) {
  const birdsPkgPath = path.join(birdsDir, 'package.json');
  let hasTest = false;
  if (fs.existsSync(birdsPkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(birdsPkgPath, 'utf-8'));
      if (pkg.scripts && pkg.scripts.test) hasTest = true;
    } catch {}
  }

  if (hasTest) {
    console.log('▶️ [birds] Menjalankan test ...');
    const res = spawnSync('npm', ['test'], { cwd: birdsDir, stdio: 'inherit' });
    results.push({
      name: 'birds',
      command: 'npm test',
      exitCode: res.status,
      passed: res.status === 0
    });
  } else {
    console.log('ℹ️ [birds] Tidak memiliki script tes di package.json (hanya build typecheck).\n');
    results.push({
      name: 'birds',
      command: '-',
      exitCode: 0,
      passed: true,
      note: 'Tidak ada script test (typecheck dilakukan saat build)'
    });
  }
}

// Ringkasan hasil tes
console.log('========================================');
console.log('📋 RINGKASAN HASIL TEST SUITE');
console.log('========================================');
let anyFailed = false;

for (const r of results) {
  const statusStr = r.passed ? '✅ PASS' : '❌ FAIL';
  console.log(`- ${r.name.padEnd(18)} : ${statusStr} (Exit Code: ${r.exitCode})`);
  if (r.note) {
    console.log(`  Catatan: ${r.note}`);
  }
  if (!r.passed) anyFailed = true;
}
console.log('========================================\n');

if (anyFailed) {
  console.log('⚠️ Perhatian: Terdapat tes yang gagal (termasuk 2 balance tests di kart-race-turbo yang memang red).');
  process.exit(1);
} else {
  console.log('🎉 Semua tes berhasil lulus!');
  process.exit(0);
}
