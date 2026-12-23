# Hidromap — Flood Intelligence Platform Kabupaten Banjarnegara

WebGIS 3D untuk pemetaan risiko banjir di **Kabupaten Banjarnegara, Jawa Tengah**. Peta vektor gelap, relief 3D, layer hidrologi & kawasan rawan banjir, pencarian wilayah, dan panel inspeksi atribut per titik.

Seluruh stack dirancang **nol biaya berlangganan**: basemap vektor dari OpenFreeMap, tile data di-generate sendiri dan disajikan sebagai file statis (PMTiles + PNG). Tidak ada Mapbox token, tidak ada Google Maps billing.

> Status: prototipe kerja. Data hidrologi berasal dari BPDAS/BBWS; dua layer genangan (JRC Global Surface Water dan frekuensi Sentinel-1) diambil dari Google Earth Engine. Batasan tiap sumber ada di [Batasan & kejujuran data](#batasan--kejujuran-data).

---

## Daftar isi

- [Fitur](#fitur)
- [Tumpukan teknologi](#tumpukan-teknologi)
- [Menjalankan secara lokal](#menjalankan-secara-lokal)
- [Struktur proyek](#struktur-proyek)
- [Katalog layer](#katalog-layer)
- [Skema basis data](#skema-basis-data)
- [REST API](#rest-api)
- [Pipeline data & tile](#pipeline-data--tile)
- [Terrain 3D (terrain-RGB)](#terrain-3d-terrain-rgb)
- [Data genangan satelit](#data-genangan-satelit)
- [Catatan implementasi peta](#catatan-implementasi-peta)
- [Batasan & kejujuran data](#batasan--kejujuran-data)
- [Pemecahan masalah](#pemecahan-masalah)
- [Lisensi & atribusi](#lisensi--atribusi)

---

## Fitur

**Peta**

- Relief 3D dengan `setTerrain` + terrain-RGB, pitch otomatis saat toggle DEM dibuka.
- Peta **terkunci** ke wilayah Banjarnegara: `maxBounds`, mask poligon di luar kabupaten, dan garis batas kabupaten yang selalu tampil (tidak bisa dimatikan).
- Semua layer katalog digambar sebagai `line`, bukan `fill`, sehingga basemap tidak pernah tertutup blok warna.
- Warna dibedakan per jenis layer: sungai biru, batas administrasi coklat, pola ruang ungu, jaringan jalan merah (berjenjang menurut kelas `NAMOBJ`).
- Layer raster diurutkan dua tahap (raster dulu, vektor kemudian) agar selalu berada di bawah garis.

**Panel layer**

- Dikelompokkan per tema, tiap layer punya toggle visibilitas dan slider opasitas.
- Raster di-cache dengan `raster-fade-duration: 0` supaya berganti mulus tanpa kedip.

**Pencarian & inspeksi**

- Kotak pencarian wilayah (kecamatan/desa) → zoom ke bbox hasil.
- Klik peta → `GET /api/inspect` mengembalikan desa, kecamatan, elevasi, HAND, dan frekuensi genangan di titik itu, ditampilkan pada panel metadata.

## Tumpukan teknologi

| Lapisan | Pilihan |
|---|---|
| Framework | Next.js 14.2 (App Router), React 18, TypeScript |
| Peta | MapLibre GL JS 4.7 |
| Tile vektor | PMTiles (`pmtiles` + protokol `pmtiles://`) |
| Basis data | SQLite via `better-sqlite3` (WAL) |
| Styling | Tailwind CSS |
| Basemap | OpenFreeMap `planet` (vektor, tanpa token) |
| Pengolahan raster | Python + Pillow + NumPy |
| Sumber genangan satelit | Google Earth Engine (`earthengine-api`) |
| Pembuatan PMTiles | [tippecanoe](https://github.com/felt/tippecanoe) |

## Menjalankan secara lokal

**Prasyarat:** Node.js ≥ 18, npm. Python 3 + NumPy + Pillow hanya diperlukan bila ingin men-generate ulang tile.

```bash
git clone https://github.com/diskonnekted/hidromap.git
cd hidromap/apps/web
npm install
npm run dev
```

Buka <http://localhost:3000> — root akan redirect ke `/map`.

Build produksi:

```bash
npm run build
npm run start
```

Tidak ada variabel lingkungan yang wajib. Basis data sudah tersedia di `data/sqlite/flood_banjarnegara.db` dan semua tile sudah ikut ter-commit, jadi aplikasi langsung jalan setelah `npm install`.

Butuh tippecanoe/NumPy hanya kalau ingin membangun ulang tile — lihat [docs/SETUP_ENVIRONMENT.md](docs/SETUP_ENVIRONMENT.md).

## Struktur proyek

```
apps/web/
  public/
    tiles/                     PMTiles + tile raster (ikut ter-commit)
    data/                      GeoJSON pendukung
  src/
    app/
      page.tsx                 redirect ke /map
      map/page.tsx             halaman peta
      api/layers/route.ts      katalog layer
      api/search/route.ts      pencarian wilayah
      api/inspect/route.ts     inspeksi titik
    components/map/
      map-canvas.tsx           inisialisasi MapLibre + semua layer
      layer-panel.tsx          sidebar toggle & opasitas
      metadata-panel.tsx       panel hasil inspeksi
      search-box.tsx           kotak pencarian
    lib/
      db.ts                    koneksi better-sqlite3
      map-style.ts             style basemap
      types.ts                 tipe bersama
    data_boundary.json         garis batas kabupaten
    data_mask.json             mask area luar kabupaten
data/sqlite/flood_banjarnegara.db
notebooks/                     pipeline ETL & build tile
docs/                          catatan arsitektur dan inventaris data
```

## Katalog layer

| Grup | Layer | Jenis sumber | Tampil default |
|---|---|---|---|
| *selalu aktif* | Batas Kabupaten (garis, terkunci) | inline GeoJSON `line` | ya |
| Batas Administrasi | Batas Kecamatan | PMTiles `admin` | ya |
| Batas Administrasi | Batas Desa | PMTiles `admin` | tidak |
| Sungai & Hidrologi | Jaringan Sungai Serayu | PMTiles `hydro` | ya |
| Tata Ruang & Risiko | Kawasan Rawan Banjir (KRB) | PMTiles `krb` | tidak |
| Tata Ruang & Risiko | Pola Ruang RTRW | PMTiles `pola_ruang` | tidak |
| Terrain & Topografi | Elevasi & Topografi | raster PNG | tidak |
| Terrain & Topografi | HAND (Kedalaman Relatif Drainase) | raster PNG | tidak |
| Terrain & Topografi | Terrain / DEM 3D (GLO-30) | terrain-RGB + `setTerrain` | tidak |
| Genangan Satelit | Historis Genangan Satelit | raster PNG | tidak |
| Genangan Satelit | Frekuensi Genangan Sentinel-1 | raster PNG | tidak |
| Jaringan Jalan | Ruas Jalan (SIMTARU) | PMTiles `roads` | ya |

Garis batas kabupaten bukan baris katalog: ia dipasang langsung oleh `map-canvas.tsx` agar tidak bisa dimatikan. Katalog selebihnya dibaca dari tabel `map_layers`, jadi menambah layer cukup dengan menambah baris — tidak perlu menyentuh komponen peta.

## Skema basis data

SQLite mode WAL, dimuat lewat `better-sqlite3` (read-only pada runtime).

`admin_boundaries` (298 baris: 20 kecamatan + 278 desa)

```
id, kode_wilayah, nama, level, parent_kode, luas_km2,
elevasi_min_m, elevasi_max_m, elevasi_mean_m, hand_mean_m,
s1_freq_max, bbox_{minx,miny,maxx,maxy}, updated_at, geom_geojson
```

- `hydrology_features` — 3.326 segmen sungai.
- `kawasan_risiko` — 3 kelas KRB.
- `map_layers` — katalog layer: `id`, `group_name`, `title`, `source_type`, `source_url`, `source_layer`, `default_visible`, `default_opacity`, `min_zoom`, `max_zoom`, `legend_json`, `sort_order`.

Kolom `bbox_*` dan `geom_geojson` membuat pencarian serta inspeksi bisa dijawab murni dengan SQL (`ST_*` tidak diperlukan saat runtime).

## REST API

| Endpoint | Keterangan |
|---|---|
| `GET /api/layers` | Katalog layer terkelompok |
| `GET /api/search?q=` | Cari kecamatan/desa, balikan bbox |
| `GET /api/inspect?lon=&lat=` | Atribut wilayah di satu titik |

Semua endpoint hanya membaca basis data; tidak ada penulisan saat runtime.

## Pipeline data & tile

Skrip di `notebooks/` dijalankan berurutan dari root proyek:

```bash
python notebooks/00_prepare_boundary.py       # batas kabupaten + mask
python notebooks/02_build_sqlite_and_tiles.py # GeoJSON → SQLite
python notebooks/03_build_pmtiles.sh          # SQLite → PMTiles (perlu tippecanoe)
python notebooks/04_assign_sub_das.py         # penugasan sub-DAS
node apps/web/scripts/05_build_roads_pmtiles.mjs  # ruas jalan SIMTARU → PMTiles (tanpa tippecanoe)
```

Layer `jalan` (PMTiles `roads`, zoom 8–14, 262 ruas dari `tataruang2/geojson/index/kab_transportasi.geojson`) dibangun **tanpa tippecanoe**: `geojson-vt` memotong garis menjadi tile MVT `{z}/{x}/{y}`, `vt-pbf` meng-encode tiap tile, lalu arsip PMTiles v3 (header, root directory Hilbert, metadata, tile data gzip) ditulis langsung oleh skrip tersebut. Garis jalan diwarnai berjenjang menurut properti `NAMOBJ` (Tol, Arteri Primer, Kolektor Primer, Lokal, serta Jalur Kereta Api Antarkota) dan menebal seiring zoom.

Sumber ETL: `tataruang2/geojson` (SIMTARU). Raster dibangun oleh skrip Python terpisah menjadi PNG `{z}/{x}/{y}.png`, zoom 8–14, dipotong oleh alpha nodata. Raster boleh ditulis meski satu tile kosong, dan tile diberi padding 3 petak di tiap sisi, supaya tidak ada permintaan 404 saat peta dimiringkan.

### Terrain-RGB

Tile `dem_terrain_rgb` memakai encoding Mapbox:

```
nilai = (elevasi + 10000) / 0.1   →  dipecah ke kanal R/G/B 24-bit
```

Aturan yang **wajib** diikuti saat men-generate ulang:

1. Nodata tidak boleh di-encode sebagai RGB `(0,0,0)` — decoder membacanya sebagai **−10000 m**, dan itu muncul sebagai spike setinggi jurang di batas wilayah. MapLibre membaca RGB tanpa peduli alpha, jadi menyembunyikannya dengan `alpha = 0` tidak menolong.
2. Di luar footprint, elevasi **direplikasi dari tepi** (`np.pad(..., mode="edge")`). Mengisi dengan nilai blok hasil downscale meninggalkan tebing ratusan meter tepat di garis batas.
3. Alpha dibuat terpisah, di-resize, lalu di-threshold ≥128.
4. Hasil interpolasi di-clamp ke rentang elevasi asli, karena ringing LANCZOS bisa menembus di bawah nol atau di atas puncak.

Uji regresi: gabungkan mosaic, erode mask 5 px, lalu bandingkan persentil 99,9 dan nilai maksimum `|Δz|` di pita tepi terhadap interior. Pita tepi harus **lebih halus** daripada interior. Selain itu pastikan tidak ada satu pun pixel hitam di seluruh tile.

## Data genangan satelit

Layer `hist_flood` dan `s1_freq` diambil dari **Google Earth Engine**, bukan diturunkan dari DEM. Butuh project Cloud yang terdaftar di GEE dan kredensial `earthengine-api`:

```bash
export EE_PROJECT=<project-terdaftar>
python3 /tmp/gee_fetch.py hist_flood   # JRC/GSW1_4 -> occurrence
python3 /tmp/gee_s1_raw.py s1_freq     # COPERNICUS/S1_GRD -> frekuensi
```

Sumbernya:

| Layer | Aset GEE | Arti |
|---|---|---|
| `hist_flood` | `JRC/GSW1_4/GlobalSurfaceWater` band `occurrence` | persen waktu pixel tergenang, 1984–2021, Landsat |
| `s1_freq` | `COPERNICUS/S1_GRD` VV, IW, 2019–2025 (523 scene) | persen observasi yang lebih gelap ≥3 dB dari median temporal pixel itu |

Catatan yang menentukan hasilnya:

- **Unduhan wajib memakai `region` atau `dimensions` bersama `crsTransform`.** Tanpa `dimensions`, `crsTransform` saja menghasilkan gambar 1×1 — bukan error, jadi mudah terlewat.
- **Format `NPY` lebih andal daripada `GEO_TIFF`** untuk band float; GEO_TIFF sempat terbaca sebagai nilai tak wajar (−1,8e34).
- **Ambang absolut tidak bisa dipakai** di wilayah ini: persentil-1 dari VV median hanya −11,3 dB, jauh di atas −16 dB yang lazim, sehingga hampir tak ada pixel terdeteksi. Deteksi perubahan relatif menghasilkan sebaran yang wajar (maks 44,8%, p99 31%).
- **`focal_min` di GEE mahal.** Mask HAND di GEE membuat task berjalan >3 jam; menghitung relief secara lokal dari DEM dan menerapkan mask setelah unduhan menyelesaikan hal yang sama dalam menit.
- Ekspor berat dimaterialkan dulu ke EE asset (`projects/<project>/assets/hidromap/...`) lalu diunduh per petak; `getDownloadURL` langsung akan timeout.

Raster → PNG memakai `gee_tiles.py`, dengan palet bertingkat (cyan→ungu untuk historis, kuning→merah untuk frekuensi) dan aturan padding yang sama dengan terrain. Rinciannya, termasuk jebakan tiap langkah, ada di [docs/GEE_DATA_SOURCES.md](docs/GEE_DATA_SOURCES.md).

## Catatan implementasi peta

Beberapa jebakan yang sudah ditangani dan sebaiknya tidak diubah tanpa alasan:

- **Tinggi container.** `.maplibregl-map` memakai `position: relative; overflow: hidden` dan mengalahkan `absolute inset-0` Tailwind pada spesifisitas setara, membuat container setinggi 0 px. Container harus dibungkus wrapper dan anaknya diberi `h-full w-full`.
- **Urutan event.** `map.once("load")` sering tidak pernah terpicu, dan `styledata` bisa muncul sebelum style siap; `addLayer` yang melempar error akan mematikan komponen lewat error boundary sehingga halaman jadi putih. Registrasi layer karena itu memakai `style.load` + `styledata` + timer cadangan, idempoten (`getSource`/`getLayer`), dan dibungkus `try/catch`.
- **Bentuk sungai.** MultiLineString yang digambar sebagai `fill` akan tampil sebagai segitiga; semua layer katalog memakai tipe `line`.

## Batasan & kejujuran data

- `hist_flood` dan `s1_freq` kini berasal dari **observasi satelit nyata** lewat Google Earth Engine (lihat [Data genangan satelit](#data-genangan-satelit)). Sebelumnya keduanya proksi turunan DEM + HAND.
- `s1_freq` tetap bukan peta banjir terkalibrasi: ambangnya deteksi perubahan 3 dB terhadap median temporal pixel itu sendiri, dan mask dataran rendah memakai relief kasar (bukan HAND hidrologis hasil BFS). Anggap sebagai indikator kecenderungan, bukan tinggi genangan.
- `hist_flood` mencatat **semua** air permukaan 1984–2021, jadi waduk, kolam, dan sungai permanen ikut muncul — bukan khusus banjir.
- KRB berasal dari data kawasan rawan banjir yang tersedia, belum melalui validasi lapangan.
- `buildings.pmtiles` sudah dibangun tetapi belum dipakai layer mana pun.
- Pencarian hanya menjangkau wilayah administratif, belum alamat atau titik kritis.

## Pemecahan masalah

| Gejala | Sebab & penanganan |
|---|---|
| Halaman peta putih | Ada error saat registrasi layer. Cek konsol; pastikan tetap memakai pola event di atas. |
| Peta setinggi 0 px | Wrapper `h-full w-full` hilang. |
| Tile 404 saat dimiringkan | Padding tile kurang; bangun ulang raster dengan padding 3 petak. |
| Spike di batas wilayah | Tile terrain-RGB masih memuat RGB `(0,0,0)` atau fill tanpa replikasi tepi — lihat [Terrain-RGB](#terrain-3d-terrain-rgb). |
| `next dev` mati saat di-`pkill` | Proses membunuh shell-nya sendiri; jalankan lewat `setsid` atau `nohup` dalam subshell. |

## Lisensi & atribusi

- Batas administrasi, hidrologi, KRB, dan pola ruang: SIMTARU / BPDAS / BBWS, dipakai untuk keperluan non-komersial.
- Basemap & glyph: [OpenFreeMap](https://openfreemap.org), data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributor.
- DEM: Copernicus GLO-30.
- Kode aplikasi belum diberi lisensi eksplisit; hubungi pemilik repo sebelum memakai ulang.
