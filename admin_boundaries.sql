CREATE TABLE admin_boundaries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kode_wilayah TEXT UNIQUE NOT NULL,       -- Kode Kemendagri (misal: 33.04.06.2001)
    nama TEXT NOT NULL,                      -- Nama Desa / Kecamatan
    level TEXT CHECK(level IN ('kabupaten', 'kecamatan', 'desa')) NOT NULL,
    parent_kode TEXT,                        -- Referensi ke kode_wilayah induk
    luas_km2 REAL,
    elevasi_min_m REAL,
    elevasi_max_m REAL,
    elevasi_mean_m REAL,
    hand_mean_m REAL,                        -- Rata-rata tinggi relatif terhadap sungai terdekat
    s1_freq_max REAL,                        -- Rasio frekuensi genangan tertinggi di wilayah ini
    bbox_minx REAL,
    bbox_miny REAL,
    bbox_maxx REAL,
    bbox_maxy REAL,
    updated_at TEXT DEFAULT (datetime('now'))
);

-- Menambahkan kolom geometri SpatiaLite (WGS84 / EPSG:4326)
SELECT AddGeometryColumn('admin_boundaries', 'geom', 4326, 'MULTIPOLYGON', 'XY');
SELECT CreateSpatialIndex('admin_boundaries', 'geom');
CREATE INDEX idx_admin_nama ON admin_boundaries(nama);
CREATE INDEX idx_admin_level ON admin_boundaries(level);
