import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT id, group_name, title, source_type, source_url, source_layer,
                default_visible, default_opacity, min_zoom, max_zoom,
                legend_json, sort_order
         FROM map_layers
         ORDER BY sort_order ASC, id ASC`,
      )
      .all();

    return NextResponse.json(rows);
  } catch (e) {
    return NextResponse.json(
      { error: "Gagal memuat layer", detail: String(e) },
      { status: 500 },
    );
  }
}
