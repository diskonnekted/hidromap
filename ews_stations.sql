CREATE TABLE ews_stations (
    station_id TEXT PRIMARY KEY,             -- Contoh: 'AWLR-SERAYU-01'
    nama_pos TEXT NOT NULL,
    tipe TEXT CHECK(tipe IN ('AWLR', 'AWS', 'COMBINED')) NOT NULL,
    sub_das TEXT,
    desa_kode TEXT REFERENCES admin_boundaries(kode_wilayah),
    ambang_waspada_cm REAL,
    ambang_siaga_cm REAL,
    ambang_awas_cm REAL,
    status_aktif INTEGER DEFAULT 1
);

SELECT AddGeometryColumn('ews_stations', 'geom', 4326, 'POINT', 'XY');

CREATE TABLE ews_readings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    station_id TEXT NOT NULL REFERENCES ews_stations(station_id),
    recorded_at TEXT NOT NULL,               -- ISO 8601 UTC timestamp
    water_level_cm REAL,
    rainfall_mm REAL,
    battery_volt REAL,
    status_siaga TEXT CHECK(status_siaga IN ('NORMAL', 'WASPADA', 'SIAGA', 'AWAS'))
);

CREATE INDEX idx_ews_station_time ON ews_readings(station_id, recorded_at DESC);
