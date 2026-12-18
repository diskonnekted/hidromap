import { NextResponse } from "next/server";
import { getDb, isSpatialiteAvailable } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * /api/inspect?lon=...&lat=...
 * Klik peta → kembalikan metadata wilayah (desa/kecamatan) atau sungai.
 *
 * - SpatiaLite tersedia: pakai ST_Contains + SpatialIndex (cepat).
 * - Fallback: cari desa yang bbox-nya mengandung titik, lalu verifikasi
 *   point-in-polygon dari kolom geom_geojson (Python tidak tersedia di runtime,
 *   jadi gunakan ray-casting sederhana).
 */

function pointInRing(lon: number, lat: number, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1];
    const xj = ring[j][0], yj = ring[j][1];
    const intersect =
      yi > lat !== yj > lat &&
      lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function pointInPolygon(lon: number, lat: number, geom: any): boolean {
  if (!geom) return false;
  let coords = geom.coordinates;
  const type = geom.type;
  if (type === "Polygon") {
    return pointInRing(lon, lat, coords[0]);
  }
  if (type === "MultiPolygon") {
    for (const poly of coords) {
      if (pointInRing(lon, lat, poly[0])) return true;
    }
  }
  return false;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const lon = Number(searchParams.get("lon"));
  const lat = Number(searchParams.get("lat"));

  if (Number.isNaN(lon) || Number.isNaN(lat)) {
    return NextResponse.json({ error: "lon/lat tidak valid" }, { status: 400 });
  }

  const db = getDb();
  const spatialite = isSpatialiteAvailable();

  try {
    if (spatialite) {
      const row = db
        .prepare(
          `SELECT nama, kode_wilayah, level, luas_km2,
                  elevasi_min_m, elevasi_max_m, elevasi_mean_m, hand_mean_m, s1_freq_max
           FROM admin_boundaries
           WHERE level = 'desa'
             AND ST_Contains(geom, MakePoint(?, ?, 4326))
           LIMIT 1`,
        )
        .get(lon, lat) as
        | Record<string, unknown>
        | undefined;

      if (row) {
        return NextResponse.json({ kind: "desa", ...row });
      }
    } else {
      // Fallback: saring kandidat via bbox, lalu verifikasi point-in-polygon
      const candidates = db
        .prepare(
          `SELECT nama, kode_wilayah, level, luas_km2, geom_geojson,
                  elevasi_min_m, elevasi_max_m, elevasi_mean_m, hand_mean_m, s1_freq_max
           FROM admin_boundaries
           WHERE level = 'desa'
             AND bbox_minx <= ? AND bbox_maxx >= ?
             AND bbox_miny <= ? AND bbox_maxy >= ?`,
        )
        .all(lon, lon, lat, lat) as Array<Record<string, unknown>>;

      for (const c of candidates) {
        const geom = c.geom_geojson ? JSON.parse(String(c.geom_geojson)) : null;
        if (pointInPolygon(lon, lat, geom)) {
          const { geom_geojson, ...rest } = c;
          return NextResponse.json({ kind: "desa", ...rest });
        }
      }
    }

    // Tidak ketemu di level desa → coba kecamatan
    const kec = db
      .prepare(
        `SELECT nama, kode_wilayah, level, luas_km2,
                elevasi_mean_m, hand_mean_m
         FROM admin_boundaries
         WHERE level = 'kecamatan'
           AND bbox_minx <= ? AND bbox_maxx >= ?
           AND bbox_miny <= ? AND bbox_maxy >= ?
         LIMIT 1`,
      )
      .get(lon, lon, lat, lat) as Record<string, unknown> | undefined;

    if (kec) {
      return NextResponse.json({ kind: "kecamatan", ...kec });
    }

    return NextResponse.json({ error: "Lokasi di luar area data" }, { status: 404 });
  } catch (e) {
    return NextResponse.json(
      { error: "Gagal inspeksi", detail: String(e) },
      { status: 500 },
    );
  }
}
