# Data Requirements & Geospatial Pipeline
## Kabupaten Banjarnegara (CRS Target: EPSG:4326 untuk Web & EPSG:32749 untuk Kalkulasi Metrik)

### 1. Spesifikasi Proyeksi & Cakupan Area (AOI)
* **Area of Interest (AOI):** Poligon batas administratif Kabupaten Banjarnegara (sekitar `109.42° BT – 109.93° BT` dan `7.17° LS – 7.56° LS`), ditambah *buffer* 5 km di bagian hulu DAS Serayu (Wonosobo) untuk analisis aliran masuk (*inflow*).
* **CRS Pemrosesan Metrik (Luas/Jarak/Resolusi 20m):** `EPSG:32749` (WGS 84 / UTM Zone 49S).
* **CRS Penyimpanan SQLite & Penyajian WebGIS:** `EPSG:4326` (WGS 84 Geographic) dan `EPSG:3857` (Web Mercator untuk raster tiles).

### 2. Daftar Dataset Wajib

> **Catatan penting (hasil scan drive):** Mayoritas data **vektor** sudah tersedia di drive lokal (`/media/diskonekted/NVME1`), bersumber dari SIMTARU Banjarnegara (proyek `tataruang2/`). Ekspor ulang **hanya diperlukan untuk data raster** (DEM, HAND, Sentinel-1). Lihat `docs/DATA_INVENTORY.md` untuk pemetaan lengkap file → tabel.

| Kode Layer | Nama Dataset | Sumber Data | Format Output | Resolusi / Skala | Kegunaan di Aplikasi |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `basemap` | Peta Dasar Vektor | **OpenFreeMap** (`positron` / `liberty`) | Vector Tile URL | Global | Peta latar minimalis gratis tanpa API key |
| `admin_bna` | Batas Kabupaten, 20 Kecamatan, & 278 Desa | BIG (RBI 1:25.000) / **SIMTARU (sudah di drive)** | SQLite + `admin.pmtiles` | 1:25.000 | Batas administratif & agregasi statistik wilayah |
| `das_serayu` | Batas DAS & Sub-DAS Serayu | KLHK / BPDAS Serayu Opak Progo | SQLite + `hydro.pmtiles` | 1:50.000 | Pembagian zona tangkapan air hulu-tengah-hilir |
| `rivers_bna` | Jaringan Sungai & Saluran Irigasi | BIG (RBI) + **SIMTARU `kab_sungai.geojson` (sudah di drive)** | SQLite + `hydro.pmtiles` | 1:25.000 | Visualisasi aliran sungai & kalkulasi jarak drainase |
| `krb_banjir` | Kawasan Rawan Banjir (KRB) | **SIMTARU `kab_krb.geojson` (sudah di drive)** | SQLite + `krb.pmtiles` | 1:25.000 | **Bonus** — layer risiko banjir regulasi BPBD (7.127 ha) |
| `buildings_3d` | Jejak & Tinggi Bangunan 3D | Google Open Buildings v3 / Overture Maps / **`buildings_banjarnegara.geojson` (57MB, di drive)** | `buildings.pmtiles` | Bangunan individu | Ekstrusi bangunan 3D (`fill-extrusion`) di mode 3D |
| `dem_glo30` | Digital Elevation Model (Terrain) | GEE: `COPERNICUS/DEM/GLO30` | Terrain RGB Tiles / COG | 30 meter | Pembentuk kontur 3D peta (`map.setTerrain`) & *hillshade* |
| `hand_merit` | Height Above Nearest Drainage | GEE: `MERIT/Hydro/v1_0_1` (band `hnd`) | COG / XYZ Raster Tiles | ~90 meter (3 arc-sec) | **Indikator utama** kerawanan luapan sungai Banjarnegara |
| `s1_archive` | Frekuensi Genangan Radar Sentinel-1 | GEE: `COPERNICUS/S1_GRD` (2018–2026) | COG / XYZ Raster Tiles | 20 meter (`EPSG:32749`) | Referensi historis cekungan sawah/lembah tergenang |
| `rain_chirps` | Klimatologi & Anomali Curah Hujan | GEE: `UCSB-CHG/CHIRPS/DAILY` | COG / Agregasi JSON | ~5.5 km | Pemantauan hujan ekstrem di zona hulu (Dieng/Karangkobar) |

### 3. Parameter Ekspor Google Earth Engine (GEE)
Dalam skrip notebook Python (`notebooks/01_gee_export_banjarnegara.ipynb`), pastikan parameter berikut diterapkan:
1. **Penamaan File Output:** Gunakan prefiks `bna_` (contoh: `bna_hand_merit_32749.tif`, `bna_s1_freq_ratio_20m_32749.tif`).
2. **Masking Lereng Curam pada Sentinel-1:** Terapkan *slope masking* (`slope < 15 derajat` dari DEM GLO-30) pada hasil deteksi air Sentinel-1 untuk meminimalkan *false positive* akibat bayangan bukit di wilayah pegunungan Banjarnegara.
3. **Manifest JSON:** Setiap ekspor GEE menghasilkan `manifest.json` berisi ID tugas, *timestamp*, rentang nilai min-max raster (untuk kalibrasi pewarnaan legenda), dan catatan keterbatasan data.

### 4. Konversi Data ke Format Ringan (PMTiles & XYZ Tiles)
* **Vektor ke PMTiles (menggunakan CLI `tippecanoe`):**

  ```bash
  # 1) Bangunan 3D: zooms rendah dikorbankan, fokus detail per-bangunan di z16
  tippecanoe -o public/tiles/buildings.pmtiles -Z13 -z16 \
    --drop-densest-as-needed --extend-zooms-if-still-dropping \
    --layer buildings \
    --include height --include niveles data/raw/bna_buildings.geojson

  # 2) Jaringan Sungai & DAS: garis/poligon ringan, zoom luas hingga detail
  tippecanoe -o public/tiles/hydro.pmtiles -Z8 -z15 \
    --drop-fraction-as-needed \
    -L rivers:data/raw/bna_rivers.geojson \
    -L sub_das:data/raw/bna_sub_das.geojson

  # 3) Batas Administrasi: atribut nama & kode dipertahankan untuk click-inspect
  tippecanoe -o public/tiles/admin.pmtiles -Z8 -z14 \
    --preserve-single-vertices \
    --include nama --include kode_wilayah --include level \
    data/raw/bna_admin_boundaries.geojson
  ```

* **Raster ke XYZ Raster Tiles (menggunakan CLI `gdal2tiles.py`):**

  ```bash
  # HAND MERIT (diwarnai custom colormap, format PNG 8-bit untuk ringan)
  gdaldem color-relief data/processed/bna_hand_merit_32749.tif data/config/hand_colormap.txt data/processed/bna_hand_colored.tif -alpha
  gdal2tiles.py -z 8-14 --xyz --processes=4 \
    data/processed/bna_hand_colored.tif public/tiles/hand_merit/

  # DEM Terrain RGB (tile khusus map.setTerrain pada MapLibre)
  gdal_translate -of VRT -ot Byte -scale \
    data/processed/bna_dem_glo30.tif data/processed/bna_dem_terrain.vrt
  gdal2tiles.py -z 5-14 --xyz --processes=4 --tilesize=256 \
    data/processed/bna_dem_terrain.vrt public/tiles/dem_terrain_rgb/
  ```

* **Sentinel-1 Frequency Ratio (resolusi 20m, EPSG:32749 → diwarp ke Web Mercator):**

  ```bash
  gdalwarp -t_srs EPSG:3857 -r bilinear -tr 20 20 \
    data/processed/bna_s1_freq_ratio_20m_32749.tif data/processed/bna_s1_freq_ratio_3857.tif
  gdaldem color-relief data/processed/bna_s1_freq_ratio_3857.tif data/config/s1_colormap.txt data/processed/bna_s1_colored.tif
  gdal2tiles.py -z 8-16 --xyz --processes=4 \
    data/processed/bna_s1_colored.tif public/tiles/s1_freq/
  ```

### 5. Colormap & Legenda
File colormap disimpan di `data/config/` dan direferensikan oleh tabel `map_layers.legend_json`:

* **`hand_colormap.txt`** — gradasi biru (rendah=rawan) → kuning → merah (tinggi=aman):
  ```text
  0   49  79 130 255
  2   92 140 210 255
  5  159 200 235 255
  15 255 235 160 255
  30 245 168  80 255
  255 205  89  60 255
  ```
* **`s1_colormap.txt`** — gradasi ungu muda (jarang tergenang) → merah tua (sangat sering):
  ```text
  0   235 235 245 255
  0.1 175 160 215 255
  0.3 120 105 175 255
  0.5  90  80 150 255
  0.7 140  40  50 255
  1    90  10  20 255
  ```

### 6. Manifest & Kontrol Kualitas
* Setiap ekspor GEE menulis `data/manifest/manifest_<layer>_<yyyymmdd>.json` berisi: `task_id`, `timestamp`, `crs`, `min`, `max`, `nodata`, dan `notes` (keterbatasan).
* **Kontrol kualitas wajib sebelum dipakai:**
  ```bash
  pmtiles show public/tiles/buildings.pmtiles        # validasi header & jumlah tile
  gdalinfo data/processed/bna_hand_merit_32749.tif    # cek CRS, nodata, band count
  ```
* Semua raster tiles harus menghasilkan `tilemapresource.xml` (metadata zooms) yang otomatis dibuat `gdal2tiles.py`.
