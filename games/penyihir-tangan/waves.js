// waves.js - rancangan permainan (murni, bisa dites): musuh, gelombang, sihir yang terbuka, berkah, kombo, nilai akhir.

/** stop = jarak mulai menyerang · hitR = jari-jari bantingan · atk = pengali kecepatan serangan */
export const FOES = {
  golem:   { name: 'Golem Batu',   hp: 5,  speed: 2.2, sc: 0.95, r: 1.0, dmg: 9,  stop: 2.4, hitR: 3.0, atk: 1,    score: 10 },
  runner:  { name: 'Kerikil',      hp: 2,  speed: 3.7, sc: 0.6,  r: 0.75, dmg: 5, stop: 1.9, hitR: 1.9, atk: 1.35, score: 8 },
  thrower: { name: 'Pelontar',     hp: 4,  speed: 1.9, sc: 0.85, r: 0.95, dmg: 8, stop: 2.2, hitR: 2.6, atk: 1,    score: 15, range: 15 },
  big:     { name: 'Golem Kristal', hp: 14, speed: 1.5, sc: 1.45, r: 1.5, dmg: 16, stop: 3.0, hitR: 4.0, atk: 0.9, score: 30, big: true },
  boss:    { name: 'Raja Golem',   hp: 80, speed: 1.5, sc: 2.5,  r: 2.6, dmg: 20, stop: 5.0, hitR: 4.4, atk: 0.85, score: 250, big: true, boss: true, range: 26 },
};
export const FINAL_WAVE = 10;

const PLAN = [
  { t: 'Padang Pagi',      f: { golem: 4 } },
  { t: 'Kerikil Liar',     f: { golem: 3, runner: 4 } },
  { t: 'Hujan Batu',       f: { golem: 4, thrower: 2 } },
  { t: 'Kawanan',          f: { golem: 4, runner: 6, thrower: 1 } },
  { t: 'Raja Golem',       f: { boss: 1, runner: 3 }, boss: true },
  { t: 'Kulit Kristal',    f: { golem: 5, big: 2, runner: 3 } },
  { t: 'Barisan Pelontar', f: { golem: 4, thrower: 4, big: 1 } },
  { t: 'Banjir Kerikil',   f: { runner: 14, big: 2 } },
  { t: 'Sebelum Gelap',    f: { golem: 6, big: 3, thrower: 3, runner: 4 } },
  { t: 'Malam Raja',       f: { boss: 1, golem: 4, thrower: 2, runner: 4 }, boss: true },
];
/** Rencana gelombang n (mulai 1). Setelah gelombang akhir: tanpa akhir, makin tebal, bos tiap 5. */
export function wavePlan(n) {
  const base = PLAN[(n - 1) % PLAN.length], loop = Math.floor((n - 1) / PLAN.length), late = n >= FINAL_WAVE;
  const count = 1 + loop * 0.5, foes = [];
  for (const [k, c] of Object.entries(base.f)) for (let i = 0; i < (k === 'boss' ? 1 : Math.round(c * count)); i++) foes.push(k);
  // urutan: bos dulu, sisanya diselang-seling supaya tiap jenis tidak datang bergerombol
  const boss = foes.filter((k) => k === 'boss'), rest = foes.filter((k) => k !== 'boss'), out = [...boss];
  const by = {}; rest.forEach((k) => (by[k] = by[k] || []).push(k));
  while (Object.values(by).some((l) => l.length)) for (const l of Object.values(by)) if (l.length) out.push(l.shift());
  return { n, title: base.t, boss: !!base.boss, foes: out, hpMul: (1 + Math.max(0, n - 3) * 0.06) * (base.boss && late ? 1.7 : 1), gap: Math.max(0.6, 2.1 - n * 0.14), arc: n <= 2 ? 0.6 : n <= 5 ? 1.2 : n <= 8 ? 2.0 : Math.PI, attackers: n < 6 ? 2 : 3 };
}

// ---------------------------------------------------------------- sihir: dibuka satu per gelombang supaya tidak menghafal tujuh pose sekaligus
export const MOVES_INFO = {
  wind:   { name: 'Wind Cutter',  wave: 1, mana: 8,  key: '1', how: 'Tempelkan jempol ke telunjuk, tahan, lalu buka.', tip: 'Menembus barisan musuh' },
  punch:  { name: 'Pukulan',      wave: 1, mana: 0,  key: 'Space', how: 'Kepal, lalu tinju ke depan saat golem dekat.', tip: 'Tanpa mana, menggagalkan serangan' },
  spear:  { name: 'Tombak Petir', wave: 2, mana: 20, key: '2', how: 'Genggam sampai menyala, lalu hentakkan atau buka.', tip: 'Meledak saat kena' },
  ball:   { name: 'Bola Elemen',  wave: 3, mana: 18, key: '6', how: 'Telapak ke atas. Miringkan = ganti elemen. Hadapkan ke depan = tembak.', tip: 'Air lalu petir = damage ekstra' },
  frost:  { name: 'Frost Nova',   wave: 4, mana: 25, key: '4', how: 'Tempelkan jempol ke kelingking, tahan, lalu buka.', tip: 'Penyelamat saat terkepung' },
  sun:    { name: 'Sunstrike',    wave: 5, mana: 30, key: '3', how: 'Jempol ke jari tengah dan manis, arahkan, lalu buka.', tip: 'Tiang cahaya di titik tujuan' },
  cleave: { name: 'Cleave',       wave: 6, mana: 20, key: '5', how: 'Telunjuk ke atas. Cubit, tarik garis, lepas.', tip: 'Waktu berhenti selama membidik' },
};
export const ORDER = ['wind', 'punch', 'spear', 'ball', 'frost', 'sun', 'cleave'];
export const unlockedAt = (wave) => ORDER.filter((k) => MOVES_INFO[k].wave <= wave);
export const newAt = (wave) => ORDER.filter((k) => MOVES_INFO[k].wave === wave);

// ---------------------------------------------------------------- berkah antar gelombang
export const BOONS = {
  heart:   { name: 'Jantung Batu',    icon: '❤️', text: 'Nyawa maksimal +25 dan pulih 25', max: 4 },
  spring:  { name: 'Mata Air Mana',   icon: '💠', text: 'Mana pulih 30% lebih cepat', max: 3 },
  might:   { name: 'Tenaga Purba',    icon: '✨', text: 'Semua serangan +18%', max: 4 },
  thirst:  { name: 'Serap Jiwa',      icon: '🌿', text: 'Tiap golem kalah memulihkan 2 nyawa', max: 3 },
  bark:    { name: 'Kulit Kayu',      icon: '🛡️', text: 'Luka yang diterima berkurang 15%', max: 3 },
  twin:    { name: 'Angin Kembar',    icon: '🌀', text: 'Wind Cutter melepas dua bilah tambahan', max: 1, need: 'wind' },
  storm:   { name: 'Badai Tombak',    icon: '⚡', text: 'Ledakan Tombak Petir 40% lebih luas', max: 2, need: 'spear' },
  winter:  { name: 'Musim Dingin',    icon: '❄️', text: 'Frost Nova lebih luas dan lebih lama', max: 2, need: 'frost' },
  noon:    { name: 'Tengah Hari',     icon: '☀️', text: 'Sunstrike lebih luas dan lebih cepat jatuh', max: 2, need: 'sun' },
  juggler: { name: 'Tangan Lincah',   icon: '🔥', text: 'Bola Elemen 30% lebih hemat mana', max: 2, need: 'ball' },
  hour:    { name: 'Jam Pasir',       icon: '⏳', text: 'Cleave: waktu beku +1,5 detik, damage +5', max: 2, need: 'cleave' },
  knuckle: { name: 'Buku Jari Besi',  icon: '👊', text: 'Damage pukulan dua kali lipat', max: 2, need: 'punch' },
};
/** Tiga pilihan berbeda; hanya berkah yang belum penuh dan sihirnya sudah terbuka. */
export function rollBoons(owned = {}, unlocked = ORDER, rand = Math.random, n = 3) {
  const pool = Object.keys(BOONS).filter((k) => (owned[k] || 0) < BOONS[k].max && (!BOONS[k].need || unlocked.includes(BOONS[k].need))), out = [];
  while (out.length < n && pool.length) out.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
  return out;
}
export function modsFrom(o = {}) {
  const c = (k) => o[k] || 0;
  return { maxHp: 100 + 25 * c('heart'), regen: 9 * (1 + 0.3 * c('spring')), power: 1 + 0.18 * c('might'), heal: 2 * c('thirst'), armor: Math.pow(0.85, c('bark')), twin: c('twin') > 0,
    spearR: 3 * (1 + 0.4 * c('storm')), frostR: 7 + 2 * c('winter'), frostT: 3 + 1.5 * c('winter'), sunR: 3.2 + 0.9 * c('noon'), sunDelay: 0.6 - 0.15 * c('noon'), ballCost: Math.pow(0.7, c('juggler')), freeze: 1.5 * c('hour'), cleaveDmg: 10 + 5 * c('hour'), punch: Math.pow(2, c('knuckle')) };
}

// ---------------------------------------------------------------- reaksi antar sihir
/** Pengali & label. st = {wet, slow} dalam detik tersisa. */
export function reaction(kind, st) {
  if ((kind === 'bolt' || kind === 'spear') && st.wet > 0) return { mul: 1.6, label: 'KONDUKSI' };
  if ((kind === 'spear' || kind === 'punch' || kind === 'cleave') && st.slow > 0) return { mul: 1.5, label: 'PECAH' };
  return { mul: 1, label: '' };
}

/** Kombo: kalahkan golem beruntun dalam jendela waktu; pengali skor naik tiap 3 golem, maks x5. */
export function createCombo(win = 5) {
  let n = 0, t = 0, best = 0;
  return { get n() { return n; }, get best() { return best; }, get left() { return n ? Math.max(0, t / win) : 0; }, get mult() { return Math.min(5, 1 + Math.floor(n / 3)); },
    reset() { n = 0; t = 0; best = 0; }, hit() { n++; t = win; best = Math.max(best, n); return Math.min(5, 1 + Math.floor(n / 3)); }, update(dt) { if (n && (t -= dt) <= 0) { n = 0; t = 0; } } };
}
/** Nilai akhir dari gelombang yang selesai, luka, dan ketepatan. */
export function grade({ cleared, hurt, casts, hits, won }) {
  const acc = casts ? Math.min(1, hits / casts) : 0, avg = hurt / Math.max(1, cleared), s = (won ? 55 : cleared * 5) + acc * 25 + Math.max(0, 20 - avg * 0.5) * Math.min(1, cleared / 3);
  return s >= 88 ? 'S' : s >= 72 ? 'A' : s >= 52 ? 'B' : s >= 30 ? 'C' : 'D';
}
