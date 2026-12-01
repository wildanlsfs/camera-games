// Tes isTvLike + BlankWatch untuk Bolu Lari (JS) dan Birds (TS, diimpor langsung lewat type-stripping Node >= 22.18;
// birds tidak punya runner tes sendiri, jadi paritas kedua modul diuji di sini).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as boluMod from '../device-mode.js';
import * as birdsMod from '../../birds/src/systems/DeviceMode.ts';

const UA = {
  chromecast: 'Mozilla/5.0 (Linux; Android 12; Chromecast Build/STTL.240305.002; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.0.0 Safari/537.36',
  shield: 'Mozilla/5.0 (Linux; Android 11; SHIELD Android TV Build/RQ1A.210105.003) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  bravia: 'Mozilla/5.0 (Linux; Android 9; BRAVIA 4K GB Build/PTT1.190515.001.S38) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0.0.0 Safari/537.36',
  mibox: 'Mozilla/5.0 (Linux; Android 9; MIBOX4 Build/PI; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/110.0.0.0 Safari/537.36 Mi Box',
  mitv: 'Mozilla/5.0 (Linux; Android 9; MiTV-AESP0 Build/PI) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/100.0.0.0 Safari/537.36 Large Screen',
  firetv: 'Mozilla/5.0 (Linux; Android 9; AFTT Build/PS7233; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/114.0.0.0 Mobile Safari/537.36',
  firetvAFTM: 'Mozilla/5.0 (Linux; Android 5.1.1; AFTM Build/LVY48F) AppleWebKit/537.36 (KHTML, like Gecko) Silk/80.0 like Chrome/80.0 Safari/537.36',
  genericTv: 'Mozilla/5.0 (Linux; Android 10; Android TV Build/QTG3.200305.006) AppleWebKit/537.36 Chrome/96.0 Safari/537.36',
  pixel: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36',
  samsung: 'Mozilla/5.0 (Linux; Android 13; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/23.0 Chrome/115.0.0.0 Mobile Safari/537.36',
  androidTablet: 'Mozilla/5.0 (Linux; Android 12; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
  ipad: 'Mozilla/5.0 (iPad; CPU OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  linuxFirefox: 'Mozilla/5.0 (X11; Linux x86_64; rv:125.0) Gecko/20100101 Firefox/125.0',
};
const TV = ['chromecast', 'shield', 'bravia', 'mibox', 'mitv', 'firetv', 'firetvAFTM', 'genericTv'];
const NOT_TV = ['pixel', 'samsung', 'androidTablet', 'iphone', 'ipad', 'mac', 'windows', 'linuxFirefox'];

for (const [name, mod] of [['bolu-lari/device-mode.js', boluMod], ['birds/DeviceMode.ts', birdsMod]]) {
  test(`${name}: UA TV = true tanpa param`, () => { for (const k of TV) assert.equal(mod.isTvLike(UA[k], ''), true, k); });
  test(`${name}: UA non-TV = false tanpa param`, () => { for (const k of NOT_TV) assert.equal(mod.isTvLike(UA[k], ''), false, k); });
  test(`${name}: param null/undefined/URLSearchParams/objek`, () => {
    assert.equal(mod.isTvLike(UA.mac), false);
    assert.equal(mod.isTvLike(UA.mac, null), false);
    assert.equal(mod.isTvLike(UA.chromecast, new URLSearchParams('')), true);
    assert.equal(mod.isTvLike(UA.mac, new URLSearchParams('?lite=1')), true);
    assert.equal(mod.isTvLike(UA.mac, { lite: '1' }), true);
  });
  test(`${name}: ?lite=1 memaksa true di semua UA`, () => { for (const k of [...TV, ...NOT_TV]) assert.equal(mod.isTvLike(UA[k], '?lite=1'), true, k); });
  test(`${name}: ?lite=0 memaksa false walau UA TV`, () => { for (const k of [...TV, ...NOT_TV]) assert.equal(mod.isTvLike(UA[k], '?lite=0'), false, k); });
  test(`${name}: lite bernilai lain diabaikan`, () => { assert.equal(mod.isTvLike(UA.mac, '?lite=2'), false); assert.equal(mod.isTvLike(UA.shield, '?lite=x'), true); });
  test(`${name}: liteOptions`, () => {
    assert.deepEqual(mod.liteOptions.video, { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30, min: 15 }, facingMode: 'user' });
    assert.equal(mod.liteOptions.numPoses, 1);
    assert.equal(mod.liteOptions.poseW, 256);
  });
  test(`${name}: BlankWatch`, () => {
    const vid = { readyState: 4, videoWidth: 640 };
    const m = { avg: 0.2, at: 0, gain: 1, level: 'dark' };
    const w = new mod.BlankWatch();
    for (let i = 1; i <= 5; i++) { m.at = i * 500; assert.equal(w.observe(m, vid), false, `sampel ${i}`); }
    m.at = 3000; assert.equal(w.observe(m, vid), true, 'sampel 6');
    m.at = 3000; assert.equal(w.observe(m, vid), true, 'sampel sama tak dihitung ulang');
    m.avg = 15; m.at = 3500; assert.equal(w.observe(m, vid), false, 'luma 15 = gelap sungguhan, bukan blank');
  });
  test(`${name}: BlankWatch tidak blank bila avg 3 (gelap sungguhan), video belum jalan, atau avg null`, () => {
    const vid = { readyState: 4, videoWidth: 640 };
    let w = new mod.BlankWatch(); const m = { avg: 3, at: 0, gain: 1.8, level: 'dark' };
    for (let i = 1; i <= 20; i++) { m.at = i; w.observe(m, vid); } assert.equal(w.blank, false);
    w = new mod.BlankWatch(); m.avg = 0;
    for (let i = 1; i <= 20; i++) { m.at = i; w.observe(m, { readyState: 1, videoWidth: 0 }); } assert.equal(w.blank, false);
    w = new mod.BlankWatch(); m.avg = null;
    for (let i = 1; i <= 20; i++) { m.at = i; w.observe(m, vid); } assert.equal(w.blank, false);
    w = new mod.BlankWatch(); m.avg = 0;
    for (let i = 1; i <= 5; i++) { m.at = i; w.observe(m, vid); }
    m.avg = 40; m.at = 6; w.observe(m, vid); m.avg = 0;
    for (let i = 7; i <= 11; i++) { m.at = i; w.observe(m, vid); } assert.equal(w.blank, false, 'harus berturut-turut');
  });
}
