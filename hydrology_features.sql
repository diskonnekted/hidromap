CREATE TABLE hydrology_features (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    feature_code TEXT UNIQUE NOT NULL,
    nama_sungai TEXT NOT NULL,               -- Contoh: Sungai Serayu, Kali Merawu
    kategori TEXT CHECK(kategori IN ('sub_das', 'sungai_utama', 'anak_sungai', 'kanal_irigasi')) NOT NULL,
    orde_sungai INTEGER,
    panjang_km REAL,
    sub_das TEXT,
    keterangan TEXT
);

SELECT AddGeometryColumn('hydrology_features', 'geom', 4326, 'GEOMETRY', 'XY');
SELECT CreateSpatialIndex('hydrology_features', 'geom');
