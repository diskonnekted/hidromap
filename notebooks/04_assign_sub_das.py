#!/usr/bin/env python3
"""
04_assign_sub_das.py — Batch assignment kolom `sub_das` pada hydrology_features.

Gap #5 DATA_INVENTORY: atribut sub-DAS (sub-watershed) belum tersedia dari drive.
Data batas DAS/sub-DAS resmi bersumber eksternal:
  - BPDAS Serayu-Opak-Progo (Kementerian LHK)
  - KLHK / platform SIII (Sistem Informasi ... )
  - Kementerian PUPR (data WSA — Wilayah Sungai A

Script ini melakukan SPATIAL JOIN titik-titik perwakilan setiap ruas sungai
(centroid geometrinya) terhadap poligon batas sub-DAS yang diberikan pengguna,
lalu menuliskan atribut `sub_das` ke tabel hydrology_features.

Sifat: IDEMPOTENT — dapat dijalankan ulang; kolom sub_das akan ditimpa (overwrite)
hanya untuk ruas yang cocok dengan poligon, sehingga dapat dijalankan bertahap
(batch per batch).

PENGGUNAAN:
    python3 notebooks/04_assign_sub_das.py \
        --das data/raw/bna_sub_das.geojson \
        --name-field NAMA_DAS \
        [--db data/sqlite/flood_banjarnegara.db] \
        [--dry-run]
"""

import argparse
import json
import sqlite3
import sys
from pathlib import Path


# ------------------------------------------------------------------
# Fallback point-in-polygon (ray casting) — runtime stdlib saja.
# (SpatiaLite ST_Within tidak tersedia bila mod_spatialite.so belum terpasang.)
# ------------------------------------------------------------------
def _point_in_ring(x: float, y: float, ring: list) -> bool:
    inside = False
    n = len(ring)
    j = n - 1
    for i in range(n):
        xi, yi = ring[i][0], ring[i][1]
        xj, yj = ring[j][0], ring[j][1]
        if (yi > y) != (yj > y) and (
            x < (xj - xi) * (y - yi) / (yj - yi) + xi
        ):
            inside = not inside
        j = i
    return inside


def point_in_polygon(x: float, y: float, polygon: dict) -> bool:
    """Polygon/MultiPolygon GeoJSON; asumsi koordinat [x, y] atau [x, y, z]."""
    geom_type = polygon.get("type")
    coords = polygon.get("coordinates") or []

    rings = []
    if geom_type == "Polygon":
        rings = coords
    elif geom_type == "MultiPolygon":
        rings = [ring for poly in coords for ring in poly]
    else:  # GeometryCollection / unsupported
        return False

    # Uji tiap bagian. (Cukup cek ring luar; abaikan hole untuk kesederhanaan.)
    for ring in rings:
        if not ring:
            continue
        if _point_in_ring(x, y, ring):
            return True
    return False


def bbox_of_geometry(geom: dict) -> tuple | None:
    """Return (minx, miny, maxx, maxy) dari geometry GeoJSON."""
    coords = []
    if geom.get("type") == "Point":
        coords = [geom["coordinates"]]
    else:
        stack = [(geom.get("type"), geom.get("coordinates") or [])]
        while stack:
            typ, c = stack.pop()
            if not c:
                continue
            if isinstance(c[0], (int, float)):
                coords.append(c[:2])
            elif isinstance(c[0], str):
                continue  # skip marker seperti "Z"
            else:
                for item in c:
                    if isinstance(item, list):
                        stack.append((typ, item))
    if not coords:
        return None
    xs = [p[0] for p in coords if len(p) > 0]
    ys = [p[1] for p in coords if len(p) > 1]
    if not xs or not ys:
        return None
    return (min(xs), min(ys), max(xs), max(ys))


def centroid_of_geometry(geom: dict) -> tuple | None:
    """Centroid via bbox midpoint — cukup akurat untuk asign sub-DAS."""
    bbox = bbox_of_geometry(geom)
    if not bbox:
        return None
    return ((bbox[0] + bbox[2]) / 2.0, (bbox[1] + bbox[3]) / 2.0)


# ------------------------------------------------------------------
def load_das_polygons(path: Path, name_field: str) -> list[dict]:
    gj = json.loads(path.read_text(encoding="utf-8"))
    out = []
    for feat in gj.get("features", []):
        props = feat.get("properties") or {}
        name = props.get(name_field) or props.get("NAMA") or props.get("name")
        if not name:
            # fallback nama field apa pun yang mengandung 'DAS'
            name = next((v for k, v in props.items()
                         if "DAS" in k.upper() and isinstance(v, str)), None)
        if not name:
            print(f"[WARN] fitur tanpa nama '{name_field}' dilewati: {props}")
            continue
        out.append({
            "name": str(name).strip(),
            "geom": feat.get("geometry"),
            "bbox": bbox_of_geometry(feat.get("geometry") or {}),
        })
    return out


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--das", required=True, help="GeoJSON batas sub-DAS")
    ap.add_argument("--name-field", default="NAMA_DAS",
                    help="Field nama sub-DAS pada properties")
    ap.add_argument("--db", default=Path(__file__).resolve().parents[1]
                    / "data" / "sqlite" / "flood_banjarnegara.db")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    das_path = Path(args.das)
    if not das_path.exists():
        print(f"[ERR] File DAS tidak ditemukan: {das_path}", file=sys.stderr)
        return 1

    polys = load_das_polygons(das_path, args.name_field)
    print(f"[INFO] {len(polys)} poligon sub-DAS dimuat:")
    for p in polys:
        print(f"        - {p['name']}")

    conn = sqlite3.connect(str(args.db))
    conn.row_factory = sqlite3.Row
    cur = conn.cursor()

    # Pastikan kolom sub_das ada
    cols = {r[1] for r in cur.execute("PRAGMA table_info(hydrology_features)")}
    if "sub_das" not in cols:
        print("[ERR] kolom sub_das belum ada di hydrology_features.", file=sys.stderr)
        return 1

    # Ambil centroid tiap ruas (dari geom_geojson; SpatiaLite geom opsional)
    has_geom = "geom" in cols
    sel = "SELECT id, feature_code, nama_sungai, geom_geojson"
    if has_geom:
        sel += ", AsText(geom) AS wkt_geom"
    sel += " FROM hydrology_features"
    rows = cur.execute(sel).fetchall()

    assigned = 0
    unassigned = 0
    updates: list[tuple] = []

    for row in rows:
        name = None
        if row["geom_geojson"]:
            try:
                geom = json.loads(row["geom_geojson"])
                c = centroid_of_geometry(geom)
                if c:
                    x, y = c[0], c[1]
                    for poly in polys:
                        if poly["bbox"] and not (
                            poly["bbox"][0] <= x <= poly["bbox"][2]
                            and poly["bbox"][1] <= y <= poly["bbox"][3]
                        ):
                            continue
                        if point_in_polygon(x, y, poly["geom"]):
                            name = poly["name"]
                            break
            except Exception as e:  # noqa: BLE001
                print(f"[WARN] gagal parse geom {row['feature_code']}: {e}")

        if name:
            updates.append((name, row["id"]))
            assigned += 1
        else:
            unassigned += 1

    if args.dry_run:
        print(f"\n[DRY-RUN] {assigned} ruas akan di-Assign, {unassigned} tanpa poligon.")
        for name, rid in updates[:20]:
            print(f"   -> id={rid}: {name}")
        if len(updates) > 20:
            print(f"   ... dan {len(updates)-20} lainnya")
        return 0

    cur.executemany(
        "UPDATE hydrology_features SET sub_das = ? WHERE id = ?", updates
    )
    conn.commit()
    print(f"\n[DONE] {assigned} ruas sungai diperbarui sub_das-nya.")
    print(f"       {unassigned} ruas belum cocok dengan poligon mana pun.")

    # ringkasan akhir
    summary = cur.execute(
        "SELECT COALESCE(sub_das,'(belum ter-assign)') s, COUNT(*) c "
        "FROM hydrology_features GROUP BY s ORDER BY c DESC"
    ).fetchall()
    print("\n===== DISTRIBUSI sub_das (setelah batch) =====")
    for r in summary:
        print(f"  {r['s']:<32} : {r['c']}")
    conn.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
