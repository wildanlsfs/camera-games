# Penyihir Tangan

Arena fantasi 3D (pulau melayang, jamur bercahaya, kristal). Lindungi kristal dari monster bayangan. Vanilla JS + Three.js (CDN), MediaPipe Hand Landmarker (2 tangan), tanpa musik, karakter tanpa wajah.

## Kontrol
- **Tangan kiri = joystick**: titik netral = posisi telapak saat tangan muncul. Geser atas/bawah = maju/mundur, kiri/kanan = ke samping, diam = berhenti (`createStick`).
- **Tangan kanan = sihir + bidik** (telapak = titik bidik, bantuan bidik mengunci musuh terdekat):
  - ☝️ tunjuk → 🔥 Bola Api (beruntun)
  - ✌️ dua jari → ❄️ Tombak Es (menembus, memperlambat)
  - ✊ kepal ditahan 0,4 dtk lalu ✋ buka → ⚡ Petir (semua musuh)
  - ✋ telapak terbuka ditahan → 🛡️ Perisai (menguras mana)
- Kiri/kanan ditentukan posisi tangan di layar (kamera dicermin), bukan label handedness MediaPipe.
- Tanpa kamera: WASD/panah, mouse bidik, klik = api, 2 = es, 3 = petir, Spasi = perisai.

## Berkas
- `gesture.js` (murni, dites): bentuk tangan, pembagian tangan, joystick, mesin sihir (anti kedip 3 frame, jeda, mana).
- `main.js`: scene, musuh, proyektil, HUD. `?debug` → `window.__game`. `?lite=1` / TV otomatis: render ringan.
- Tes: `node --test test/*.test.mjs`

## Status
Prototipe cepat. Belum diuji dengan tangan sungguhan: ambang bentuk tangan & joystick (zona mati 3,5%, penuh 12%) masih tebakan.
