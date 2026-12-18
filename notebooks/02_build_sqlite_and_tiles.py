#!/usr/bin/env python3
"""
02_build_sqlite_and_tiles.py
================================================================
Pipeline ETL: data GeoJSON Serayu (Banjarnegara) → SQLite + SpatiaLite
Flood Intelligence Platform — Kabupaten Banjarnegara

Bergantung pada:
    - Sumber data: tataruang2/geojson/  (SIMTARU, tervalidasi RFC 7946)
    - SQLite + mod_spatialite (load_extension)
    - opsional: pyshp / fiona untuk kode Kemendagri

Jalankan di root proyek:
    python notebooks/02_build_sqlite_and_tiles.py
"""

from __future__ import annotations

import json
import os
import sqlite3
from pathlib import Path

# ------------------------------------------------------------------
# 0. Konfigurasi
# ------------------------------------------------------------------
PROJECT_ROOT = Path(__file__).resolve().parents[1]

# Lokasi sumber data Serayu (sesuaikan dengan path drive Anda)
SOURCE_DIR = Path("/media/diskonekted/NVME1/tataruang2/geojson")

# Output
DB_PATH = PROJECT_ROOT / "data" / "sqlite" / "flood_banjarnegara.db"

# File sumber utama (index/ — versi ringan)
ADMIN_DESA = SOURCE_DIR / "index" / "batas_desa.geojson"
ADMIN_KEC  = SOURCE_DIR / "index" / "batas_kecamatan.geojson"
SUNGAI     = SOURCE_DIR / "index" / "kab_sungai.geojson"
KRB        = SOURCE_DIR / "index" / "kab_krb.geojson"
DAFTAR_DESA = SOURCE_DIR / "index" / "daftar_desa.json"

EPSG = 4326


# ------------------------------------------------------------------
# 1. Koneksi & helper
# ------------------------------------------------------------------
def open_db(db_path: Path, spatialite: bool = True) -> sqlite3.Connection:
    """Buka koneksi SQLite dengan PRAGMA optimal + (opsional) SpatiaLite."""
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path))
    conn.execute("PRAGMA journal_mode = WAL;")
    conn.execute("PRAGMA synchronous = NORMAL;")
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA cache_size = -32000;")
    if spatialite:
        try:
            conn.enable_load_extension(True)
            conn.load_extension("mod_spatialite")
            conn.execute("SELECT InitSpatialMetaData(1);")
        except Exception as e:  # noqa: BLE001
            print(f"[WARN] SpatiaLite gagal dimuat: {e}")
            print("       Geometri akan disimpan sebagai GeoJSON TEXT (tanpa SpatiaLite).")
    return conn


def _pt(c) -> str:
    """Format titik koordinat (toleran terhadap [x,y] dan [x,y,z])."""
    return f"{c[0]} {c[1]}"


def _polygon_wkt(coords) -> str:
    """WKT POLYGON dari rings (toleran 3D)."""
    parts = []
    for ring in coords:
        parts.append("(" + ", ".join(_pt(c) for c in ring) + ")")
    return "POLYGON(" + ", ".join(parts) + ")"


def _multipolygon_wkt(coords) -> str:
    """WKT MULTIPOLYGON dari list of polygons."""
    polys = []
    for poly in coords:
        parts = []
        for ring in poly:
            parts.append("(" + ", ".join(_pt(c) for c in ring) + ")")
        polys.append("(" + ", ".join(parts) + ")")
    return "MULTIPOLYGON(" + ", ".join(polys) + ")"


def geojson_to_wkt(geometry: dict) -> str:
    """Konversi objek geometry GeoJSON → WKT (bisa &quot;WKT kosong&quot;).

    Mendukung: Point, MultiPoint, LineString, MultiLineString,
    Polygon, MultiPolygon, GeometryCollection (patch 2D). Toleran 3D.
    Untuk GeometryCollection, semua sub-geometri dipaksa jadi satu
    MultiPolygon (jika memungkinkan) agar valid pada kolom MULTIPOLYGON.
    """
    if geometry is None:
        return "GEOMETRYCOLLECTION EMPTY"

    gtype = geometry.get("type")
    coords = geometry.get("coordinates", []) or []
    geom_final = geometry

    # GeometryCollection → tarik sub-geometri poligon (drop point/line)
    if gtype == "GeometryCollection":
        polys = [g for g in geometry.get("geometries", []) if g.get("type") in ("Polygon", "MultiPolygon")]
        if not polys:
            return "GEOMETRYCOLLECTION EMPTY"
        # gabungkan semua rings jadi satu MultiPolygon
        all_polys = []
        for g in polys:
            if g["type"] == "Polygon":
                all_polys.append([g["coordinates"]])
            else:  # MultiPolygon
                all_polys.append(g["coordinates"])
        return _multipolygon_wkt(all_polys)

    if gtype == "Point":
        return f"POINT({_pt(coords)})"
    if gtype == "MultiPoint":
        return "MULTIPOINT(" + ", ".join(_pt(c) for c in coords) + ")"
    if gtype == "LineString":
        return "LINESTRING(" + ", ".join(_pt(c) for c in coords) + ")"
    if gtype == "MultiLineString":
        parts = ["(" + ", ".join(_pt(c) for c in line) + ")" for line in coords]
        return "MULTILINESTRING(" + ", ".join(parts) + ")"
    if gtype == "Polygon":
        return _polygon_wkt(coords)
    if gtype == "MultiPolygon":
        return _multipolygon_wkt(coords)

    raise ValueError(f"Tipe geometri tidak didukung: {gtype}")


def load_geojson(path: Path) -> dict:
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def bbox_of_geometry(geometry: dict) -> tuple[float, float, float, float]:
    """Hitung bbox kasar [minx, miny, maxx, maxy] dari geometri GeoJSON."""
    xs, ys = [], []
    if geometry is None:
        raise ValueError("Geometri null")

    gtype = geometry.get("type")
    if gtype == "GeometryCollection":
        # bbox = gabungan bbox semua sub-geometri
        for g in geometry.get("geometries", []):
            try:
                bx1, by1, bx2, by2 = bbox_of_geometry(g)
                xs += [bx1, bx2]
                ys += [by1, by2]
            except ValueError:
                continue
        if not xs:
            raise ValueError("GeometryCollection kosong")
        return min(xs), min(ys), max(xs), max(ys)

    def walk(c):
        if isinstance(c, (int, float)):
            return
        if not isinstance(c, (list, tuple)) or len(c) == 0:
            return
        if isinstance(c[0], (int, float)):
            xs.append(c[0])
            ys.append(c[1])
            return
        for sub in c:
            walk(sub)

    walk(geometry.get("coordinates", []))
    if not xs:
        raise ValueError("Geometri kosong / tidak bisa dihitung bbox-nya")
    return min(xs), min(ys), max(xs), max(ys)


# ------------------------------------------------------------------
# 2. Pembuatan tabel
# ------------------------------------------------------------------
def create_tables(conn: sqlite3.Connection, spatialite: bool):
    cur = conn.cursor()

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS admin_boundaries (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            kode_wilayah TEXT UNIQUE NOT NULL,
            nama TEXT NOT NULL,
            level TEXT CHECK(level IN ('kabupaten', 'kecamatan', 'desa')) NOT NULL,
            parent_kode TEXT,
            luas_km2 REAL,
            elevasi_min_m REAL,
            elevasi_max_m REAL,
            elevasi_mean_m REAL,
            hand_mean_m REAL,
            s1_freq_max REAL,
            bbox_minx REAL, bbox_miny REAL, bbox_maxx REAL, bbox_maxy REAL,
            updated_at TEXT DEFAULT (datetime('now')),
            geom_geojson TEXT
        );
        """
    )
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS hydrology_features (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            feature_code TEXT UNIQUE NOT NULL,
            nama_sungai TEXT NOT NULL,
            kategori TEXT CHECK(kategori IN
              ('sub_das','sungai_utama','anak_sungai','kanal_irigasi')) NOT NULL,
            orde_sungai INTEGER,
            panjang_km REAL,
            kecamatan TEXT,
            sub_das TEXT,
            keterangan TEXT,
            geom_geojson TEXT
        );
        """
    )
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS kawasan_risiko (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            kategori TEXT NOT NULL,
            luas_ha REAL,
            jumlah_poligon INTEGER,
            sumber TEXT,
            geom_geojson TEXT
        );
        """
    )
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS map_layers (
            id TEXT PRIMARY KEY,
            group_name TEXT NOT NULL,
            title TEXT NOT NULL,
            source_type TEXT CHECK(source_type IN
              ('pmtiles','raster_xyz','cog','geojson_api')) NOT NULL,
            source_url TEXT NOT NULL,
            source_layer TEXT,
            default_visible INTEGER DEFAULT 0,
            default_opacity REAL DEFAULT 0.8,
            min_zoom INTEGER DEFAULT 8,
            max_zoom INTEGER DEFAULT 18,
            legend_json TEXT,
            sort_order INTEGER DEFAULT 0
        );
        """
    )

    if spatialite:
        # Kolom geometri SpatiaLite (WGS84 / EPSG:4326)
        for table, gtype in [
            ("admin_boundaries", "MULTIPOLYGON"),
            ("hydrology_features", "GEOMETRY"),
            ("kawasan_risiko", "MULTIPOLYGON"),
        ]:
            try:
                cur.execute(
                    "SELECT AddGeometryColumn(?, 'geom', ?, ?, 'XY');",
                    (table, EPSG, gtype),
                )
            except sqlite3.OperationalError:
                # Kolom sudah ada (idempotent re-run)
                pass

        cur.execute("SELECT CreateSpatialIndex('admin_boundaries', 'geom');")
        cur.execute("SELECT CreateSpatialIndex('hydrology_features', 'geom');")
        cur.execute("SELECT CreateSpatialIndex('kawasan_risiko', 'geom');")

    # Migrasi idempotent: DB lama (pra-kecamatan) perlu kolom kecamatan.
    cols = {r[1] for r in cur.execute("PRAGMA table_info(hydrology_features);")}
    if "kecamatan" not in cols:
        cur.execute("ALTER TABLE hydrology_features ADD COLUMN kecamatan TEXT;")

    cur.execute("CREATE INDEX IF NOT EXISTS idx_admin_nama ON admin_boundaries(nama);")
    cur.execute("CREATE INDEX IF NOT EXISTS idx_admin_level ON admin_boundaries(level);")
    cur.execute("CREATE INDEX IF NOT EXISTS idx_hydro_kategori ON hydrology_features(kategori);")
    cur.execute("CREATE INDEX IF NOT EXISTS idx_hydro_kecamatan ON hydrology_features(kecamatan);")

    conn.commit()


# ------------------------------------------------------------------
# 3. Impor admin_boundaries (desa & kecamatan)
# ------------------------------------------------------------------
KODE_KAB = "33.04"          # Kode Kemendagri Kab. Banjarnegara
KEC_CODE: dict[str, str] = {}  # nama_kec → kode kecamatan (33.04.XX)


def build_kec_code_map(kec_geojson: dict) -> dict[str, str]:
    """Buat pemetaan nama kecamatan → kode Kemendagri resmi '33.04.XX'.

    Kode resmi Permendagri 2024 (Kab. Banjarnegara, Jawa Tengah).
    Tidak bergantung pada urutan fitur; kunci = nama kecamatan.
    """
    # nama kec → kode kecamatan resmi
    KODE_RESMI = {
        "Susukan": "33.04.01",
        "Purwareja Klampok": "33.04.02",
        "Purwarejaklampok": "33.04.02",
        "Mandiraja": "33.04.03",
        "Purwanegara": "33.04.04",
        "Bawang": "33.04.05",
        "Banjarnegara": "33.04.06",
        "Pagedongan": "33.04.07",
        "Sigaluh": "33.04.08",
        "Madukara": "33.04.09",
        "Banjarmangu": "33.04.10",
        "Wanadadi": "33.04.11",
        "Rakit": "33.04.12",
        "Punggelan": "33.04.13",
        "Karangkobar": "33.04.14",
        "Pagentan": "33.04.15",
        "Pejawaran": "33.04.16",
        "Batur": "33.04.17",
        "Wanayasa": "33.04.18",
        "Kalibening": "33.04.19",
        "Pandanarum": "33.04.20",
    }

    mapping = {}
    for feat in kec_geojson["features"]:
        nama_raw = feat["properties"].get("kecamatan") or ""
        # normalisasi: hilangkan spasi berlebih & lowercase untuk matching
        nama_key = " ".join(nama_raw.strip().split())
        code = KODE_RESMI.get(nama_key) or KODE_RESMI.get(
            nama_key.replace(" ", "").lower(), None
        )
        if code is None:
            # fallback: cari kecocokan tanpa spasi
            for k, v in KODE_RESMI.items():
                if k.replace(" ", "").lower() == nama_key.replace(" ", "").lower():
                    code = v
                    break
        mapping[nama_raw.strip()] = code or f"{KODE_KAB}.00"
    return mapping


def import_admin(conn: sqlite3.Connection, spatialite: bool):
    cur = conn.cursor()
    print("[ETL] Import admin_boundaries ...")

    kec_data = load_geojson(ADMIN_KEC)
    desa_data = load_geojson(ADMIN_DESA)
    global KEC_CODE
    KEC_CODE = build_kec_code_map(kec_data)

    geom_col = "geom" if spatialite else "geom_geojson"

    # Kecamatan
    for feat in kec_data["features"]:
        p = feat["properties"]
        nama = (p.get("kecamatan") or "").strip()
        luas_km2 = (p.get("luas_ha_geo") or 0) / 100.0
        bbox = bbox_of_geometry(feat["geometry"])
        kode = KEC_CODE[nama]

        wkt = geojson_to_wkt(feat["geometry"])
        if spatialite:
            cur.execute(
                f"""
                INSERT OR REPLACE INTO admin_boundaries
                  (kode_wilayah, nama, level, parent_kode, luas_km2,
                   bbox_minx, bbox_miny, bbox_maxx, bbox_maxy, geom)
                VALUES (?, ?, 'kecamatan', ?, ?, ?, ?, ?, ?,
                        GeomFromText(?, ?));
                """,
                (kode, nama, KODE_KAB, luas_km2,
                 bbox[0], bbox[1], bbox[2], bbox[3], wkt, EPSG),
            )
        else:
            cur.execute(
                """
                INSERT OR REPLACE INTO admin_boundaries
                  (kode_wilayah, nama, level, parent_kode, luas_km2,
                   bbox_minx, bbox_miny, bbox_maxx, bbox_maxy, geom_geojson)
                VALUES (?, ?, 'kecamatan', ?, ?, ?, ?, ?, ?, ?);
                """,
                (kode, nama, KODE_KAB, luas_km2,
                 bbox[0], bbox[1], bbox[2], bbox[3],
                 json.dumps(feat["geometry"])),
            )

    # Desa
    seq: dict[str, int] = {}
    for feat in desa_data["features"]:
        p = feat["properties"]
        nama_desa = (p.get("desa") or p.get("nama") or "").strip()
        nama_kec = (p.get("kecamatan") or "").strip()
        luas_km2 = (p.get("luas_ha_geo") or 0) / 100.0
        kode_kec = KEC_CODE.get(nama_kec, "")

        # Kode desa: 33.04.XX.YYYY (YYYY urutan per kecamatan)
        seq[nama_kec] = seq.get(nama_kec, 0) + 1
        kode_desa = f"{kode_kec}.{seq[nama_kec]:04d}"

        bbox = bbox_of_geometry(feat["geometry"])
        wkt = geojson_to_wkt(feat["geometry"])

        if spatialite:
            cur.execute(
                """
                INSERT OR REPLACE INTO admin_boundaries
                  (kode_wilayah, nama, level, parent_kode, luas_km2,
                   bbox_minx, bbox_miny, bbox_maxx, bbox_maxy, geom)
                VALUES (?, ?, 'desa', ?, ?, ?, ?, ?, ?,
                        GeomFromText(?, ?));
                """,
                (kode_desa, nama_desa, kode_kec, luas_km2,
                 bbox[0], bbox[1], bbox[2], bbox[3], wkt, EPSG),
            )
        else:
            cur.execute(
                """
                INSERT OR REPLACE INTO admin_boundaries
                  (kode_wilayah, nama, level, parent_kode, luas_km2,
                   bbox_minx, bbox_miny, bbox_maxx, bbox_maxy, geom_geojson)
                VALUES (?, ?, 'desa', ?, ?, ?, ?, ?, ?, ?);
                """,
                (kode_desa, nama_desa, kode_kec, luas_km2,
                 bbox[0], bbox[1], bbox[2], bbox[3],
                 json.dumps(feat["geometry"])),
            )

    conn.commit()
    print(f"       {len(kec_data['features'])} kecamatan + {len(desa_data['features'])} desa terimpor.")


# ------------------------------------------------------------------
# 4. Impor hydrology_features (sungai)
# ------------------------------------------------------------------
def classify_river(remark: str | None, nama: str) -> str:
    """Klasifikasi kategori sungai.

    Prioritas sumber:
      1. REMARK (atribut otoritatif BIG/SIMTARU):
         - "Sungai Satu Garis"      → sungai_utama (alur permanen garis tunggal)
         - "Sungai Musiman"         → anak_sungai musiman (alur intermitten)
         - "Garis Tepi Perairan..." → badan air / tepi perairan
      2. Fallback nama bila REMARK kosong: nama sungai besar → sungai_utama.

    Catatan: kategori memakai enum terbatas dari skema, sehingga alur musiman
    dipetakan ke "anak_sungai" dan diberi keterangan via kolom keterangan (REMARK).
    """
    r = (remark or "").strip().lower()
    if "satu garis" in r:
        return "sungai_utama"
    if "musiman" in r:
        return "anak_sungai"
    if "irigasi" in r or "kanal" in r:
        return "kanal_irigasi"

    # Fallback bila REMARK kosong/NULL: heuristik nama sungai besar.
    nama_upper = (nama or "").upper()
    utama_keywords = ["SERAYU", "MERA WU", "MERAWU", "TULIS", "SAPI",
                      "URANG", "PEKACANGAN"]
    if any(k in nama_upper for k in utama_keywords):
        return "sungai_utama"
    return "anak_sungai"


# Nama-nama sungai utama yang menjadi sub-DAS di DAS Serayu (Banjarnegara).
# Diambil dari NAMOBJ pada tataruang2/geojson/index/kab_sungai.geojson.
# Tanpa data topologi aliran, sub-DAS hanya dapat diturunkan dari nama sungai.
SUB_DAS_ALIASES = {
    "SERAYU": "DAS Serayu",
    "MERAWU": "DAS Merawu",
    "MRAWU": "DAS Merawu",
    "TULIS": "DAS Tulis",
    "SAPI": "DAS Sapi",
    "URANG": "DAS Urang",
    "PEKACANGAN": "DAS Pekacangan",
    "PEKACANG": "DAS Pekacangan",
    "TENGAH": "DAS Tengah",
}


def derive_sub_das(nama: str) -> str:
    """Turunkan `sub_das` dari nama sungai (NAMOBJ) yang ada di source GeoJSON.

    Karena data batas DAS resmi tidak tersedia (Gap #5), sub-DAS diturunkan dari
    nama tributari utama. Ruas sungai utama (Serayu, Merawu, dsb.) diberi sub-DAS
    sesuai namanya; tributari kecil yang tidak bernama utama dikelompokkan ke
    "DAS Serayu" (seluruh kabupaten berada di DAS Serayu).
    """
    nama_upper = (nama or "").upper()
    # cocokkan alias secara token agar "KALI MRAWU" → Merawu
    for key, val in SUB_DAS_ALIASES.items():
        if key in nama_upper:
            return val
    return "DAS Serayu"


def import_hydrology(conn: sqlite3.Connection, spatialite: bool):
    cur = conn.cursor()
    print("[ETL] Import hydrology_features ...")
    data = load_geojson(SUNGAI)

    for i, feat in enumerate(data["features"], start=1):
        p = feat["properties"]
        nama = (p.get("NAMOBJ") or f"Sungai {i}").strip()
        remark = p.get("REMARK")
        kategori = classify_river(remark, nama)
        panjang = p.get("panjang_km_geo")
        kec = p.get("kecamatan") or None
        # sub_das diturunkan dari nama sungai (bukan dari batas DAS eksternal).
        subject_nama = p.get("NAMOBJ") or nama
        sub_das = derive_sub_das(subject_nama)
        feature_code = f"RVR-{i:05d}"

        wkt = geojson_to_wkt(feat["geometry"])

        if spatialite:
            cur.execute(
                """
                INSERT OR REPLACE INTO hydrology_features
                  (feature_code, nama_sungai, kategori, panjang_km, kecamatan,
                   sub_das, keterangan, geom)
                VALUES (?, ?, ?, ?, ?, ?, ?, GeomFromText(?, ?));
                """,
                (feature_code, nama, kategori, panjang, kec, sub_das, remark,
                 wkt, EPSG),
            )
        else:
            cur.execute(
                """
                INSERT OR REPLACE INTO hydrology_features
                  (feature_code, nama_sungai, kategori, panjang_km, kecamatan,
                   sub_das, keterangan, geom_geojson)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?);
                """,
                (feature_code, nama, kategori, panjang, kec, sub_das, remark,
                 json.dumps(feat["geometry"])),
            )

    conn.commit()
    print(f"       {len(data['features'])} ruas sungai terimpor.")


# ------------------------------------------------------------------
# 5. Impor kawasan_risiko (KRB)
# ------------------------------------------------------------------
def import_krb(conn: sqlite3.Connection, spatialite: bool):
    cur = conn.cursor()
    print("[ETL] Import kawasan_risiko (KRB) ...")
    # Idempotensi: bersihkan data KRB lama sebelum import ulang
    cur.execute("DELETE FROM kawasan_risiko;")
    data = load_geojson(KRB)

    for feat in data["features"]:
        p = feat["properties"]
        kategori = p.get("kategori") or ""
        luas_ha = p.get("luas_ha")
        jml = p.get("jumlah_poligon")
        wkt = geojson_to_wkt(feat["geometry"])

        if spatialite:
            cur.execute(
                """
                INSERT OR REPLACE INTO kawasan_risiko
                  (kategori, luas_ha, jumlah_poligon, sumber, geom)
                VALUES (?, ?, ?, 'SIMTARU KRB', GeomFromText(?, ?));
                """,
                (kategori, luas_ha, jml, wkt, EPSG),
            )
        else:
            cur.execute(
                """
                INSERT OR REPLACE INTO kawasan_risiko
                  (kategori, luas_ha, jumlah_poligon, sumber, geom_geojson)
                VALUES (?, ?, ?, 'SIMTARU KRB', ?);
                """,
                (kategori, luas_ha, jml, json.dumps(feat["geometry"])),
            )

    conn.commit()
    print(f"       {len(data['features'])} kategori KRB terimpor.")


# ------------------------------------------------------------------
# 6. Seed map_layers (katalog layer default)
# ------------------------------------------------------------------
DEFAULT_LAYERS = [
    ("admin_kec", "Batas Administrasi", "Batas Kecamatan", "pmtiles",
     "/tiles/admin.pmtiles", "admin_kec", 1, 0.5, 8, 15, 10),
    ("admin_desa", "Batas Administrasi", "Batas Desa", "pmtiles",
     "/tiles/admin.pmtiles", "admin_desa", 0, 0.6, 10, 16, 20),
    ("hydro_sungai", "Sungai & Hidrologi", "Jaringan Sungai Serayu", "pmtiles",
     "/tiles/hydro.pmtiles", "rivers", 1, 0.8, 9, 18, 30),
    ("krb_banjir", "Tata Ruang & Risiko", "Kawasan Rawan Banjir (KRB)", "pmtiles",
     "/tiles/krb.pmtiles", "krb_banjir", 0, 0.55, 10, 17, 40),
    ("pola_ruang", "Tata Ruang & Risiko", "Pola Ruang RTRW", "pmtiles",
     "/tiles/pola_ruang.pmtiles", "pola_ruang", 0, 0.4, 10, 16, 50),
    ("hand_merit", "Elevasi & Topografi", "HAND (Kedalaman Relatif Drainase)",
     "raster_xyz", "/tiles/hand_merit/{z}/{x}/{y}.png", None, 0, 0.7, 8, 18, 60),
    ("dem_terrain", "Elevasi & Topografi", "Terrain / DEM 3D (GLO-30)",
     "raster_xyz", "/tiles/dem_terrain_rgb/{z}/{x}/{y}.png", None, 0, 1.0, 5, 15, 70),
    ("s1_freq", "Historis Genangan Satelit", "Frekuensi Genangan Sentinel-1",
     "raster_xyz", "/tiles/s1_freq/{z}/{x}/{y}.png", None, 0, 0.6, 8, 16, 80),
]


def seed_layers(conn: sqlite3.Connection):
    cur = conn.cursor()
    print("[ETL] Seed map_layers ...")
    cur.executemany(
        """
        INSERT OR REPLACE INTO map_layers
          (id, group_name, title, source_type, source_url, source_layer,
           default_visible, default_opacity, min_zoom, max_zoom, sort_order)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
        """,
        DEFAULT_LAYERS,
    )
    conn.commit()


# ------------------------------------------------------------------
# Main
# ------------------------------------------------------------------
def main():
    # Deteksi spatialite
    spatialite = True
    try:
        import ctypes.util
        _ = ctypes.util.find_library("mod_spatialite") or ctypes.util.find_library("spatialite")
    except Exception:  # noqa: BLE001
        pass

    conn = open_db(DB_PATH, spatialite=spatialite)

    try:
        create_tables(conn, spatialite=spatialite)
    except sqlite3.OperationalError as e:
        print(f"[ERR] Pembuatan tabel/spatialite gagal: {e}")
        spatialite = False
        conn.close()
        conn = open_db(DB_PATH, spatialite=False)
        create_tables(conn, spatialite=False)

    import_admin(conn, spatialite=spatialite)
    import_hydrology(conn, spatialite=spatialite)
    import_krb(conn, spatialite=spatialite)
    seed_layers(conn)

    # Verifikasi
    cur = conn.cursor()
    n_admin = cur.execute("SELECT COUNT(*) FROM admin_boundaries;").fetchone()[0]
    n_hydro = cur.execute("SELECT COUNT(*) FROM hydrology_features;").fetchone()[0]
    n_krb = cur.execute("SELECT COUNT(*) FROM kawasan_risiko;").fetchone()[0]
    n_layers = cur.execute("SELECT COUNT(*) FROM map_layers;").fetchone()[0]
    cur.execute("ANALYZE;")  # optimasi query planner setelah bulk-import

    print("\n===== HASIL IMPORT =====")
    print(f"admin_boundaries   : {n_admin}")
    print(f"hydrology_features : {n_hydro}")
    print(f"kawasan_risiko     : {n_krb}")
    print(f"map_layers         : {n_layers}")
    print(f"Database           : {DB_PATH}")

    conn.commit()
    conn.close()


if __name__ == "__main__":
    main()
