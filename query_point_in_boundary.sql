SELECT 
    kode_wilayah, nama, level, luas_km2, 
    elevasi_mean_m, hand_mean_m, s1_freq_max
FROM admin_boundaries
WHERE level = 'desa'
  AND ROWID IN (
      SELECT ROWID FROM SpatialIndex 
      WHERE f_table_name = 'admin_boundaries' 
        AND search_frame = MakePoint(:lon, :lat, 4326)
  )
  AND ST_Contains(geom, MakePoint(:lon, :lat, 4326))
LIMIT 1;
