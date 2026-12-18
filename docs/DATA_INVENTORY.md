# Data Inventory & Mapping
## Sumber Data Banjarnegara → Skema SQLite Flood Intelligence Platform

> Audit hasil scan drive `/media/diskonekted/NVME1` (16 Des 2026).
> Tujuan: memetakan setiap dataset yang sudah tersedia di disk ke target skema database (PRD, DATABASE_DESIGN.md) dan kegunaannya di aplikasi — menghindari ekspor ulang data yang sudah ada.

---

## 1. Ringkasan Eksekutif

Sebagian besar **data vektor** yang dibutuhkan aplikasi sudah tersedia di drive — bersih, tervalidasi RFC 7946, dan berasal dari sumber resmi (SIMTARU Pemkab Banjarnegara, Permendagri 2017). **GEE hanya diperlukan untuk data raster** (DEM, HAND, Sentinel-1).

| Kebutuhan Data | Status di Drive | Lokasi | Ekspor Ulang? |
| :--- | :--- | :--- | :--- |
| Batas 278 desa + 20 kecamatan | ✅ 100% siap | `tataruang2/geojson/` | ❌ Tidak perlu |
| Jaringan sungai (3.326 ruas) | ✅ 100% siap | `tataruang2/geojson/index/kab_sungai.geojson` | ❌ Tidak perlu |
| Kawasan Rawan Banjir (KRB) | ✅ Siap (bonus) | `tataruang2/geojson/index/kab_krb.geojson` | ❌ Tidak perlu |
| Pola Ruang RTRW (zonasi) | ✅ Siap | `tataruang2/geojson/index/kab_pola_ruang.geojson` | ❌ Tidak perlu |
| Bangunan (3D/sampel) | ⚠️ Sampel | `tataruang2/.../contoh_bangunan.geojson`, `ews-black-dashboard/.../buildings_banjarnegara.geojson` | ⚠️ Perlu kelengkapan |
| DEM GLO-30, HAND, Sentinel-1 | ❌ Belum di drive | — | ✅ Ekspor GEE (sesuai DATA_REQUIREMENTS.md) |
| Skema EWS (referensi) | ✅ Ada (Go) | `ews-black-dashboard/database.sql`, `devices.sql`, `ews.db` | — (referensi desain) |

---

## 2. Peta Dataset → Tabel SQLite

### 2.1 `admin_boundaries` (batas wilayah)

| Field Target | Sumber File | Field Asal | Catatan |
| :--- | :--- | :--- | :--- |
| `kode_wilayah` | `per-desa/<kec>/<desa>/batas_desa.geojson` | `OBJECTID` / `WADMPR` | **Perlu dipetakan** ke kode Kemendagri `33.04.XX.XXXX` — dataset desa Indonesia ada di `kompondokrejo/.../indonesia_villages_border.geojson` |
| `nama` | sama | `desa` (nama bersih) | Alternatif: `Nama_Desa_` |
| `level` | — | ("desa"/"kecamatan") | Determinen dari file sumber |
| `parent_kode` | `index/batas_kecamatan.geojson` | `slug`/nama kecamatan | Hubungkan ke kode kecamatan |
| `luas_km2` | sama | `luas_ha_geo` ÷ 100 | **Gunakan `luas_ha_geo`, bukan `LUASHA`** (atribut LUASHA +1,12% galat — lihat README Serayu) |
| `bbox_*` | `index/daftar_desa.json` | `bbox[]` | Sudah terhitung |
| `geom` | sama | `geometry` | Polygon EPSG:4326 |

**File masukan utama:**
- `tataruang2/geojson/index/batas_desa.geojson` (278 fitur, atribut ringkas: `nama`, `desa`, `kecamatan`)
- `tataruang2/geojson/index/batas_kecamatan.geojson` (20 fitur: `kecamatan`, `slug`, `luas_ha_geo`)
- `tataruang2/geojson/index/daftar_desa.json` (278 desa: `bbox`, `centroid`, `luas_ha`, `poligon`)
- `tataruang2/geojson/index/daftar_kecamatan.json` (20 kecamatan: `bbox`, `centroid`, `path layer`)

> **Catatan kunci:** `kode_wilayah` Kemendagri **tidak ada** di data Serayu. Harus di-join secara manual (nama desa → kode) atau diambil dari `indonesia_villages_border.geojson` (kompondokrejo). Atribut `WADMPR` berisi "Provinsi Jawa Tengah" (bukan kode).

### 2.2 `hydrology_features` (sungai)

| Field Target | Sumber | Field Asal | Catatan |
| :--- | :--- | :--- | :--- |
| `feature_code` | `index/kab_sungai.geojson` | (generate) | Buat dari index/hash — tidak ada id alami |
| `nama_sungai` | sama | `NAMOBJ` | Contoh: `"K. SARANG"` |
| `kategori` | sama | `REMARK` / `STSJRN` | `REMARK`="Sungai Satu Garis" → `sungai_utama`; "Sungai Musiman" → `anak_sungai` (sudah diterapkan di ETL) |
| `panjang_km` | sama | `panjang_km_geo` | Sudah geodesik |
| `kecamatan` | sama | `kecamatan` | Kolom first-class (bukan lagi ditumpuk ke sub_das) |
| `sub_das` | turunan | `NAMOBJ` | Diturunkan dari nama sungai (Serayu/Merawu/Tulis/Sapi/Urang/Pekacangan/Tengah); sisanya "DAS Serayu" |
| `geom` | sama | `geometry` | LineString/MultiLineString EPSG:4326 |

**File masukan:** `tataruang2/geojson/index/kab_sungai.geojson` (3.326 ruas, ukuran 0,98 MB — sudah disederhanakan simpul 25 m).

### 2.3 `map_layers` (katalog layer) — REKOMENDASI DIISI

| id | group_name | source_type | source_url | Catatan |
| :--- | :--- | :--- | :--- | :--- |
| `admin_desa` | Batas Administrasi | `pmtiles`/`geojson_api` | `admin.pmtiles` | dari batas_desa |
| `admin_kec` | Batas Administrasi | `pmtiles` | `admin.pmtiles` | dari batas_kecamatan |
| `hydro_sungai` | Sungai & Hidrologi | `pmtiles` | `hydro.pmtiles` | dari kab_sungai |
| `krb_banjir` | Sungai & Hidrologi / Risiko | `pmtiles` | `krb.pmtiles` | **BONUS** dari kab_krb kategori banjir |
| `pola_ruang` | Tata Ruang | `pmtiles` | `pola_ruang.pmtiles` | RTRW — analisis keterpaparan |
| `hand_merit` | Elevasi & Topografi | `raster_xyz` | `tiles/hand_merit/` | Ekspor GEE |
| `dem_terrain` | Elevasi & Topografi | `raster_xyz` | `tiles/dem_terrain_rgb/` | Ekspor GEE |
| `s1_freq` | Historis Genangan | `raster_xyz` | `tiles/s1_freq/` | Ekspor GEE |

### 2.4 `ews_stations` / `ews_readings` (referensi skema)

Skema desain (`ews_stations.sql`) sudah solid. Sebagai referensi implementasi nyata yang sudah berjalan, rujuk:

- `ews-black-dashboard/database.sql` → `sensor_data` (device_id, lat, lon, water_level, vibration, battery, timestamp) + `alerts`
- `ews-black-dashboard/devices.sql` → `devices` (device_id, name, lat, lon, sensor_types)
- `ews-black-dashboard/ews.db` → SQLite produksi (WAL aktif)

**Rekomendasi penyelarasan:** tambah kolom `vibration` (getaran—indikator banjir bandang/longsor) dan `alert_type` pada desain `ews_readings`, karena sistem EWS nyata di Banjarnegara mengukur **water_level + vibration + battery** (sensor ESP32/ESP8266 MPU6050).

---

## 3. Inventaris File Relevan (Detail)

### 3.1 `tataruang2/` (Proyek Serayu — sumber utama) ⭐

```
tataruang2/geojson/
├── index/
│   ├── batas_desa.geojson        4,4 MB   278 fitur (nama, desa, kecamatan)
│   ├── batas_kecamatan.geojson   0,8 MB   20 fitur (kecamatan, slug, luas_ha_geo)
│   ├── kab_sungai.geojson        1,0 MB   3.326 ruas (NAMOBJ, REMARK, panjang_km_geo)
│   ├── kab_krb.geojson           0,6 MB   kategori: banjir(7.127 ha), gerakan_tanah, letusan
│   ├── kab_pola_ruang.geojson    2,4 MB   13 kelas RTRW, dissolve+simplify
│   ├── kab_transportasi.geojson  0,15 MB  262 ruas jalan
│   ├── daftar_desa.json          108 KB   278 desa: bbox, centroid, luas, poligon
│   ├── daftar_kecamatan.json     11 KB    20 kecamatan: bbox, centroid, path
│   └── ringkasan.json                    luas per kelas per kecamatan
├── full/                          (detail penuh, ~44 MB)
│   ├── pola_ruang.geojson        37,3 MB  10.816 fitur
│   ├── batas_desa.geojson        2,6 MB   278 fitur
│   ├── sungai.geojson            2,8 MB   3.332 fitur
│   └── transportasi.geojson      1,1 MB   262 fitur
├── per-kecamatan/                 (80 file, 43,9 MB)
└── per-desa/                      (1.108 file, 49,2 MB — atribut lengkap incl. WADMPR, LUASHA, Tahun)
```

**Dokumentasi teknis Serayu** (bernilai rujukan): `tataruang2/.docs/` — `architecture.md`, `database.md`, `api-spec.md`, `deployment.md`, `quality_review.md`, `design-system.md`, `routes.md`, `dependency-graph.md`, `issues.md`.

### 3.2 `ews-black-dashboard/` (EWS produksi — referensi) ⭐

```
ews-black-dashboard/
├── main.go                       backend Go
├── database.sql / devices.sql    skema PostgreSQL (referensi)
├── ews.db (+ -wal, -shm)         SQLite produksi
├── esp8266_sensor/               firmware AWLR (ESP8266)
├── esp8266_landslide_mpu6050/    firmware longsor (MPU6050)
├── build/ews-release-*/data/
│   ├── elevation.tif             84 MB   DEM
│   ├── buildings_banjarnegara.geojson  57 MB  bangunan
│   ├── sungai.geojson            sungai
│   └── kontur/                   98 MB   kontur
├── LORA_INTEGRATION_PLAN.md      rencana LoRa
├── grafana_guide.md              integrasi Grafana
└── MANUAL_BOOK.md / EWS_SETUP_ALL_SENSORS.md
```

### 3.3 Dataset Pendukung

| Path | Isi | Kegunaan |
| :--- | :--- | :--- |
| `banjarnegaramap/public/peta_desa_v3.geojson` | 278 desa (4,3 MB) | Alternatif batas desa |
| `banjarnegaramap/public/peta_kecamatan.geojson` | 20 kecamatan | Alternatif batas kecamatan |
| `kompondokrejo/Web-Komunitas-Pondokrejo/border-desa-indonesia-geojson-master/indonesia_villages_border.geojson` | desa SE-Indonesia | **Sumber kode Kemendagri** untuk join `kode_wilayah` |
| `investasimap/peta-wisata-3D/data/sungai.json` | sungai (JSON) | Alternatif/verifikasi sungai |
| `petawisata/data/` | data wisata | Tidak relevan langsung |
| `dokumen/GitHub/assai/nemesis/backend/seed/geo/` | batas provinsi/kabupaten | Referensi kode wilayah resmi |

---

## 4. Gap & Tindakan

| # | Gap | Status | Tindakan |
| :-- | :-- | :-- | :-- |
| 1 | `kode_wilayah` Kemendagri tidak ada di data Serayu | ❌ | Join dari `indonesia_villages_border.geojson` (match nama desa/kecamatan) |
| 2 | Data raster (DEM/HAND/Sentinel-1) | ❌ di disk | Ekspor GEE sesuai DATA_REQUIREMENTS.md §3 |
| 3 | Bangunan 3D lengkap | ⚠️ sampel | Gunakan `buildings_banjarnegara.geojson` (57 MB) dari EWS, atau ekspor Overture/OpenBuildings |
| 4 | Klasifikasi `kategori` sungai (utama/anak) | ⚠️ | Aturan mapping dari `REMARK`/`STSJRN` + orde sungai perlu analisis |
| 5 | `sub_das` akurat | ✅ Turunan nama | `sub_das` diturunkan dari `NAMOBJ` sungai utama di ETL (bukan boundary KLHK — file KLHK tidak mencakup Jawa) |

---

## 5. Strategi Pipeline yang Disarankan

```
[Geojson Serayu (sudah ada)] ──▶ convert/join kode ──▶ SQLite (admin, hydro, krb)
                                    │
[GEE ekspor] ──────────────────────▶ raster tiles (DEM, HAND, S1)
                                    │
[Geojson bangunan] ─────────────────▶ buildings.pmtiles (3D fill-extrusion)
                                    │
                                          └──▶ MapLibre GL (2D/3D frontend)
```

> **Kesimpulan:** 3 dari 4 kebutuhan data utama (admin, sungai, bangunan) sudah tersedia di drive. Hanya perlu: (1) join kode Kemendagri, (2) ekspor raster GEE, (3) konversi ke PMTiles/COG.
