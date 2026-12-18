CREATE TABLE map_layers (
    id TEXT PRIMARY KEY,                     -- Contoh: 'hand_merit', 's1_freq_ratio'
    group_name TEXT NOT NULL,                -- 'Batas Administrasi', 'Sungai & Hidrologi', 'Elevasi & Topografi'
    title TEXT NOT NULL,
    source_type TEXT CHECK(source_type IN ('pmtiles', 'raster_xyz', 'cog', 'geojson_api')) NOT NULL,
    source_url TEXT NOT NULL,                -- Path relatif atau URL endpoint
    source_layer TEXT,                       -- Nama layer internal jika menggunakan PMTiles
    default_visible INTEGER DEFAULT 0,       -- 1 = aktif saat awal buka, 0 = nonaktif
    default_opacity REAL DEFAULT 0.8,
    min_zoom INTEGER DEFAULT 8,
    max_zoom INTEGER DEFAULT 18,
    legend_json TEXT,                        -- JSON array warna dan label legenda
    sort_order INTEGER DEFAULT 0
);
