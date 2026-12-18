import { NextResponse } from "next/server";
import { getDb, isSpatialiteAvailable } from "@/lib/db";

export const dynamic = "force-dynamic";

interface SearchRow {
  id: number;
  nama: string;
  kind: "desa" | "kecamatan" | "sungai";
  kode_wilayah?: string;
  level?: string;
  kategori?: string;
  bbox_minx: number | null;
  bbox_miny: number | null;
  bbox_maxx: number | null;
  bbox_maxy: number | null;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") ?? "").trim();

  if (q.length < 2) {
    return NextResponse.json([]);
  }

  const db = getDb();
  const like = `%${q}%`;
  const results: SearchRow[] = [];

  const withSpacialite = isSpatialiteAvailable();

  try {
    // 1. Desa
    const desa = db
      .prepare(
        `SELECT id, nama, 'desa' AS kind, kode_wilayah, level,
                bbox_minx, bbox_miny, bbox_maxx, bbox_maxy
         FROM admin_boundaries
         WHERE level = 'desa' AND nama LIKE ?
         ORDER BY nama
         LIMIT 10`,
      )
      .all(like) as SearchRow[];
    results.push(...desa);

    // 2. Kecamatan
    const kec = db
      .prepare(
        `SELECT id, nama, 'kecamatan' AS kind, kode_wilayah, level,
                bbox_minx, bbox_miny, bbox_maxx, bbox_maxy
         FROM admin_boundaries
         WHERE level = 'kecamatan' AND nama LIKE ?
         ORDER BY nama
         LIMIT 5`,
      )
      .all(like) as SearchRow[];
    results.push(...kec);

    // 3. Sungai (ambil bbox dari geometri GeoJSON jika SpatiaLite tidak ada;
    //    untuk keperluan MVP, ambil sub_das/kecamatan sebagai pendekatan).
    const rivers = db
      .prepare(
        `SELECT id, nama_sungai AS nama, 'sungai' AS kind, kategori, sub_das,
                NULL AS bbox_minx, NULL AS bbox_miny, NULL AS bbox_maxx, NULL AS bbox_maxy
         FROM hydrology_features
         WHERE nama_sungai LIKE ?
         ORDER BY nama_sungai
         LIMIT 10`,
      )
      .all(like) as unknown as SearchRow[];
    results.push(...rivers);

    // Bentuk respons bbox (default ke center Banjarnegara bila tidak ada bbox)
    const payload = results.map((r) => ({
      kind: r.kind,
      id: r.id,
      nama: r.nama,
      kode_wilayah: r.kode_wilayah,
      level: r.level,
      kategori: r.kategori,
      bbox: [
        r.bbox_minx ?? 109.42,
        r.bbox_miny ?? -7.56,
        r.bbox_maxx ?? 109.93,
        r.bbox_maxy ?? -7.17,
      ],
    }));

    return NextResponse.json(payload);
  } catch (e) {
    return NextResponse.json(
      { error: "Gagal mencari", detail: String(e) },
      { status: 500 },
    );
  }
}
