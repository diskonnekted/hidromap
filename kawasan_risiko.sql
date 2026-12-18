-- kawasan_risiko.sql
-- BONUS: Kawasan Rawan Bencana (KRB) — sumber SIMTARU Kab. Banjarnegara
-- File sumber: tataruang2/geojson/index/kab_krb.geojson
-- Kategori: 'banjir' (7.127 ha), 'gerakan_tanah' (10.094 ha), 'letusan' (1.811 ha)

CREATE TABLE kawasan_risiko (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kategori TEXT NOT NULL,                 -- banjir | gerakan_tanah | letusan
    luas_ha REAL,                           -- luas per kategori (geodesik)
    jumlah_poligon INTEGER,                 -- banyak poligon dalam kategori
    sumber TEXT,                            -- 'SIMTARU KRB'
    geom_geojson TEXT                       -- fallback jika SpatiaLite tidak tersedia
);

-- Kolom geometri SpatiaLite (WGS84 / EPSG:4326)
SELECT AddGeometryColumn('kawasan_risiko', 'geom', 4326, 'MULTIPOLYGON', 'XY');
SELECT CreateSpatialIndex('kawasan_risiko', 'geom');
CREATE INDEX idx_krb_kategori ON kawasan_risiko(kategori);
