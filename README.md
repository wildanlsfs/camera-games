# Camera Games 🎮📷

Monorepo lokal untuk seluruh game berbasis webcam, pelacakan pose (*pose tracking*), dan gerakan tubuh (*motion-controlled*) karya Wildan Lutfi. Dilengkapi dengan satu halaman portal utama serta sistem *unified build* yang menghasilkan setiap game di bawah sub-path masing-masing.

Semua data dan repositori berjalan secara **LOKAL** tanpa *remote* / *push*.

---

## 📁 Struktur Monorepo

```text
camera-games/
├── .github/
│   └── workflows/
│       └── ci.yml             # Workflow CI (build + test saja, tanpa deploy)
├── games/                     # Seluruh game monorepo (riwayat git dipertahankan via subtree)
│   ├── birds/                 # AeroWing 3D (Vite 8 + TypeScript + Three.js)
│   ├── bolu-lari/             # Bolu Lari! (Vanilla JS ES modules, tanpa build)
│   ├── ikut-pose/             # Ikut Pose: Tembus Dinding! (Vanilla JS Canvas 2D)
│   ├── jagoan-kotak/          # Jagoan Kotak (Vanilla JS 3D balok)
│   ├── kart-race-turbo/       # Kart Race Turbo (Vanilla JS 3D arcade gokart)
│   └── tebas-buah/            # Tebas Buah! (Vanilla JS Three.js 0.160)
├── portal/                    # Halaman menu utama portal
│   ├── index.html             # Menu portal kartu interaktif ramah mobile
│   └── style.css              # Tampilan portal cerah & responsif
├── scripts/
│   ├── build.mjs              # Skrip build monorepo (output ke dist/)
│   └── test.mjs               # Test runner gabungan seluruh game
├── games.json                 # Sumber data utama daftar game (data-driven)
├── package.json               # Konfigurasi skrip root (build, test, serve)
└── README.md                  # Dokumentasi monorepo
```

---

## 🚀 Cara Menambah Game Baru (Langkah demi Langkah)

Sistem dirancang sepenuhnya *data-driven*. Untuk menambahkan game ke-7 (atau seterusnya):

1. **Buat Folder Game Baru di Bawah `games/<nama-game>/`:**
   - Salin sumber game Anda ke `games/<nama-game>/`.
   - Pastikan tidak menyertakan `node_modules/`, `dist/`, `.git/`, atau `bun.lock`.
   - Jika game memiliki build system sendiri (seperti Vite/Webpack), pastikan konfigurasi base path-nya mendukung variabel lingkungan (misalnya `process.env.VITE_BASE || '/<nama-game>/'`) dan memiliki skrip `"build"` di `package.json`.
   - Jika berupa *plain JS* statis, cukup pastikan file `index.html` berada di root folder game tersebut.

2. **Tambahkan Satu Entri ke `games.json`:**
   Buka `games.json` di root repositori dan tambahkan objek baru ke dalam array:
   ```json
   {
     "name": "nama-game-baru",
     "title": "Judul Game",
     "description": "Deskripsi singkat satu kalimat yang akurat mengenai gameplay dan kontrol.",
     "players": "1 Pemain",
     "camera": "Ya (Webcam)",
     "path": "./nama-game-baru/"
   }
   ```

3. **Jalankan Build & Uji:**
   ```bash
   npm run build
   npm run serve
   ```
   Skrip build akan otomatis mendeteksi folder baru, membangun/menyalinnya ke `dist/<nama-game-baru>/`, menampilkan ukuran MB, dan portal menu akan langsung menampilkan kartu game tersebut.

---

## 🛠️ Cara Build & Menjalankan (Serve)

### 1. Build Seluruh Game ke `dist/`
```bash
npm run build
```
Skrip ini akan:
- Memvalidasi keberadaan setiap folder game yang terdaftar di `games.json` (akan langsung gagal/error jika folder tidak ada).
- Membersihkan dan menyiapkan folder `dist/`.
- Membangun portal di `dist/index.html`.
- Mengompilasi game yang memiliki build (misalnya `birds` menggunakan `VITE_BASE=/birds/`).
- Menyalin game statis plain JS ke `dist/<name>/`.
- Menghitung dan mencetak ukuran MB setiap game beserta total ukuran `dist/`.
- Memberikan peringatan jika ada game melebihi 8 MB atau total melebihi 300 MB.

### 2. Jalankan Server Lokal
```bash
npm run serve
```
Perintah ini akan menjalankan server HTTP lokal pada port **8840**:
- Portal Utama : `http://localhost:8840/`
- AeroWing 3D  : `http://localhost:8840/birds/`
- Bolu Lari    : `http://localhost:8840/bolu-lari/`
- Tebas Buah   : `http://localhost:8840/tebas-buah/`
- Tenis Gerak  : `http://localhost:8840/tenis-gerak/`
- Jagoan Kotak : `http://localhost:8840/jagoan-kotak/`
- Kart Race    : `http://localhost:8840/kart-race-turbo/`
- Ikut Pose    : `http://localhost:8840/ikut-pose/`
- Hindari X!   : `http://localhost:8840/dodge-x/`
- Panjat Tebing: `http://localhost:8840/panjat-tebing/`
- Arung Jeram: `http://localhost:8840/arung-jeram/`
- Jelajah Langit: `http://localhost:8840/jelajah-langit/`
- Lompat Angka: `http://localhost:8840/lompat-angka/`
- Tangkap Hijaiyah: `http://localhost:8840/tangkap-hijaiyah/`
- Pasar Buah: `http://localhost:8840/pasar-buah/`
- Kebun Kebaikan: `http://localhost:8840/kebun-kebaikan/`
- Bagi Sedekah: `http://localhost:8840/bagi-sedekah/`
- Papan Selancar: `http://localhost:8840/papan-selancar/`
- Aduan Layangan: `http://localhost:8840/layang-layang/`
- Pemadam Api: `http://localhost:8840/pemadam-api/`
- Matras Terbang: `http://localhost:8840/matras-terbang/`

### 3. Menjalankan Tes Unit
```bash
npm test
```
Perintah ini akan menjalankan seluruh rangkaian pengujian dari masing-masing game:
- `ikut-pose`: `node --test test/*.test.js`
- `dodge-x`: `node --test test/*.test.js`
- `panjat-tebing`: `node --test test/*.test.js`
- `arung-jeram`: `node --test test/*.test.js`
- `jelajah-langit`: `node --test test/*.test.js`
- `lompat-angka`: `node --test test/*.test.js`
- `tangkap-hijaiyah`: `node --test test/*.test.js`
- `pasar-buah`: `node --test test/*.test.js`
- `kebun-kebaikan`: `node --test test/*.test.js`
- `bagi-sedekah`: `node --test test/*.test.js`
- `papan-selancar`: `node --test test/*.test.js`
- `layang-layang`: `node --test test/*.test.js`
- `pemadam-api`: `node --test test/*.test.js`
- `matras-terbang`: `node --test test/*.test.js`
- `kart-race-turbo`: `node --test tests/*.test.mjs` *(catatan: 2 tes balance diketahui merah dari kode asal dan tidak diubah/dilonggarkan)*.

---

## 🌐 Batasan GitHub Pages

Bila suatu saat repositori ini atau `dist/` dipublikasikan ke GitHub Pages:
- **Batas Ukuran Situs:** Maksimal **1 GB**.
- **Batas Bandwidth:** Kuota lunak (*soft limit*) **100 GB per bulan**.
- **Batas File Tunggal:** Maksimal **100 MB** per file.
- **Ambang Peringatan Build:** Skrip `build.mjs` disetel untuk memperingatkan jika sebuah game melebihi **8 MB** atau total situs melebihi **300 MB** agar konsumsi kuota bandwidth pengunjung tetap hemat dan waktu unduh cepat.

---

## 🔮 Rencana: Paket Bersama `cam-core`

Saat ini, modul inisialisasi kamera dan pengoptimalan pencahayaan rendah (`cam-light.js`) diduplikasi di 6 game yang berbeda. Untuk saat ini **belum dilakukan refactor** agar integritas masing-masing game terjaga.

Berikut adalah tabel audit perbandingan file `cam-light` di keenam game:

| Game | Lokasi File | Ukuran (Bytes) | SHA-256 Hash | Status Kesamaan |
|---|---|---|---|---|
| `bolu-lari` | `games/bolu-lari/cam-light.js` | 4.196 B | `66fbd1c9fd5037c22c6494325f5b6dc1ce95416db5edce729bb6d96687ea7e33` | **Identik (100% Cocok)** |
| `tebas-buah` | `games/tebas-buah/js/cam-light.js` | 4.196 B | `66fbd1c9fd5037c22c6494325f5b6dc1ce95416db5edce729bb6d96687ea7e33` | **Identik (100% Cocok)** |
| `jagoan-kotak` | `games/jagoan-kotak/js/cam-light.js` | 4.196 B | `66fbd1c9fd5037c22c6494325f5b6dc1ce95416db5edce729bb6d96687ea7e33` | **Identik (100% Cocok)** |
| `kart-race-turbo` | `games/kart-race-turbo/js/cam-light.js` | 4.196 B | `66fbd1c9fd5037c22c6494325f5b6dc1ce95416db5edce729bb6d96687ea7e33` | **Identik (100% Cocok)** |
| `ikut-pose` | `games/ikut-pose/cam-light.js` | 4.196 B | `66fbd1c9fd5037c22c6494325f5b6dc1ce95416db5edce729bb6d96687ea7e33` | **Identik (100% Cocok)** |
| `birds` | `games/birds/src/systems/CamLight.ts` | 4.559 B | `cecc3403f9f7764791b133a36f3aa531dbdae4a20830b625e0ac328fa470d081` | Porting TypeScript dari logika yang sama |

**Kesimpulan:**
Kelima file JavaScript memiliki ukuran byte dan nilai *hash* SHA-256 yang **persis sama**, sementara versi pada `birds` adalah varian implementasi TypeScript dengan logika kerja yang sepadan. Di masa mendatang, modul ini dapat diekstrak menjadi satu paket internal/workspace `packages/cam-core` yang diimpor bersama oleh seluruh game.
