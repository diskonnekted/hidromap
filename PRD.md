# Product Requirements Document (PRD)
## Flood Intelligence Platform — Kabupaten Banjarnegara (v1.0)

### 1. Ringkasan Produk
**Flood Intelligence Platform — Banjarnegara** adalah aplikasi WebGIS 3D dan analitik geospasial untuk pemantauan risiko banjir, luapan sungai, dan genangan di wilayah **Kabupaten Banjarnegara, Jawa Tengah**. Sistem ini menggabungkan pemrosesan data penginderaan jauh (Google Earth Engine) dengan antarmuka peta interaktif 3D berbasis web yang ringan, mandiri (*self-hosted*), dan bebas biaya lisensi peta komersial.

### 2. Latar Belakang & Adaptasi Wilayah (Banjarnegara)
Karakteristik hidrologi Kabupaten Banjarnegara berbeda secara mendasar dari wilayah pesisir datar:
* **Topografi Ekstrem:** Membentang dari Dataran Tinggi Dieng (>2.000 mdpl) di utara hingga lembah Sungai Serayu di bagian tengah dan selatan.
* **Sistem Sungai Utama:** Berada di dalam **DAS Serayu** dengan banyak anak sungai berarus deras (Kali Merawu, Kali Tulis, Kali Sapi, Kali Urang, Kali Pekacangan) yang rentan terhadap banjir bandang dan luapan tebing sungai.
* **Infrastruktur Pengendali Air:** Dipengaruhi oleh pola tampungan dan pelepasan debit **Waduk Mrica (PLTA Panglima Besar Soedirman)**.
* **Implikasi Teknis:** Karena lembah curam menyebabkan distorsi bayangan (*radar shadow*) pada citra satelit radar Sentinel-1, sistem memberikan bobot utama pada indeks elevasi relatif drainase (**MERIT Hydro HAND**) dan model elevasi digital (**DEM GLO-30**), yang diperkuat oleh arsip frekuensi genangan Sentinel-1 dan data curah hujan hulu.

### 3. Pengguna Sasaran
1. **Operator Kebencanaan (BPBD / Dinas Teknis):** Memantau zona rawan luapan sungai, mengecek profil desa terdampak, dan memvalidasi titik rawan secara spasial.
2. **Perencana Wilayah & Infrastruktur:** Menganalisis keterpaparan bangunan permukiman dan fasilitas umum terhadap sempadan sungai dan cekungan drainase.
3. **Pengembang / Peneliti Hidrologi:** Menguji skenario curah hujan hulu dan memintegrasikan data sensor telemetri EWS (AWLR/AWS) di masa mendatang.

### 4. Arsitektur Teknologi (Zero-Billing & Ringan)
* **Frontend WebGIS:** Next.js (App Router, TypeScript), Tailwind CSS, MapLibre GL JS.
* **Basemap (Gratis Tanpa API Key):** **OpenFreeMap** (gaya *Positron* / *Liberty*) dengan *fallback* tile statis **PMTiles** lokal.
* **Penyajian Layer Spasial:**
  * Layer Vektor (batas wilayah, sungai, bangunan 3D): **PMTiles** (disajikan langsung sebagai file statis via HTTP Range Request tanpa server tile terpisah).
  * Layer Raster (DEM, Hillshade, HAND, Sentinel-1): **Cloud Optimized GeoTIFF (COG)** atau *XYZ Raster Tiles* statis.
* **Database Utama:** **SQLite 3 + ekstensi SpatiaLite** (menyimpan metadata wilayah, katalog layer, catatan inspeksi lapangan, dan log telemetri sensor EWS dalam satu file `.db`).
* **Pipeline Data Geospasial:** Python + Google Earth Engine (GEE) API + GDAL/Tippecanoe.
* **Sumber Data Vektor (sudah tersedia di drive):** data SIMTARU Kab. Banjarnegara (proyek `tataruang2/`) — batas 278 desa + 20 kecamatan, 3.326 ruas sungai, dan KRB banjir. Lihat `docs/DATA_INVENTORY.md`.

### 5. Fitur Utama (MVP / Phase 0 - Phase 1)
1. **Kanvas Peta Interaktif 2D & 3D:**
   * Peralihan mulus antara mode 2D dan 3D (*pitch* & *bearing*).
   * Visualisasi kontur permukaan tanah 3D (*Terrain GLO-30*) dan ekstrusi bangunan 3D (*fill-extrusion*).
2. **Manajemen Layer Peta & Legenda Dinamis:**
   * Pengelompokan layer: *Batas Administrasi*, *Sungai & Hidrologi*, *Elevasi & Topografi*, *Historis Genangan Satelit*, dan *Tata Ruang & Risiko*.
   * Kontrol visibilitas (*toggle*), pengatur transparansi (*opacity slider*), dan legenda otomatis.
3. **Pencarian Wilayah & Inspektor Metadata:**
   * Pencarian cepat nama desa/kecamatan atau sungai yang langsung mengarahkan kamera peta (*flyTo*).
   * Klik fitur pada peta untuk menampilkan metadata lengkap dari SQLite (luas wilayah, kecamatan, sub-DAS, statistik elevasi, dan nilai indeks HAND).
4. **Kesiapan Integrasi EWS (Tahap Lanjutan):**
   * Endpoint API berbasis SQLite untuk menerima data *real-time* dari stasiun pengukur tinggi muka air (AWLR) dan curah hujan (AWS).

### 6. Batasan Non-Fungsional
* **Tanpa Ketergantungan Layanan Berbayar:** Tidak menggunakan Carto, Mapbox, atau Google Maps JS API.
* **Kemudahan Deployment:** Seluruh aplikasi web, file SQLite, dan arsip PMTiles harus dapat berjalan pada satu server Linux/Windows standar dengan RAM minimal 2 GB.
