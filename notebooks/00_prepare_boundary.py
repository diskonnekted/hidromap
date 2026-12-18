#!/usr/bin/env python3
"""Konversi kabupaten_boundary.json (format ring EWS ke GeoJSON standar + mask)."""
import json
from pathlib import Path

SRC = Path("/media/diskonekted/NVME1/ews-black-dashboard/data/kabupaten_boundary.json")
OUT_DIR = Path("/media/diskonekted/NVME1/esmap/data/raw")
OUT_DIR.mkdir(parents=True, exist_ok=True)

d = json.loads(SRC.read_text())
ring = d["ring"]  # [ [ [x,y,z], ... ] ] — satu ring outer

# Buang komponen ke-3 (z) agar 2D
def clean(c):
    if isinstance(c[0], (int, float)):
        return [c[0], c[1]]
    return [clean(x) for x in c]

poly = clean(ring)

# 1) Boundary GeoJSON — LineString (ring tertutup), agar bisa dirender sebagai
#    `line` layer MapLibre dengan kontrol line-width penuh.
#    (Polygon + `line` layer di MapLibre tidak menghasilkan outline tebal.)
ls_coords = poly[0]  # ring outer sudah tertutup
if ls_coords[0] != ls_coords[-1]:
    ls_coords = ls_coords + [ls_coords[0]]  # pastikan tertutup
boundary_fc = {
    "type": "FeatureCollection",
    "features": [{
        "type": "Feature",
        "properties": {"nama": "Kabupaten Banjarnegara", "level": "kabupaten"},
        "geometry": {"type": "LineString", "coordinates": ls_coords},
    }],
}
(OUT_DIR / "bna_kabupaten.geojson").write_text(
    json.dumps(boundary_fc, ensure_ascii=False), encoding="utf-8")

# 2) Mask GeoJSON (dunia di luar Banjarnegara) — outer box + hole Banjarnegara
box = [[
    [107.5, -9.5], [112.0, -9.5], [112.0, -5.5], [107.5, -5.5], [107.5, -9.5],
]]
mask_mp = {"type": "MultiPolygon", "coordinates": [box + poly]}
mask_fc = {
    "type": "FeatureCollection",
    "features": [{
        "type": "Feature",
        "properties": {"nama": "Mask luar Banjarnegara"},
        "geometry": mask_mp,
    }],
}
(OUT_DIR / "bna_mask.geojson").write_text(
    json.dumps(mask_fc, ensure_ascii=False), encoding="utf-8")

print("OK ->", OUT_DIR / "bna_kabupaten.geojson")
print("OK ->", OUT_DIR / "bna_mask.geojson")
