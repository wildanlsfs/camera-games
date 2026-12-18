# Tenis Gerak

Game tenis 3D ramah anak. Badan menggerakkan karakter, ayunan tangan memukul bola. Vanilla JS ES modules, tanpa build, Three.js lokal di `vendor/` (tanpa CDN untuk game; hanya model pose MediaPipe diambil dari CDN saat mode kamera, sama seperti game lain).

## Keputusan desain
- Kamera siaran di belakang sisi pemain (fov 52, y 6.6, z 17.4); seluruh lapangan terbaca. Set pendek: pertama ke 3 game, skor 0-15-30-40-deuce-adv, +-3-5 menit.
- Gerak kiri-kanan: pusat bahu/pinggul di frame (dicerminkan) -> posisi lapangan, zona mati 2.5%, EMA tau 90 ms, +-20% frame = lebar lapangan penuh (dulu 26%: terlalu jauh melangkah di ruang tamu). **Bantuan gerak** (1 pemain): saat bola lawan datang, karakter ditarik 50% ke titik jatuh bola (`assistX`), jadi tidak perlu melangkah presisi.
- TV / `?lite=1`: tanpa antialias, piksel 1x. Model pose: GPU, otomatis CPU bila gagal; numPoses 1 (2 hanya di mode 2 pemain). Ayunan diabaikan bila pergelangan tangan tidak terlihat.
- Maju-mundur: skala lebar bahu (bahu melebar = mendekat net, zona mati 10%). Dipilih karena condong badan bergoyang +-3 derajat di MediaPipe dan bentrok dengan ayunan.
- Ayunan: kecepatan pergelangan relatif bahu, dinormalkan lebar bahu (ambang 3.6 lebar-bahu/detik, penuh pada 11). Arah ke sisi non-dominan = forehand, sebaliknya backhand. Kekuatan dari kecepatan; arah bidikan dari arah ayunan + posisi karakter.
- Ramah anak: jangkauan raket 2.3 m (`TUNE.reachH` di `js/match.js`), ayunan yang terlalu cepat ditahan 0.4 detik dan otomatis memukul begitu bola masuk jangkauan, karakter auto-menghadap bola, error bidikan kecil.
- Lawan AI: Mudah / Sedang / Susah (`js/ai.js`): kecepatan, jeda reaksi, ketelitian, kekuatan.
- Tanpa kamera: panah/A-D gerak (W/S maju-mundur), Spasi ayun (Shift = kuat; arah kiri/kanan + Spasi = bidik); mouse/sentuh: geser untuk bergerak, lepas/flick untuk ayun. 2 pemain: keyboard (pemain 1 = A/D/W/S + Spasi, pemain 2 = panah + Enter) atau satu kamera dengan dua orang: orang di sisi kiri layar (cermin) mengendalikan biru, sisi kanan oranye; garis pemisah tengah dan dua PiP.
- `?debug=1`, `?seed=N`, `?autostart=1&level=mudah|sedang|susah`, `?manual=1` (sim manual). Hook: `window.__injectPose({cx,sx,sy,sw,wx,wy})`, `window.__injectLandmarks(lm)`, `window.__tg` (`step`, `swing`, `match`, `startMatch`).

## Berkas
- Murni (dites node): `physics.js`, `scoring.js`, `motion.js`, `ai.js`, `match.js`.
- Render: `court.js`, `character.js`, `racket.js`, `ball-view.js`, `fx.js`, `hud.js`, `main.js`, `audio.js` (efek suara sintetis, tanpa musik).
- Pembersihan: jejak bola dibersihkan di luar reli. Karakter (`character.js`) ditulis Claude karena kuota AGY habis; court/hud/racket/ball-view/fx dari AGY dan sudah direview.
- Alat: `tools/e2e-2p.mjs`, `tools/shots-all.sh`, `tools/bot-sim.mjs` (simulasi bot), `tools/e2e.mjs` (e2e headless, perlu server di :8851), `tools/shot.mjs`.
- Tes: `node --test test/*.test.mjs`
