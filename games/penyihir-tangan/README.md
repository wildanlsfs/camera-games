# Penyihir Tangan

Arena fantasi 3D (pulau melayang, jamur bercahaya, kristal). Lindungi kristal dari monster bayangan. Vanilla JS + Three.js (CDN), MediaPipe Hand Landmarker (2 tangan), tanpa musik, karakter tanpa wajah.

## Kontrol (orang pertama)
- **Tangan 3D low poly menirukan tangan pemain**: 21 sendi dari MediaPipe Hand Landmarker (`handrig.js`); posisi dari frame, kedalaman dari ukuran tangan, bentuk jari dari landmark dunia.
- **Tangan kiri = gerak**: telapak terbuka menghadap kamera = maju, punggung tangan menghadap kamera = mundur (lebih pelan), kepal/menyamping = berhenti (`leftMove`).
- **Kepala = arah pandang** (Face Landmarker, `look.js`): menoleh sedikit = berputar dengan kecepatan sebanding (joystick kepala, tidak perlu berpaling jauh), dongak/tunduk = lihat atas/bawah (dibatasi). Kalibrasi 2 detik menghadap lurus.
- **Tangan kanan = sihir, bukan auto attack**: tahan pose = menyiapkan (efek muncul di tangan), **lepas pose = melepaskan ke arah tangan**:
  - 👌 jempol+telunjuk → 🌀 Wind Cutter (bilah angin melesat)
  - 🤟 jempol+jari tengah & manis → ☀️ Sunstrike (lingkaran penanda di titik yang ditunjuk; tiang cahaya jatuh saat pose dilepas)
  - 🤙 jempol+kelingking → ❄️ Frost Nova (ledakan es di sekeliling, memperlambat)
  - ✊ menggenggam → ⚡ Tombak Petir (lepas pose atau hentakkan tangan untuk melempar)
- Kiri/kanan ditentukan posisi tangan di layar (kamera dicermin), bukan label handedness MediaPipe.
- Tanpa kamera: W/S maju/mundur, mouse menoleh, tahan 1–4 = pose sihir.

## Berkas
- Murni & dites: `poses.js` (pose jari), `handrig.js` (sendi 3D, arah bidik), `look.js` (kepala), `spells.js` (mesin sihir: tahan/lepas, histeresis, mana, jeda), `synth.js` (tangan sintetis untuk tes/demo).
- `main.js`: scene, musuh, proyektil, HUD. `?debug` → `window.__game`. `?lite=1` / TV otomatis: render ringan.
- Tes: `node --test test/*.test.mjs`

## Status
Prototipe. Belum diuji dengan tangan/wajah sungguhan: ambang sentuhan jempol, arah telapak (maju/mundur), kepekaan kepala (`LOOK.dead/full/maxRate`, bisa dibalik dengan `yawFlip`/`pitchFlip`), dan penskalaan tangan 3D (`RIG` di handrig.js) masih tebakan.

## Pembaruan
- **Tempat latihan**: tombol di menu. Sasaran golem diam (tidak menyerang), mana tak habis, nyawa tak berkurang, panel menyorot pose yang sedang terbaca.
- **Tangan kiri tidak terlihat → berhenti** (tidak meluncur terus).
- **Bidikan** diambil dari tangan 3D yang tampil (sumbu telapak + garis pandang mata), jadi cocok dengan apa yang terlihat.
- **Sunstrike** mengikuti arah tangan sebelum dilepas: tangan lebih rendah = titik lebih dekat, lebih tinggi = lebih jauh (maks 30 m); lingkaran di tanah menunjukkan titiknya.
- Satu tangan di dekat tengah layar tidak lagi tertukar kiri/kanan.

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
- **Shading**: langit bergradasi + kabut sewarna cakrawala, matahari hangat + isi dingin dari sisi lawan, tanah berwarna per-vertex (variasi rumput), bayangan kontak lembut (satu InstancedMesh) menggantikan bayangan real-time yang mahal.
- Ukur: `?debug` lalu `__game.renderer.info.render.calls`.

## Pukulan, Bola Elemen, dan Cleave
- **Pukulan:** kepalan tangan kanan diayun cepat ke depan ke golem dalam jangkauan ±2,4 m = pukulan (tanpa mana, damage kecil, golem terdorong dan serangannya yang sedang menumpuk terganggu, jeda 0,45 dtk). Kepalan yang lambat tetap mengisi Tombak Petir; mengayun membatalkan charge tombak.
- **Bola Elemen:** telapak kanan terbuka menghadap ATAS memunculkan bola (mulai dari api). Goyangkan tangan = ganti api → petir → air. Kepal = kunci. Ayunkan seperti melempar = bola terbang ke arah bidikan. Mana dipakai saat dilempar, jadi membatalkan tidak rugi.
  - 🔥 api: ledakan area + terbakar 3 dtk · 🌩️ petir: kena satu musuh lalu melompat ke hingga 3 musuh terdekat · 💧 air: dorong, memperlambat, memadamkan api.
- **Cleave:** telunjuk ke atas membekukan dunia (jam dunia `G.wt` berhenti, `G.t` jalan terus untuk input dan UI). Selama beku hanya Cleave yang dibaca. Pinch jempol+telunjuk menaruh pangkal garis, geser menentukan panjang (maks 2,2 satuan layar), lepas pinch = tebasan. Bidang potong = bidang dari mata lewat garis di layar. Golem kecil terbelah dua (belahan dipotong bidang dengan clipping), golem besar kena damage 10. Batal bila: 4 dtk habis, tangan hilang 0,6 dtk, atau dikepal 0,5 dtk. Mana 20 ditarik saat tebasan jadi.
- Mode tanpa kamera: tombol 5 = telunjuk (Cleave; mouse = titik pinch, klik = pinch), 6 = telapak ke atas, F = kepal, Space = ayun.
- Murni & tertes: `moves.js` (pukulan, goyangan, mesin bola), `cleave.js` (mesin Cleave + geometri garis), `poses.js` (`point`, `isPinch`, `isPalmUp`).
- Ambang yang perlu dituning dengan kamera asli: `MOVES.punchSpeed` / `throwSpeed` (kecepatan ayun), `createShake({amp})`, ambang telapak-ke-atas di `isPalmUp` (0,6 masuk / 0,45 tahan).
- Perbaikan sampingan: cap waktu input tangan memakai satu jam (`G.t`); sebelumnya `performance.now` dibanding `G.t` sehingga tangan hilang tidak dianggap hilang.

### Penyesuaian setelah telaah langkah demi langkah
- Ambang ayunan turun dari 2,3/2,2 ke 1,2 dan sumbu depan-belakang diberi bobot 1,6 (`MOVES.fwWeight`), karena gerak ke kamera hanya terbaca lewat berubahnya ukuran tangan. Terukur dengan tangan sintetis: lempar biasa ±1,3, tinju sedang ±1,2, tangan diam dengan getar landmark ±0,08.
- Kunci kepalan sisa (`createFistLatch`): setelah lempar bola atau pukulan, kepalan yang masih tertutup tidak memulai Tombak Petir sampai tangan dibuka sekali.
- Titik pinch Cleave diambil dari ujung jempol-telunjuk pada tangan 3D yang tampil, diproyeksikan ke layar (sebelumnya posisi mentah di gambar kamera, melenceng ±13–15% lebar layar).
- Bola elemen baru batal setelah telapak hilang 0,7 dtk (sebelumnya 0,4) supaya telapak yang sesaat miring saat digoyang tidak membatalkan.
- Panel latihan menampilkan diagnostik: pose terbaca, skor telapak ke atas (masuk ≥ 0,60), kecepatan tangan dan puncaknya, ambang lempar/pukul, status bola dan kunci kepalan.
