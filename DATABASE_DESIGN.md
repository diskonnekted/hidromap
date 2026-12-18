# Database Design Specification
## SQLite + SpatiaLite & Hybrid Static Tile Architecture

### 1. Filosofi Desain Data
Untuk menjaga konsumsi memori tetap rendah dan memudahkan *backup* maupun pemindahan server, sistem menggunakan pendekatan **Hybrid Lightweight Storage**:
1. **SQLite 3 (`flood_banjarnegara.db`) + SpatiaLite:** Menyimpan seluruh data atribut, relasi administratif, indeks pencarian spasial (R*Tree), titik sensor EWS, dan konfigurasi layer peta.
2. **PMTiles (`*.pmtiles`):** Menyimpan geometri vektor berat (poligon ribuan bangunan 3D dan jaringan anak sungai) untuk dirender langsung oleh MapLibre GL JS pada sisi klien (*browser*).

### 2. Konfigurasi Awal SQLite
Setiap koneksi aplikasi ke SQLite wajib menjalankan pragma berikut untuk performa baca-tulis konkuren yang optimal:
```sql
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA foreign_keys = ON;
PRAGMA cache_size = -32000; -- 32 MB cache
SELECT load_extension('mod_spatialite');
```

### 3. Skema Relasi Antar Tabel
```
admin_boundaries (kode_wilayah PK, parent_kode FK↺self)
        ▲
        │  desa_kode (FK)
        │
┌───────┴───────────┐
│   ews_stations    │───1:N───▶ ews_readings (station_id FK)
└───────────────────┘

hydrology_features (independen, feature_code PK, sub_das atribut)

kawasan_risiko (berdiri sendiri — layer KRB banjir/gerak tanah/letusan)

map_layers (id PK, konfigurasi render — tidak berelasi FK ke tabel data)
```

* **`admin_boundaries`** bersifat *self-referencing* via `parent_kode`: `kabupaten (33.04) → kecamatan (33.04.0X) → desa (33.04.XX.XXXX)`.
* **`ews_stations.desa_kode`** menunjuk ke satu desa; satu desa boleh menampung banyak stasiun (1:N).
* **`ews_readings`** adalah tabel *append-only* (log telemetri) — tidak pernah di-UPDATE, hanya INSERT, untuk menjaga jejak historis.
* **`hydrology_features`** tidak terikat admin (sungai lintas batas desa), pemetaan terhadap desa dilakukan spasial (intersect) saat kueri.
* **`kawasan_risiko`** adalah tabel **bonus** dari data SIMTARU (`kab_krb.geojson`) — poligon KRB (banjir 7.127 ha, gerakan tanah, letusan), layer reguyang berdiri sendiri.

### 2.1 Evolusi Skema EWS (rujukan implementasi nyata)
Proyek EWS yang sudah berjalan di drive (`ews-black-dashboard/`) mengukur **tiga parameter**: `water_level`, `vibration` (getaran — indikator banjir bandang/longsor), dan `battery`. Sebagai penyelarasan, desain `ews_readings` direkomendasikan menambahkan:
* `vibration` (REAL) — amplitudo getaran sensor MPU6050.
* `alert_type` — jenis alert yang dipicu (redundansi untuk tabel `alerts` terpisah di Phase 4).

> Skema final tabel `ews_stations` & `ews_readings` ada di `ews_stations.sql`; rujukan skema produksi (PostgreSQL/SQLite) ada di `ews-black-dashboard/database.sql` & `ews-black-dashboard/devices.sql`.

### 4. Strategi Indeks & Performa Spasial
1. **Indeks R*Tree SpatiaLite** (`CreateSpatialIndex`) untuk kolom `geom` pada `admin_boundaries`, `hydrology_features`, dan `ews_stations` — mempercepat *point-in-polygon* (§ kueri contoh) hingga sub-millisecond.
2. **Indeks B-Tree konvensional:**
   * `admin_boundaries(nama)`, `admin_boundaries(level)` → pencarian `LIKE '%nama%'`.
   * `ews_readings(station_id, recorded_at DESC)` → query deret waktu tercepat.
3. **Analisis berkala:** jalankan `ANALYZE;` setelah bulk-import agar SQLite query planner memilih index optimal.
4. **Kebijakan geometri:** simpan geometri dengan toleransi simpul `0.00001` derajat (≈1 m) pada EPSG:4326 untuk menekan ukuran file tanpa kehilangan detail yang berarti pada skala 1:25.000.

### 5. Urutan & Versi Migrasi
Migrasi dijalankan sebagai file SQL bernomor berurutan (bukan satu skrip besar) agar dapat di-replay deterministik:
```text
migrations/
├── 001_prepare_spatial_metadata.sql   -- InitSpatialMetaData + metadatatable
├── 002_create_admin_boundaries.sql
├── 003_create_hydrology_features.sql
├── 004_create_ews_stations.sql
├── 005_create_ews_readings.sql
├── 006_create_map_layers.sql
├── 007_create_kawasan_risiko.sql        -- BONUS: layer KRB (SIMTARU)
└── 008_seed_map_layers.sql              -- INSERT default layer catalog
```
* **Aturan urutan:** tabel master (`admin_boundaries`, `hydrology_features`) dibuat sebelum tabel anak (`ews_stations`) karena ada FK `desa_kode`.
* **Versioning:** versi skema dicatat pada tabel `_meta` (`PRAGMA user_version` dan kolom `applied_at`) untuk mendeteksi DB yang usang pada saat server start.

### 6. Konvensi Penamaan & Tipe
* **Nama tabel:** `snake_case`, jamak untuk entitas (contoh `ews_readings`); PK tunggal bernama `id` (kecuali entitas ber-key alami seperti `kode_wilayah`, `station_id`, `feature_code`).
* **Waktu:** semua timestamp `iso8601` UTC `YYYY-MM-DDTHH:MM:SSZ`; kolom waktu otomatis memakai `datetime('now')`.
* **Geometri:** wajib `XY` (2D), SRID `4326`; `AddGeometryColumn` dipanggil terpisah dari `CREATE TABLE` (kewajiban SpatiaLite).
* **BOOLEAN:** dinyatakan sebagai `INTEGER` (0/1) — SQLite tidak punya tipe boolean asli.
* **Nilai terukur EWS:** dalam satuan metrik murni (`cm`, `mm`, `volt`) — tanpa konversi di tingkat DB, konversi dilakukan di lapisan presentasi.

### 7. Keamanan & Akses
* File DB berada di luar *webroot* publik (`/data/sqlite/`, bukan `apps/web/public/`).
* Akses aplikasi menggunakan *read-only connection pool* untuk endpoint GET (search/inspect), dan *write connection* tunggal (serialized) untuk `POST /api/ews/ingest` guna mencegah lock contention dengan WAL.
* Backup: cukup copy file `.db` saat WAL (aman via `sqlite3 .backup`) — karena seluruh log telemetri dan metadata hidup di satu file.
