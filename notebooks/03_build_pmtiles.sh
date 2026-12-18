#!/usr/bin/env bash
# ================================================================
# 03_build_pmtiles.sh
# Konversi GeoJSON (SIMTARU Banjarnegara) → PMTiles untuk MapLibre GL
# ================================================================
# Prasyarat: tippecanoe terpasang (lihat docs/SETUP_ENVIRONMENT.md)
# Sumber data: /media/diskonekted/NVME1/tataruang2/geojson/
# Output     : apps/web/public/tiles/*.pmtiles
#
# Jalankan dari root proyek:
#   bash notebooks/03_build_pmtiles.sh
# ================================================================
set -euo pipefail

# --- Konfigurasi -------------------------------------------------
SOURCE_DIR="/media/diskonekted/NVME1/tataruang2/geojson"
# Bangunan (pilih salah satu — seluruh kab akan lebih berat):
#   - seluruh kabupaten: /media/diskonekted/NVME1/ews-black-dashboard/build/ews-release-*/data/buildings_banjarnegara.geojson (57MB)
#   - ibu kota (10.918 bangunan): tataruang2/web/data/kecamatan_banjarnegara_buildings.geojson (4,3MB)
BUILDINGS_SRC="/media/diskonekted/NVME1/tataruang2/web/data/kecamatan_banjarnegara_buildings.geojson"

OUT_DIR="apps/web/public/tiles"
mkdir -p "$OUT_DIR"

log() { printf '\n\033[1;36m[PMTiles]\033[0m %s\n' "$*"; }

# --- 1. Batas Administrasi ---------------------------------------
log "Membuat admin.pmtiles (kecamatan + desa)..."
tippecanoe -o "$OUT_DIR/admin.pmtiles" -Z8 -z15 \
  --preserve-single-vertices \
  --include nama --include kecamatan --include level \
  --include kode_wilayah --include luas_ha_geo \
  -L admin_kec:"$SOURCE_DIR/index/batas_kecamatan.geojson" \
  -L admin_desa:"$SOURCE_DIR/index/batas_desa.geojson" \
  --force

# --- 2. Jaringan Sungai & DAS -------------------------------------
log "Membuat hydro.pmtiles (sungai)..."
tippecanoe -o "$OUT_DIR/hydro.pmtiles" -Z8 -z15 \
  --drop-fraction-as-needed \
  --include NAMOBJ --include REMARK --include panjang_km_geo \
  -L rivers:"$SOURCE_DIR/index/kab_sungai.geojson" \
  --force

# --- 3. Kawasan Rawan Bencana (KRB) --------------------------------
log "Membuat krb.pmtiles (banjir/gerakan tanah/letusan)..."
tippecanoe -o "$OUT_DIR/krb.pmtiles" -Z9 -z16 \
  --include kategori --include luas_ha \
  -L krb_banjir:"$SOURCE_DIR/index/kab_krb.geojson" \
  --force

# --- 4. Pola Ruang RTRW (opsional, berat) --------------------------
if [ -f "$SOURCE_DIR/index/kab_pola_ruang.geojson" ]; then
  log "Membuat pola_ruang.pmtiles..."
  tippecanoe -o "$OUT_DIR/pola_ruang.pmtiles" -Z9 -z15 \
    --drop-densest-as-needed --extend-zooms-if-still-dropping \
    -L pola_ruang:"$SOURCE_DIR/index/kab_pola_ruang.geojson" \
    --force
fi

# --- 5. Bangunan 3D -------------------------------------------------
if [ -f "$BUILDINGS_SRC" ]; then
  log "Membuat buildings.pmtiles (3D fill-extrusion)..."
  tippecanoe -o "$OUT_DIR/buildings.pmtiles" -Z13 -z16 \
    --drop-densest-as-needed --extend-zooms-if-still-dropping \
    --include area_m2 --include est_floors \
    -L buildings:"$BUILDINGS_SRC" \
    --force
else
  log "SKIP buildings.pmtiles — sumber '${BUILDINGS_SRC}' tidak ditemukan."
fi

# --- Verifikasi ----------------------------------------------------
log "Daftar output PMTiles:"
ls -lh "$OUT_DIR"/*.pmtiles 2>/dev/null || true

log "Validasi (opsional):"
for f in "$OUT_DIR"/*.pmtiles; do
  [ -f "$f" ] && echo "  pmtiles show $f"
done
log "Selesai. Tempatkan file di apps/web/public/tiles/ dan daftarkan di map_layers."
