# Penyihir Tangan

Game penyihir orang pertama, low poly. Tahan padang dari golem selama 10 gelombang (Raja Golem di gelombang terakhir), lalu boleh lanjut tanpa akhir. Vanilla JS + Three.js (CDN), MediaPipe Hand + Face Landmarker, tanpa musik, karakter tanpa wajah.

## Alur main
Menu → kalibrasi (kamera) → pelajaran singkat untuk sihir yang baru terbuka → siap → bertarung → gelombang selesai → pilih 1 dari 3 berkah → gelombang berikutnya. Sihir terbuka bertahap di gelombang 1–6 (`waves.js`: `MOVES_INFO`).
- **Musuh**: golem, Kerikil (kecil, cepat), Pelontar (batu lemparannya bisa ditembak), Golem Kristal (besar), Raja Golem. Lingkaran merah = tempat bantingan; mundur untuk menghindar.
- **Reaksi**: basah + petir = KONDUKSI (×1,6); beku/lambat + tombak/pukulan/tebasan = PECAH (×1,5).
- **Skor**: beruntun sampai ×5, nilai akhir S–D dari ketepatan, luka, dan waktu.
- **Mode kamera sedikit lebih sabar**: musuh 15% lebih pelan, luka 20% lebih kecil, jeda muncul 30% lebih panjang.
- Jeda otomatis bila tab disembunyikan atau pemain keluar dari pandangan kamera lebih dari 3 detik.

## Kontrol kamera
- **Kiri**: telapak ke kamera = maju, punggung tangan = mundur, kepal = berhenti. **Kepala** menoleh = berputar.
- **Kanan**: 👌 Wind Cutter · ✊ tahan lalu buka = Tombak Petir · ✊ ayun ke depan = pukulan · telapak ke atas = Bola Elemen (miringkan telapak = ganti, telapak ke depan = tembak, bidik otomatis) · jempol+kelingking = Frost Nova · jempol+tengah+manis = Sunstrike · telunjuk ke atas = Cleave.
- **Menu**: gerakkan tangan kanan, tahan di tombol. Kursor menempel ke tombol terdekat.

## Tanpa kamera
WASD + mouse, klik/tahan 1–6 = sihir, Spasi = pukul, Q = ganti elemen, Enter = lewati pelajaran, Esc/P = jeda. Di HP: tongkat kiri, geser kanan untuk menoleh, ketuk slot sihir.

## Berkas
- Murni & dites: `poses.js`, `handrig.js`, `look.js`, `spells.js`, `moves.js`, `cleave.js`, `waves.js`, `golem-anim.js`, `vfx-core.js`, `synth.js` (tangan sintetis).
- `main.js` (alur, musuh, sihir), `world.js` (padang, langit, waktu hari), `hud.js`, `audio.js` (efek suara sintetis), `golem.js`, `vfx.js`.
- `?debug` → `window.__game` (termasuk `bot(true)` dan `step(now)` untuk simulasi tanpa menggambar). Tes: `node --test test/*.test.mjs`

## Status
Jalur kamera diuji dengan tangan sintetis bergetar, belum dengan tangan sungguhan sejak perombakan ini. Yang paling mungkin perlu disetel: `MOVES.punchSpeed`/`throwSpeed`, `createShake`, `LOOK`.

## Golem berkerangka
`golem.js` (model + rig: pinggul, pinggang, leher, bahu, siku, paha, lutut) dan `golem-anim.js` (pose sebagai fungsi murni dari waktu, dites di `test/golem.test.mjs`).
Aksi bertahap: muncul dari tanah → jalan berat → **serangan banting**: antisipasi (lengan ditarik, jongkok) → penumpukan lambat (lengan naik, kristal inti makin terang) → banting sangat cepat → dampak (retakan cincin + guncangan) → follow-through → pulih. Plus kena pukul (tersentak), mati (huyung → rebah → tenggelam jadi puing). Serangan yang melambat oleh Frost Nova ikut melambat.
Acuan bentuk: golem batu low poly di itch.io/Sketchfab (bahu & kepalan besar, kepala kecil, kristal menyala). Hanya dilihat, tidak disalin.

## Efek sihir (VFX)
`vfx-core.js` (murni, dites di `test/vfx.test.mjs`): ring buffer trail ber-cap-waktu, pita menghadap kamera (`cross(arah, ke-kamera)`), kurva umur (lebar `(1-u)^.8`, alpha `(1-u)^1.6`), pool partikel swap-remove, laju lahir tetap, tahap charge. `vfx.js`: satu `THREE.Points` aditif (1 draw call), pita trail, dan objek sihir.
Tahap tiap sihir: **charge** (partikel tersedot ke telapak, makin deras; denyut + kilat kecil saat cukup untuk dilepas) → **release** (bara keluar dari tangan) → **proyektil** (inti bercahaya + pita trail + partikel jejak) → **dampak berpasangan** (kilat putih singkat, cincin, serpihan).
Objek: Wind Cutter = bilah sabit tiga lapis + tiga pita; Tombak Petir = batang inti, ujung berkilau, tiga cincin berputar, kilat zigzag acak; Sunstrike = penanda tanah (cincin ganda berputar berlawanan + rune) dan tiang tiga lapis; Frost Nova = tiga cincin es + 14 kristal yang tumbuh.

## Performa & shading
- **Instancing per sektor**: pohon/batu/kristal dibagi 12 irisan sudut; tiap jenis benda di sektor = 1 draw call, dan sektor di luar pandangan dilewati *frustum culling*. Awan, tulang & sendi tangan juga di-instance.
- **Culling golem**: golem di luar pandangan tidak digambar dan rig-nya tidak dianimasikan (logika gerak tetap jalan).
- **Tanpa lampu dinamis**: cahaya inti golem = sprite aditif, bukan `PointLight` (tiap lampu menambah biaya shading ke semua objek).
- **Shading**: kubah langit bergradasi + kabut sewarna cakrawala, empat waktu hari, tanah berwarna per-vertex, bayangan kontak lembut.
- **Resolusi adaptif**: rasio piksel turun sendiri bila FPS rendah.
- Ukur: `?debug` lalu `__game.renderer.info.render.calls`.

## Pukulan, Bola Elemen, dan Cleave
- **Pukulan:** kepalan tangan kanan diayun cepat ke depan ke golem dalam jangkauan ±2,4 m = pukulan (tanpa mana, damage kecil, golem terdorong dan serangannya yang sedang menumpuk terganggu, jeda 0,45 dtk). Kepalan yang lambat tetap mengisi Tombak Petir; mengayun membatalkan charge tombak.
- **Bola Elemen:** telapak kanan terbuka menghadap ATAS memunculkan bola (mulai dari api). Goyangkan tangan = ganti api → petir → air. Kepal = kunci. Ayunkan seperti melempar = bola terbang ke arah bidikan. Mana dipakai saat dilempar, jadi membatalkan tidak rugi.
  - 🔥 api: ledakan area + terbakar 3 dtk · 🌩️ petir: kena satu musuh lalu melompat ke hingga 3 musuh terdekat · 💧 air: dorong, memperlambat, memadamkan api.
- **Cleave:** telunjuk ke atas membekukan dunia (jam dunia `G.wt` berhenti, `G.t` jalan terus untuk input dan UI). Selama beku hanya Cleave yang dibaca. Pinch jempol+telunjuk menaruh pangkal garis, geser menentukan panjang (maks 2,2 satuan layar), lepas pinch = tebasan. Bidang potong = bidang dari mata lewat garis di layar. Golem kecil terbelah dua (belahan dipotong bidang dengan clipping), golem besar kena damage 10. Batal bila: 4 dtk habis, tangan hilang 0,6 dtk, atau dikepal 0,5 dtk. Mana 20 ditarik saat tebasan jadi.
- Murni & tertes: `moves.js` (pukulan, goyangan, mesin bola), `cleave.js` (mesin Cleave + geometri garis), `poses.js` (`point`, `isPinch`, `isPalmUp`).
- Ambang yang perlu dituning dengan kamera asli: `MOVES.punchSpeed` / `throwSpeed` (kecepatan ayun), `createShake({amp})`, ambang telapak-ke-atas di `isPalmUp` (0,6 masuk / 0,45 tahan).
- Perbaikan sampingan: cap waktu input tangan memakai satu jam (`G.t`); sebelumnya `performance.now` dibanding `G.t` sehingga tangan hilang tidak dianggap hilang.

### Penyesuaian setelah telaah langkah demi langkah
- Ambang ayunan turun dari 2,3/2,2 ke 1,2 dan sumbu depan-belakang diberi bobot 1,6 (`MOVES.fwWeight`), karena gerak ke kamera hanya terbaca lewat berubahnya ukuran tangan. Terukur dengan tangan sintetis: lempar biasa ±1,3, tinju sedang ±1,2, tangan diam dengan getar landmark ±0,08.
- Kunci kepalan sisa (`createFistLatch`): setelah lempar bola atau pukulan, kepalan yang masih tertutup tidak memulai Tombak Petir sampai tangan dibuka sekali.
- Titik pinch Cleave diambil dari ujung jempol-telunjuk pada tangan 3D yang tampil, diproyeksikan ke layar (sebelumnya posisi mentah di gambar kamera, melenceng ±13–15% lebar layar).
- Bola elemen baru batal setelah telapak hilang 0,7 dtk (sebelumnya 0,4) supaya telapak yang sesaat miring saat digoyang tidak membatalkan.
- Panel latihan menampilkan diagnostik: pose terbaca, skor telapak ke atas (masuk ≥ 0,60), kecepatan tangan dan puncaknya, ambang lempar/pukul, status bola dan kunci kepalan.
