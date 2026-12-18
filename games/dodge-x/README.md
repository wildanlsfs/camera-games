# Hindari X! (dodge-x)

Kamera menampilkan seluruh badan. Tiap babak muncul tanda X; pemain punya waktu mencari posisi aman. Saat waktu habis frame dibekukan dan di-scan: bagian badan yang menyentuh X mengurangi poin. Lolos = lanjut ke babak dengan lebih banyak X. 1 atau 2 pemain (tanpa pembagian layar: pemain boleh di mana saja; tiap pemain punya X berwarna sendiri, biru P1 dan oranye P2). Vanilla JS ES modules, tanpa build, tanpa musik, tampilan 2D Canvas.

## Jalankan
- `npm run build && npm run serve` lalu buka `/dodge-x/`. Tes tanpa kamera: tombol "Coba tanpa kamera" atau `?debug=1`.
- Mode tanpa kamera: boneka digerakkan mouse/sentuh (x = posisi, y atas = tangan naik, y bawah = jongkok) atau keyboard (panah / WASD di 2P; spasi = tangan naik; C = jongkok).
- Hook tes: `window.__injectPose(landmarks | [kiri, kanan])` (33 landmark MediaPipe mentah); dengan `?debug=1` ada `window.__game`. Parameter `?seed=N` (penempatan deterministik), `?speed=N`.

## Tes
- Unit: `node --test test/*.test.js` (hit-test, penempatan X + ruang aman, skor, progresi, mesin fase).
- E2E headless (CDP, chrome-headless-shell cache Playwright): `node test/e2e.mjs` (screenshot di `test/screenshots/`).

## Keputusan aturan (hasil riset singkat)
Riset: game "Hole in the Wall" webcam memakai tumpang-tindih siluet/segmentasi (IoU) atau kemiripan skeleton, dan berakhir setelah 3 kegagalan; tidak ada standar untuk "X". Kami memilih deteksi berbasis skeleton karena ringan dan sama dengan ikut-pose:
- **Hit**: landmark (kepala, bahu, siku, pergelangan, pinggul, lutut, kaki), 4 titik disampel per ruas tulang (lengan, kaki, torso), dan cincin 8 titik di sekitar kepala masuk lingkaran X. Landmark visibilitas < 0.5 diabaikan. Radius sentuh = 85% radius gambar X dikurangi 0.012 tinggi layar (toleransi adil: ujung X yang tipis tidak dihitung).
- **Poin**: mulai 100; tiap X yang tersentuh -10 (sekali per babak); lolos tanpa sentuhan +5. Pemain hilang dari kamera saat scan = dihitung 1 X (-10) agar tidak bisa curang bersembunyi.
- **Game over**: poin 0 ATAU babak 10 selesai (mana lebih dulu). Alasan: poin 0 memberi taruhan nyata, batas 10 babak menjaga sesi singkat untuk anak. 2 pemain: pemain yang poinnya 0 berhenti, game berlanjut; pemenang = poin tertinggi (seri bila sama).
- **Progresi**: X per babak 1P: 2,2,3,3,4,5,6,7,8,9; 2P (per zona): 2,2,2,3,3,3,4,4,5,5. Radius 0.15 turun ke 0.095 tinggi layar. Timer 7 dtk turun linear ke 4 dtk. Peringatan merah + angka besar di 3 dtk terakhir.
- **Ruang aman**: `placeXs` menolak X yang bertumpuk atau yang membuat tidak ada lagi tempat muat badan berdiri (lebar 0.30) atau jongkok (lebar 0.42) di zona pemain; diuji 500 benih.
- **Fase**: intro (pop 1.3 dtk) > hitung mundur > beku + flash + garis scan (1 dtk) > hasil (2.4 dtk; X kena merah retak berkedip, titik sentuh + label bagian tubuh, X aman hijau berpusat centang, konfeti bila lolos) > babak berikut.
- **Kalibrasi**: kepala (hidung) dan pergelangan kaki harus terlihat dan badan tidak terpotong (`calibCheck` ikut-pose + cek kepala), tahan 1.2 dtk. Mode 2 pemain: model `numPoses: 2` + `SlotTracker`/`calibCheck2` dari ikut-pose (penugasan kiri/kanan berdasar posisi x), bukan membelah frame.
- Kode `pose-lib.js`, `cam-light.js`, `players.js` disalin dari ikut-pose (tidak diimpor lintas game). Model MediaPipe dimuat dari CDN (butuh internet saat main dengan kamera).

## Identitas pemain (2P) & tampilan
- Tidak ada batas kiri/kanan. Tiap orang dikenali dari **posisi (diprediksi dari kecepatan), lebar bahu, dan warna baju** (`assignIdentity`/`matchCost` di `players.js`), jadi tidak tertukar walau berpindah atau saling melewati. Tanpa fitur warna (gelap/abu-abu) tetap jatuh ke jarak terdekat seperti sebelumnya.
- Skeleton tidak digambar. Di mode 2P ada penanda kecil bernomor/berwarna di atas kepala. `?skeleton` menampilkan skeleton untuk debugging.
- Batas yang tersisa: dua orang yang berbaju sangat mirip dan bahunya sama lebar, lalu saling bertumpuk di kamera, masih bisa tertukar.
