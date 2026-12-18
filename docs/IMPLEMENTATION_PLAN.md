# Implementation Plan
## Flood Intelligence Platform — Kabupaten Banjarnegara

### 1. Ringkasan Strategi Pengembangan
Pembangunan sistem dilakukan menggunakan pendekatan **Vertical Slice** (membangun alur utuh dari data hingga tampilan peta untuk fitur inti terlebih dahulu) dengan arsitektur *zero-billing* (OpenFreeMap + PMTiles + SQLite/SpatiaLite).

### 2. Struktur Direktori Proyek
```text
flood-intelligence-bna/
├── docs/
│   ├── DATABASE_DESIGN.md
│   ├── DATA_REQUIREMENTS.md
│   └── IMPLEMENTATION_PLAN.md
├── notebooks/
│   ├── 01_gee_export_banjarnegara.ipynb
│   └── 02_build_sqlite_and_tiles.py
├── data/
│   ├── sqlite/
│   │   └── flood_banjarnegara.db
│   └── raw/
├── apps/
│   └── web/                         # Aplikasi Next.js (TypeScript)
│       ├── public/
│       │   └── tiles/               # File .pmtiles dan folder raster tiles
│       └── src/
│           ├── app/
│           │   ├── map/page.tsx
│           │   └── api/
│           │       ├── search/route.ts
│           │       ├── inspect/route.ts
│           │       └── ews/route.ts
│           ├── components/map/
│           │   ├── map-canvas.tsx
│           │   ├── layer-panel.tsx
│           │   └── metadata-panel.tsx
│           └── lib/
│               └── db.ts            # Koneksi better-sqlite3 + mod_spatialite
└── PRD.md
```

## Tahapan Implementasi
### Phase 0: Penyiapan Repositori & Database SQLite (Hari 1)
**Target:** Struktur proyek siap dan database SQLite + SpatiaLite terinisialisasi.

**Tugas:**
- Inisialisasi proyek Next.js (`pnpm create next-app`) dengan TypeScript dan Tailwind CSS.
- Instal dependensi peta & SQLite: `maplibre-gl`, `pmtiles`, `better-sqlite3`, `@types/better-sqlite3`, `lucide-react`.
- Jalankan skrip migrasi SQL untuk membuat tabel `admin_boundaries`, `hydrology_features`, `map_layers`, dan `ews_stations` pada `data/sqlite/flood_banjarnegara.db`.
- *(Opsional)* Instal `libsqlite3-mod-spatialite` via `apt` pada server target untuk mengaktifkan indeks R*Tree.

**Kriteria Selesai:** Kueri uji `SELECT spatialite_version();` berhasil dieksekusi dari modul `src/lib/db.ts`. *(Jika SpatiaLite tidak ada, sistem tetap berjalan dengan kolom `geom_geojson` — lihat catatan ETL.)*

### Phase 1: Pipeline Data Spasial Banjarnegara (Hari 2–3)
**Target:** Seluruh data vektor dan raster Kabupaten Banjarnegara tersedia dalam format SQLite, PMTiles, dan XYZ Raster Tiles.

> **Status data (hasil scan drive):** 3 dari 4 kebutuhan data sudah tersedia di drive lokal (batas 278 desa + 20 kecamatan, 3.326 ruas sungai, KRB banjir, pola ruang RTRW, bangunan). Lihat `docs/DATA_INVENTORY.md` & `docs/REFERENCE_ARCHITECTURE.md`. Pipeline ETL vektor sudah diimplementasikan: `notebooks/02_build_sqlite_and_tiles.py` (terverifikasi berjalan, menghasilkan 298 admin + 3.326 sungai + 3 KRB).

**Tugas:**
- ~~Jalankan notebook GEE~~ — **hanya untuk raster:** DEM GLO-30, MERIT HAND, dan Sentinel-1 Frequency Ratio pada EPSG:32749.
- ~~Impor batas 20 Kecamatan dan 278 Desa + Sungai Serayu~~ — **SELESAI** via `02_build_sqlite_and_tiles.py` (data SIMTARU `tataruang2/geojson/`). Tinggal hitung statistik zonal (`elevasi_mean_m`, `hand_mean_m`) per desa setelah raster GEE tersedia.
- Konversi poligon bangunan 3D dan jaringan sungai menjadi file `buildings.pmtiles` dan `hydro.pmtiles` menggunakan tippecanoe.
- Konversi raster HAND dan DEM Terrain menjadi tile statis di `apps/web/public/tiles/`.

**Kriteria Selesai:** File `flood_banjarnegara.db` terisi lengkap dan file `.pmtiles` dapat divalidasi menggunakan `pmtiles show`.

### Phase 2: Vertical Slice WebGIS 3D (Hari 4–6)
**Target:** Antarmuka peta interaktif berjalan di `localhost:3000/map` dengan basemap gratis OpenFreeMap.

**Tugas:**
- Buat komponen `map-canvas.tsx` yang mendaftarkan protokol `pmtiles` pada MapLibre GL JS dan memuat style gratis dari OpenFreeMap (`https://tiles.openfreemap.org/styles/positron`).
- Tambahkan kontrol 2D / 3D, sumber elevasi Terrain GLO-30, dan layer `fill-extrusion` untuk menampilkan bangunan 3D saat zoom >= 14.
- Bangun `layer-panel.tsx` (panel kiri) yang membaca daftar layer dari endpoint `/api/layers` (bersumber dari tabel `map_layers` SQLite) lengkap dengan toggle visibilitas, slider opasitas, dan legenda.
- Bangun `metadata-panel.tsx` (panel kanan) yang memanggil `/api/inspect?lon=...&lat=...` saat pengguna mengklik wilayah desa atau sungai di peta.

**Kriteria Selesai:** Pengguna dapat menyalakan layer HAND dan Bangunan 3D, memiringkan peta 3D di area Kota Banjarnegara / Waduk Mrica, dan melihat metadata desa saat diklik.

### Phase 3: Pencarian Wilayah & Optimalisasi Performa (Hari 7)
**Target:** Pencarian cepat dan responsivitas pada perangkat berspesifikasi menengah.

**Tugas:**
- Implementasikan kotak pencarian (Ctrl+K) yang melakukan kueri `LIKE` terindeks ke SQLite (`admin_boundaries` & `hydrology_features`) dan mengembalikan koordinat bbox untuk fitur `map.fitBounds()`.
- Terapkan caching header HTTP untuk file `.pmtiles` dan raster tiles.

**Kriteria Selesai:** Pencarian nama desa (misal: "Sijenggung" atau "Wanadadi") mengarahkan kamera tepat ke batas desa dalam waktu < 200 ms.

### Phase 4: Integrasi Sensor EWS & Simulasi Hidraulika (Pengembangan Lanjutan)
**Target:** Pemantauan real-time dari stasiun lapangan dan pemodelan dampak luapan.

**Tugas:**
- Aktifkan endpoint `POST /api/ews/ingest` dengan autentikasi API Key untuk menerima data dari perangkat IoT AWLR/AWS lapangan ke tabel `ews_readings`.
- Tampilkan penanda stasiun EWS dengan indikator warna status siaga (Normal/Waspada/Siaga/Awas) langsung di peta.
- Tambahkan skrip Python terjadwal untuk menghitung skenario genangan berbasis ambang nilai HAND berdasarkan akumulasi curah hujan hulu terkini.
