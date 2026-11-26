# Ikut Pose: Tembus Dinding!

Game webcam untuk 1 atau 2 pemain (satu kamera). Sebuah dinding berwarna datang dari kejauhan dengan lubang berbentuk siluet pose. Bentuk lubangnya dengan badanmu sebelum dinding sampai: cocok = dinding pecah, tidak cocok = dinding menabrak dan kamu kehilangan 1 nyawa. Karakter blok tanpa wajah, tanpa musik (hanya efek suara pelan, ada tombol bisu). Canvas 2D + MediaPipe Pose, tanpa build.

## Jalankan
    python3 -m http.server 8830     # lalu buka http://localhost:8830/
    npm test                        # tes unit (node --test)

Kamera butuh localhost atau https. Tambahkan `?debug` untuk `window.__game` (state, skor tiap pemain, nyawa, `holePoses`, `injectPose(landmarks | [kiri, kanan])`, `skipWall()`, `failWall()`, `nearWall(detik)`, `start(variant, nPemain, level)`, `calib(n)`); `?debug&gallery=0` (0..2) menampilkan galeri pose.

## Cara main
- **Main 1 pemain**: berdiri sampai seluruh badan terlihat (kalibrasi), hitung mundur 3-2-1, lalu 10 dinding per level. Penilaian dilakukan tepat saat dinding sampai, memakai skor kemiripan terbaik di 0,25 detik terakhir (ramah). Kerangka tipis di badanmu hijau bila cocok, oranye bila belum; tepi lubang ikut berubah hijau.
- **Main berdua** (co-op): berdiri berdampingan, kiri = P1, kanan = P2. Layar terbagi dua zona dan dinding punya dua lubang (pose bisa sama atau berbeda). Nyawa dan combo bersama. Kedua cocok = dinding pecah penuh + bonus kompak. Hanya satu cocok = yang cocok tetap dapat skor dasar, combo reset, **1 nyawa hilang** (satu nyawa saja walau keduanya gagal). Skor P1 dan P2 dicatat terpisah, bintang kompak di akhir. Bila hanya 1 orang terlihat, game berhenti sebentar dengan petunjuk "Butuh 2 orang: berdiri berdampingan" tanpa kehilangan nyawa.
- **Senam santai**: tanpa nyawa, dinding lambat, toleransi lebih longgar.
- **Coba tanpa kamera**: sentuh layar / spasi / tombol "Cocok!" untuk menyimulasikan pose cocok (untuk tes).

## Skor dan level
Skor dasar 100 (+50 Sempurna bila kemiripan >= 88, +30 bonus cepat bila pose sudah benar jauh sebelum dinding sampai) x combo (1..5); 2P menambah bonus kompak. Level naik: dinding makin cepat (4 dtk turun sampai 1,7 dtk), level 1 pose lengan, level 2 + badan miring, level 3 + kaki, dari level 3 muncul "dinding ganda" (dua pose berurutan cepat). Bintang 1-3 dari dinding yang tembus. Rekor di localStorage: `ikutpose:best` (1P) dan `ikutpose:best2p` (2P).

## Struktur
`wall-logic.js` (penilaian, co-op, level, perspektif), `players.js` (penugasan kiri/kanan stabil, kalibrasi 2 orang), `pose-lib.js` (25 pose, pencocokan, cermin), `figure.js` (karakter blok + siluet lubang), `cam-light.js`, `audio.js`, `main.js`. Input pose 2P di-downscale ke 480 px (1P 320 px), `numPoses` 2.

## Pustaka pose (25)
Level 1 (lengan): Tangan di atas, Huruf T, Tangan di pinggang, Angkat tangan kiri, Angkat tangan kanan, Peluk badanmu, Rentangkan tangan kiri, Rentangkan tangan kanan, Tangan serong ke bawah.
Level 2 (lengan + badan): Condong kiri, Condong kanan, Kiri atas kanan bawah, Kiri bawah kanan atas, Huruf Y, Tangan di dada, Tangan di kepala, Kiri atas kanan lurus.
Level 3 (kaki): Bangau kiri, Bangau kanan, Kuda-kuda lebar, Jongkok, Bintang, Pesawat terbang, Pohon kiri, Pohon kanan.
