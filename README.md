# Ikut Pose!

Game webcam: tirukan pose (karakter blok tanpa wajah) di layar, tahan 0,6 detik, pose terkunci. Tanpa musik, hanya efek suara pelan (tombol bisu). Canvas 2D + MediaPipe Pose, tanpa build.

## Jalankan
    python3 -m http.server 8830     # lalu buka http://localhost:8830/
    npm test                        # tes unit pencocokan pose (node --test)

Kamera butuh localhost atau https. Mode "Coba tanpa kamera" memakai tombol Lewati / spasi. Tambahkan `?debug` untuk hook `window.__game` (state, pose, `injectPose(landmarks)`, `start()`, `skip()`).

## Aturan
10 pose per ronde, level naik tiap ronde, nyawa 3 (mode Senam: tanpa nyawa dan tanpa batas waktu). Skor = (100 + bonus sisa waktu) x combo (1..5). Rekor di localStorage `ikutpose:best`.

## Pustaka pose (25)
Level 1 (lengan): Tangan di atas, Huruf T, Tangan di pinggang, Angkat tangan kiri, Angkat tangan kanan, Peluk badanmu, Rentangkan tangan kiri, Rentangkan tangan kanan, Tangan serong ke bawah.
Level 2 (lengan + badan): Condong kiri, Condong kanan, Kiri atas kanan bawah, Kiri bawah kanan atas, Huruf Y, Tangan di dada, Tangan di kepala, Kiri atas kanan lurus.
Level 3 (kaki): Bangau kiri, Bangau kanan, Kuda-kuda lebar, Jongkok, Bintang, Pesawat terbang, Pohon kiri, Pohon kanan.

Pose didefinisikan sebagai sudut segmen (`pose-lib.js`), bukan piksel, jadi tidak tergantung jarak atau tinggi pemain.

## Tampilan
Video kamera pemain (cermin, sedikit diredupkan, tetap mentah) memenuhi layar; kerangka pemain di atasnya; target = karakter blok tanpa wajah transparan dengan lingkaran/panah petunjuk. Cincin Tahan, hitung 3-2-1, efek terkunci/gagal, bintang 1-3 per ronde. Galeri semua pose: `?debug&gallery=0` (0..2, atau panah kiri/kanan).
