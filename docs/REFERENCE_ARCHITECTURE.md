# Reference Architecture — Proyek Seruju di Drive
## Ringkasan Rujukan untuk Flood Intelligence Platform Banjarnegara

> Rangkuman dari proyek yang sudah ada di drive: **`tataruang2/` (Serayu)** dan **`ews-black-dashboard/` (EWS Go)**.
> Tujuan: membantu tim menghindari duplikasi kerja dan menyamakan desain dengan praktik yang sudah terbukti.

---

## 1. Proyek "Serayu" (`tataruang2/`) — Tata Ruang Banjarnegara

**Filosofi:** *Serverless Static GIS Architecture* — **0 server GIS**, **0 biaya/API key**, **0 build step**.

| Aspek | Keputusan Serayu | Relevansi ke aplikasi kita |
| :--- | :--- | :--- |
| Frontend | Vanilla JS + **Leaflet** + **Three.js**, tanpa bundler | Kita memakai **Next.js + MapLibre GL** (lebih modern, tetap zero-billing) |
| Basemap | Esri/Google/EOX dengan failover | Kita memakai **OpenFreeMap** (lebih sesuai PRD) |
| CRS | Masukan campuran → **kanonik EPSG:4326** (6 desimal), 3D pakai **EPSG:32749** (UTM 49S) | **Sama** dengan PRD kita (§DATA_REQUIREMENTS) |
| Luas | Tolak atribut `LUASHA` (+1,12% bias); pakai **`luas_ha_geo`** geodesik | **Kritis** — kita wajib pakai `luas_ha_geo` juga |
| Ring poligon | Ditutup rapat (first == last); drop sliver < 100 m² | Petunjuk QC saat import |
| Data store | Flat-file GeoJSON berjenjang `index/`(3,95MB) → `per-kecamatan/`(0,2–3,6MB) → `per-desa/`(45KB) | Pola **LOD bertingkat** bisa diadopsi untuk PMTiles/COG |

### Struktur data JSON (kontrak API statis)
- `index/manifest.json` — metadata semua layer + `crs_keluaran` + `ambang_sliver_m2`.
- `index/daftar_kecamatan.json` — dropdown kecamatan: `bbox`, `centroid`, `luas_ha`.
- `index/daftar_desa.json` — 278 desa: `bbox`, `centroid`, `luas_ha`, `poligon`.
- `web/data/kecamatan_banjarnegara_buildings.geojson` — **10.918 bangunan** (atribut: `area_m2`, `est_floors`) → cocok untuk `fill-extrusion`.
- `web/data/kecamatan_banjarnegara_poi.json` — **12 landmark** terkalibrasi GPS (Alun-Alun, Pendopo, RSUD Anna Lasmanah, dll).

### Pipeline Python (konversi)
`convert.py` → `ringkasan.py` → `kabupaten_layer.py` (dissolve+simplify 25m) → `desa_layer.py` (Spatial Clip STRtree 278 desa) → `generator_model_3d.py` (DEM 30m) → `clip_desa_layers.py`.

### Modul 3D (Three.js)
- Terrain mesh dari **SRTM DEM 30m** di UTM 49S (skala 1:1 meter).
- `instanced trees` + `instanced buildings` untuk efisiensi GPU.
- Ekspor OBJ/GLTF/STL/3MF.

### Dataset tambahan di drive
- `kecamatan_banjarnegara_buildings.geojson` (10.918 bangunan, 4,3MB) — **unik untuk Kecamatan Banjarnegara (ibu kota)**.
- `desa_clipped_layers.json` (6,18MB) — layer terklip per desa/kelurahan (pola, transport, sungai, buildings, boundary).

---

## 2. Proyek EWS (`ews-black-dashboard/`) — Sistem Peringatan Dini

**Stack:** Backend **Go** (binary `ews-app-linux/.exe`), SQLite produksi (`ews.db`, WAL), dashboard, firmware ESP32/ESP8266.

### Skema sensor (rujukan desain `ews_stations`/`ews_readings`)
Dari `database.sql` (PostgreSQL, skema analog) dan `ews.db` (SQLite):

| Table | Kolom Kunci | Catatan |
| :--- | :--- | :--- |
| `devices` | `device_id`, `name`, `lat`, `lon`, `sensor_types` | Registrasi sensor. Default `"Water Level, Vibration"` |
| `sensor_data` | `device_id`, `water_level`, `vibration`, `battery`, `timestamp` | Time-series append-only |
| `alerts` | `device_id`, `alert_type`, `message`, `lat`, `lon`, `timestamp` | Notifikasi prioritas |

### Implikasi untuk desain kita
1. **Sensor mengukur `vibration`** (getaran, indikator banjir bandang/longsor) — **belum ada** di skema `ews_stations.sql` kita. **Rekomendasi:** tambah kolom `vibration` + `alert_type`.
2. **Alerts terpisah** dari readings — pertimbangkan tabel `alerts` di masa depan (Phase 4).
3. **Firmware referensi:** `esp8266_sensor/` (AWLR) dan `esp8266_landslide_mpu6050/` (longsor MPU6050).

### Data geospasial EWS di drive
- `build/ews-release-*/data/elevation.tif` (84MB) — DEM.
- `build/ews-release-*/data/buildings_banjarnegara.geojson` (57MB) — bangunan (lebih lengkap dari sampel Serayu).
- `build/ews-release-*/data/sungai.geojson`, `kontur/`.

---

## 3. Keputusan Integrasi yang Disarankan

| # | Aspek | Keputusan |
| :-- | :-- | :-- |
| 1 | **Batas admin** | Reuse `tataruang2/geojson/index/batas_*.geojson` + kode Kemendagri yang sudah saya hardcode di ETL |
| 2 | **Sungai** | Reuse `kab_sungai.geojson` (3.326 ruas) |
| 3 | **KRB banjir** | Reuse `kab_krb.geojson` → tabel baru `kawasan_risiko` |
| 4 | **Bangunan 3D** | `kecamatan_banjarnegara_buildings.geojson` (ibu kota) + `buildings_banjarnegara.geojson` (57MB, seluruh kabupaten) |
| 5 | **Landmark/POI** | `kecamatan_banjarnegara_poi.json` (12 titik) untuk quick-search |
| 6 | **DEM/terrain** | `elevation.tif` (84MB) dari EWS, atau ekspor GLO-30 via GEE |
| 7 | **Luas** | Selalu `luas_ha_geo` (bukan `LUASHA`) |
| 8 | **Skema EWS** | Tambah `vibration` + `alerts` ke desain (tiru `ews-black-dashboard`) |

---

## 4. Referensi Dokumen Serayu (untuk dibaca tim)

| Dokumen | Isi |
| :--- | :--- |
| `tataruang2/.docs/architecture.md` | Arsitektur + diagram pipeline |
| `tataruang2/.docs/database.md` | Skema flat-file + detail atribut |
| `tataruang2/.docs/api-spec.md` | Kontrak API statis (manifest, index, detail) |
| `tataruang2/.docs/routes.md` | Rute + state transisi UI |
| `tataruang2/.docs/quality_review.md` | QC data & validasi RFC 7946 |
| `tataruang2/.docs/issues.md` | Kendala & isu yang ditemukan |
| `ews-black-dashboard/MANUAL_BOOK.md` | Manual EWS |
| `ews-black-dashboard/LORA_INTEGRATION_PLAN.md` | Rencana LoRa |
