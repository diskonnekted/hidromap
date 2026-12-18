-- seed_map_layers.sql
-- Isi awal katalog layer (map_layers) untuk Flood Intelligence Platform Banjarnegara.
-- Grup: 'Batas Administrasi', 'Sungai & Hidrologi', 'Elevasi & Topografi',
--       'Historis Genangan Satelit', 'Tata Ruang & Risiko'

INSERT OR REPLACE INTO map_layers
  (id, group_name, title, source_type, source_url, source_layer,
   default_visible, default_opacity, min_zoom, max_zoom, sort_order)
VALUES
  ('admin_kec', 'Batas Administrasi', 'Batas Kecamatan',
   'pmtiles', '/tiles/admin.pmtiles', 'admin_kec', 1, 0.5, 8, 15, 10),
  ('admin_desa', 'Batas Administrasi', 'Batas Desa',
   'pmtiles', '/tiles/admin.pmtiles', 'admin_desa', 0, 0.6, 10, 16, 20),

  ('hydro_sungai', 'Sungai & Hidrologi', 'Jaringan Sungai Serayu',
   'pmtiles', '/tiles/hydro.pmtiles', 'rivers', 1, 0.8, 9, 18, 30),
  ('krb_banjir', 'Tata Ruang & Risiko', 'Kawasan Rawan Banjir (KRB)',
   'pmtiles', '/tiles/krb.pmtiles', 'krb_banjir', 0, 0.55, 10, 17, 40),
  ('pola_ruang', 'Tata Ruang & Risiko', 'Pola Ruang RTRW',
   'pmtiles', '/tiles/pola_ruang.pmtiles', 'pola_ruang', 0, 0.4, 10, 16, 50),

  ('hand_merit', 'Elevasi & Topografi', 'HAND (Kedalaman Relatif Drainase)',
   'raster_xyz', '/tiles/hand_merit/{z}/{x}/{y}.png', NULL, 0, 0.7, 8, 18, 60),
  ('dem_terrain', 'Elevasi & Topografi', 'Terrain / DEM 3D (GLO-30)',
   'raster_xyz', '/tiles/dem_terrain_rgb/{z}/{x}/{y}.png', NULL, 0, 1.0, 5, 15, 70),

  ('s1_freq', 'Historis Genangan Satelit', 'Frekuensi Genangan Sentinel-1',
   'raster_xyz', '/tiles/s1_freq/{z}/{x}/{y}.png', NULL, 0, 0.6, 8, 16, 80);
