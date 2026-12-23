// kebun-logic.js - situasi sehari-hari, dua pilihan, dan kebun yang tumbuh. Tanpa DOM.
// Teks Arab dan rujukan dicocokkan dengan sumbernya (lihat test/rujukan.mjs). Tetap perlu diperiksa guru ngaji atau ustaz.
import { makeRng } from './kit.js'; import { shuffle } from './belajar.js';
const it = (id, pic, soal, ya, tidak, ajar, src, ar = '', arti = '') => ({ id, pic, soal, ya, tidak, ajar, src, ar, arti });
export const SOAL = {
  rumah: [
    it('makan', 'makan', 'Makanan sudah siap. Apa yang diucapkan sebelum makan?', 'Bismillah', 'Alhamdulillah', 'Sebutlah nama Allah sebelum makan.', 'HR Bukhari 5376', 'بِسْمِ اللَّهِ', 'Dengan nama Allah'),
    it('kenyang', 'makan', 'Sudah selesai makan. Apa yang diucapkan?', 'Alhamdulillah', 'Bismillah', 'Setelah makan, Nabi memuji Allah.', 'HR Bukhari 5458', 'الْحَمْدُ لِلَّهِ', 'Segala puji bagi Allah'),
    it('lupa', 'makan', 'Lupa membaca bismillah, padahal sedang makan. Bagaimana?', 'Bismillahi awwalahu wa akhirahu', 'Diam saja sampai habis', 'Kalau lupa di awal, bacalah saat ingat.', 'HR Abu Dawud 3767', 'بِسْمِ اللَّهِ أَوَّلَهُ وَآخِرَهُ', 'Dengan nama Allah di awal dan di akhirnya'),
    it('tidur', 'tidur', 'Waktunya tidur. Doa mana yang dibaca?', 'Bismika Allahumma amutu wa ahya', 'Ghufranaka', 'Ini doa Nabi ketika hendak tidur.', 'HR Bukhari 6324', 'بِاسْمِكَ اللَّهُمَّ أَمُوتُ وَأَحْيَا', 'Dengan nama-Mu ya Allah, aku mati dan aku hidup'),
    it('bangun', 'bangun', 'Baru bangun tidur. Doa mana yang dibaca?', 'Alhamdulillahilladzi ahyana', 'Bismika Allahumma amutu', 'Ini doa Nabi ketika bangun tidur.', 'HR Bukhari 6324', 'الْحَمْدُ لِلَّهِ الَّذِي أَحْيَانَا بَعْدَ مَا أَمَاتَنَا وَإِلَيْهِ النُّشُورُ', 'Segala puji bagi Allah yang menghidupkan kami setelah mematikan kami, dan kepada-Nya kami dibangkitkan'),
    it('keluar', 'pintu', 'Mau berangkat dari rumah. Doa mana yang dibaca?', 'Bismillahi tawakkaltu alallah', 'Ghufranaka', 'Keluar rumah sambil berserah diri kepada Allah.', 'HR Abu Dawud 5095', 'بِسْمِ اللَّهِ تَوَكَّلْتُ عَلَى اللَّهِ لاَ حَوْلَ وَلاَ قُوَّةَ إِلاَّ بِاللَّهِ', 'Dengan nama Allah aku bertawakal kepada Allah, tiada daya dan kekuatan kecuali dengan Allah'),
  ],
  luar: [
    it('masjid', 'masjid', 'Masuk ke masjid. Doa mana yang dibaca?', 'Allahummaftah li abwaba rahmatik', 'Ghufranaka', 'Kita meminta rahmat Allah saat masuk masjid.', 'HR Abu Dawud 465', 'اللَّهُمَّ افْتَحْ لِي أَبْوَابَ رَحْمَتِكَ', 'Ya Allah, bukakanlah untukku pintu-pintu rahmat-Mu'),
    it('pulang', 'masjid', 'Keluar dari masjid. Doa mana yang dibaca?', 'Allahumma inni as-aluka min fadhlik', 'Allahummaftah li abwaba rahmatik', 'Saat keluar masjid, kita meminta karunia Allah.', 'HR Abu Dawud 465', 'اللَّهُمَّ إِنِّي أَسْأَلُكَ مِنْ فَضْلِكَ', 'Ya Allah, aku meminta karunia-Mu'),
    it('wc', 'air', 'Mau masuk kamar mandi. Doa mana yang dibaca?', "Allahumma inni a'udzu bika minal khubutsi wal khabaits", 'Allahummaftah li abwaba rahmatik', 'Kita meminta perlindungan Allah sebelum masuk.', 'HR Bukhari 142', 'اللَّهُمَّ إِنِّي أَعُوذُ بِكَ مِنَ الْخُبُثِ وَالْخَبَائِثِ', 'Ya Allah, aku berlindung kepada-Mu dari setan laki-laki dan perempuan'),
    it('usai', 'air', 'Keluar dari kamar mandi. Apa yang diucapkan?', 'Ghufranaka', 'Bismillah', 'Ini ucapan Nabi ketika keluar dari tempat buang air.', 'HR Abu Dawud 30', 'غُفْرَانَكَ', 'Aku memohon ampunan-Mu'),
    it('ilmu', 'buku', 'Mau belajar. Doa mana yang cocok?', 'Rabbi zidni ilma', 'Ghufranaka', 'Doa meminta tambahan ilmu ini ada di Al-Qur\'an.', 'QS Thaha 20:114', 'رَبِّ زِدْنِي عِلْمًا', 'Ya Tuhanku, tambahkanlah ilmu kepadaku'),
    it('quran', 'buku', 'Mau membaca Al-Qur\'an. Apa yang dibaca lebih dulu?', "A'udzu billahi minasy syaithanir rajim", 'Alhamdulillah', 'Allah menyuruh kita meminta perlindungan sebelum membaca Al-Qur\'an.', 'QS An-Nahl 16:98', 'أَعُوذُ بِاللَّهِ مِنَ الشَّيْطَانِ الرَّجِيمِ', 'Aku berlindung kepada Allah dari setan yang terkutuk'),
  ],
  salam: [
    it('temu', 'sapa', 'Bertemu teman muslim di jalan. Apa salammu?', "Assalamu'alaikum", 'Hei, minggir!', 'Salam ini diajarkan sejak Nabi Adam.', 'HR Bukhari 6227', 'السَّلاَمُ عَلَيْكُمْ', 'Semoga keselamatan tercurah kepadamu'),
    it('balas', 'sapa', 'Temanmu mengucap salam. Apa yang kamu lakukan?', "Menjawab: wa'alaikumussalam", 'Pura-pura tidak dengar', 'Salam dibalas dengan yang serupa atau lebih baik.', 'QS An-Nisa 4:86'),
    it('bersin', 'bersin', 'Kamu bersin. Apa yang diucapkan?', 'Alhamdulillah', 'Bismillah', 'Orang yang bersin memuji Allah.', 'HR Bukhari 6224', 'الْحَمْدُ لِلَّهِ', 'Segala puji bagi Allah'),
    it('doakan', 'bersin', 'Temanmu bersin, lalu berkata alhamdulillah. Apa jawabmu?', 'Yarhamukallah', 'Ih, jangan dekat-dekat!', 'Kita mendoakan teman yang bersin.', 'HR Bukhari 6224', 'يَرْحَمُكَ اللَّهُ', 'Semoga Allah merahmatimu'),
    it('terima', 'tolong', 'Ada yang menolongmu. Apa yang kamu ucapkan?', 'Jazakallahu khairan', 'Langsung pergi', 'Mendoakan kebaikan adalah terima kasih yang indah.', 'HR Tirmidzi 2035', 'جَزَاكَ اللَّهُ خَيْرًا', 'Semoga Allah membalasmu dengan kebaikan'),
    it('tamu', 'pintu', 'Sampai di rumah teman. Apa yang dilakukan?', 'Minta izin dan memberi salam', 'Langsung masuk', 'Jangan masuk rumah orang sebelum izin dan salam.', 'QS An-Nur 24:27'),
    it('azan', 'masjid', 'Terdengar azan. Apa yang kamu lakukan?', 'Menyimak dan menirukan ucapannya', 'Berteriak lebih keras', 'Kalau mendengar azan, ucapkan seperti ucapan muazin.', 'HR Bukhari 611'),
  ],
  adab: [
    it('kanan', 'makan', 'Makan memakai tangan yang mana?', 'Tangan kanan', 'Tangan kiri', 'Nabi mengajari seorang anak makan dengan tangan kanan.', 'HR Bukhari 5376'),
    it('dekat', 'makan', 'Makan satu piring besar bersama. Ambil yang mana?', 'Yang dekat denganku', 'Yang di depan teman', 'Makanlah yang ada di dekatmu.', 'HR Bukhari 5376'),
    it('tua', 'sapa', 'Bertemu kakek di jalan. Siapa yang memberi salam lebih dulu?', 'Aku yang lebih muda', 'Menunggu kakek menyapa', 'Yang muda memberi salam kepada yang tua.', 'HR Bukhari 6231'),
    it('uap', 'tidur', 'Mengantuk dan ingin menguap. Bagaimana?', 'Menahannya sebisa mungkin', 'Menguap lebar-lebar', 'Kalau ingin menguap, tahanlah semampunya.', 'HR Bukhari 6226'),
    it('jujur', 'gelas', 'Tidak sengaja memecahkan gelas. Apa yang kamu lakukan?', 'Mengaku dengan jujur', 'Menyalahkan adik', 'Kejujuran membawa kepada kebaikan.', 'HR Bukhari 6094'),
    it('ortu', 'sapa', 'Ibu memanggil saat kamu bermain. Bagaimana menjawabnya?', 'Menjawab dengan lembut', 'Berkata "ah, nanti!"', 'Jangan berkata "ah" kepada ayah dan ibu.', 'QS Al-Isra 17:23'),
    it('senyum', 'sapa', 'Bertemu teman di sekolah. Apa yang termasuk sedekah?', 'Tersenyum kepadanya', 'Membuang muka', 'Senyum kepada saudaramu adalah sedekah.', 'HR Tirmidzi 1956'),
    it('duri', 'jalan', 'Ada batu tajam di tengah jalan. Apa yang kamu lakukan?', 'Menyingkirkannya', 'Membiarkannya', 'Menyingkirkan batu dan duri dari jalan adalah sedekah.', 'HR Tirmidzi 1956'),
    it('bantu', 'tolong', 'Temanmu kesulitan membawa buku. Apa yang kamu lakukan?', 'Menolong membawakan', 'Menertawakan', 'Allah menolong orang yang menolong saudaranya.', 'HR Bukhari 2442'),
    it('sakit', 'tidur', 'Temanmu sakit di rumah. Apa yang kamu lakukan?', 'Menjenguknya', 'Melupakannya', 'Nabi menyuruh kita menjenguk orang sakit.', 'HR Bukhari 5649'),
    it('haus', 'hewan', 'Ada hewan kehausan. Apa yang kamu lakukan?', 'Memberinya minum', 'Mengusirnya', 'Allah mengampuni orang yang memberi minum anjing yang kehausan.', 'HR Bukhari 2363'),
    it('tetangga', 'pintu', 'Tetangga sedang istirahat. Bagaimana kamu bermain?', 'Bermain dengan tenang', 'Berteriak di depan rumahnya', 'Jangan mengganggu tetangga.', 'HR Bukhari 6018'),
    it('ejek', 'sapa', 'Teman-teman mengejek seorang anak. Apa yang kamu lakukan?', 'Tidak ikut mengejek', 'Ikut mengejek', 'Allah melarang kita saling mengejek.', 'QS Al-Hujurat 49:11'),
  ],
};
export const LEVELS = [{ id: 'rumah', name: 'Doa di rumah', note: 'Makan, tidur, dan berangkat' }, { id: 'luar', name: 'Doa di luar', note: 'Masjid, belajar, kamar mandi' }, { id: 'salam', name: 'Salam dan ucapan', note: 'Bertemu, bersin, berterima kasih' }, { id: 'adab', name: 'Adab', note: 'Di rumah, di jalan, dengan teman' }];
export const ROUNDS = 6, HOLD = 1.1, SHOW = 8;
export class Garden {
  constructor(lv, { players = 1, seed = 1 } = {}) { this.lv = lv; this.n = players; this.R = makeRng(seed); this.set = shuffle(SOAL[lv.id], this.R).slice(0, ROUNDS).map((q) => this.side(q)); this.k = 0; this.t = 0; this.show = 0; this.age = 0; this.done = false; this.p = Array.from({ length: players }, (_, i) => ({ i, lean: 0, dir: 0, t: 0, free: false, pick: 0, ok: false, score: 0, wrong: 0, plants: [] })); }
  side(q, again = false) { return { ...q, good: this.R() < 0.5 ? -1 : 1, again }; } get q() { return this.set[this.k]; }
  /** acts[i] = { lean: -1..1, pick: -1|1 (tombol/ketuk), next: lanjut } */
  step(dt, acts) {
    const ev = []; if (this.done) return ev; this.t += dt; this.age += dt; this.p.forEach((p) => { p.lean = (acts[p.i] || {}).lean || 0; });
    if (this.show > 0) { this.show -= dt; if (SHOW - this.show > 1.2 && this.p.some((p) => (acts[p.i] || {}).next)) this.show = 0; if (this.show <= 0) { this.show = 0; if (++this.k >= this.set.length) { this.k--; this.done = true; ev.push({ type: 'end' }); } else { this.age = 0; for (const p of this.p) { p.pick = p.t = p.dir = 0; p.free = false; } ev.push({ type: 'ask', q: this.q }); } } return ev; }
    for (const p of this.p) { const a = acts[p.i] || {}; if (p.pick) continue; if (Math.abs(p.lean) < 0.3) p.free = true; const d = p.free && Math.abs(p.lean) > 0.45 ? Math.sign(p.lean) : 0; if (d !== p.dir) { p.dir = d; p.t = 0; if (d) ev.push({ type: 'aim', p }); } else if (d) p.t += dt; const c = a.pick || (p.t >= HOLD ? d : 0); if (c) { p.pick = c; p.t = 0; p.ok = c === this.q.good; ev.push({ type: 'pick', p }); } }
    if (this.p.every((p) => p.pick)) { this.show = SHOW; for (const p of this.p) { if (p.ok) { if (!this.q.again) p.score++; p.plants.push(this.q.again ? 0 : 1); } else p.wrong++; } if (this.n === 1 && !this.p[0].ok) this.set.push(this.side(this.q, true)); ev.push({ type: 'show', q: this.q, ok: this.p.map((p) => p.ok) }); }
    return ev;
  }
  stars() { const f = this.p[0].score; return f >= ROUNDS - 1 ? 3 : f >= ROUNDS - 3 ? 2 : 1; }
}
export class Bot { constructor({ slip = 0.12, seed = 4, wait = 1.6 } = {}) { this.R = makeRng(seed); this.slip = slip; this.k = -1; this.w = wait; this.wait = wait; } step(dt, s, i = 0) { if (this.k !== s.k) { this.k = s.k; this.w = this.wait * (0.8 + this.R() * 0.6); this.d = this.R() < this.slip ? -s.q.good : s.q.good; } this.w -= dt; if (s.show > 0 || s.p[i].pick) return { lean: 0 }; return { lean: this.w > 0 ? 0 : this.d }; } }
