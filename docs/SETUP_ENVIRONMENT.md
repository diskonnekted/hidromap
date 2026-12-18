# Setup Lingkungan & Instalasi Dependensi
## Flood Intelligence Platform — Banjarnegara

> Nota persiapan lingkungan. **Dijalankan manual sekali** di server/mesin dev
> (memerlukan `sudo` / akses admin). Setelah semua terinstal, re-run pipeline ETL.

---

## 1. Sistem → SpatiaLite (aktivasi indeks spasial R*Tree)

Database berjalan dengan fallback `geom_geojson` (tanpa perlu SpatiaLite).
Untuk mengaktifkan query spasial penuh (point-in-polygon cepat), instal extension:

```bash
# Debian/Ubuntu
sudo apt-get update
sudo apt-get install -y libsqlite3-mod-spatialite

# Verifikasi
python3 -c "import sqlite3; c=sqlite3.connect(':memory:'); c.enable_load_extension(True); c.load_extension('mod_spatialite'); print('SpatiaLite OK')"
```

> Jika mod_spatialite terpasang, **re-run** `notebooks/02_build_sqlite_and_tiles.py` —
> geometri otomatis disimpan sebagai `geom` (SpatiaLite R*Tree) alih-alih `geom_geojson`.

---

## 2. Toolchain Geospasial

### 2.1 GDAL (ekspor/konversi raster & vektor)

```bash
# Linux (Debian/Ubuntu)
sudo apt-get install -y gdal-bin python3-gdal

# Verifikasi
gdalinfo --version
gdal2tiles.py --help > /dev/null && echo "gdal2tiles OK"
```

### 2.2 Tippecanoe (vektor → PMTiles)

```bash
# Cara 1: prebuilt binary (faster)
#   Unduh dari https://github.com/felt/tippecanoe/releases
# Cara 2: build dari source (memerlukan make + g++)
sudo apt-get install -y build-essential libsqlite3-dev zlib1g-dev
git clone https://github.com/felt/tippecanoe.git
cd tippecanoe && make -j && sudo make install

# Verifikasi
tippecanoe --version
```

---

## 3. Python (opsional, bila memakai venv untuk pipeline)

Sistem dev saat ini **tidak punya pip**. Untuk pipeline yang membutuhkan library
(Fiona, GDAL, GeoPandas, dll), buat virtualenv:

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m ensurepip --upgrade || curl -sS https://bootstrap.pypa.io/get-pip.py | python
pip install fiona gdal geopandas pyproj rasterio tqdm
```

Catatan: skrip ETL `02_build_sqlite_and_tiles.py` **hanya butuh stdlib Python 3**
(tanpa dependensi eksternal) — dapat dijalankan langsung.

---

## 4. Node.js (frontend Next.js)

Node v18.19.1 + npm 9.2.0 sudah terpasang. Untuk Next.js (App Router) disarankan
Node ≥ 18.17. Jika ingin versi terbaru, gunakan nvm/fnm.

```bash
node --version   # v18.19.1 (OK)
npm --version    # 9.2.0 (OK)
```

---

## 5. Checklist Kesiapan

| # | Komponen | Perintah uji | Minimal versi |
| :-- | :-- | :-- | :-- |
| 1 | SpatiaLite | `SELECT spatialite_version()` | 5.x |
| 2 | SQLite3 | `sqlite3 --version` | 3.35+ |
| 3 | GDAL | `gdalinfo --version` | 3.4+ |
| 4 | Tippecanoe | `tippecanoe --version` | 2.x |
| 5 | Python | `python3 --version` | 3.10+ |
| 6 | Node | `node --version` | 18.17+ |
| 7 | npm/pnpm | `pnpm --version` | 8+ |
