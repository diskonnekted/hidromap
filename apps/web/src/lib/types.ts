/**
 * lib/types.ts
 * Tipe bersama untuk layer, hasil pencarian, dan inspeksi metadata.
 */

export type LayerSourceType = "pmtiles" | "raster_xyz" | "cog" | "geojson_api";

export interface MapLayer {
  id: string;
  group_name: string;
  title: string;
  source_type: LayerSourceType;
  source_url: string;
  source_layer: string | null;
  default_visible: number;
  default_opacity: number;
  min_zoom: number;
  max_zoom: number;
  legend_json: string | null;
  sort_order: number;
}

export interface LayerGroup {
  name: string;
  layers: MapLayer[];
}

export interface SearchResult {
  kind: "desa" | "kecamatan" | "sungai";
  id: number;
  nama: string;
  kode_wilayah?: string;
  level?: string;
  kategori?: string;
  bbox: [number, number, number, number]; // [minx, miny, maxx, maxy]
}

export interface InspectResult {
  kind: "desa" | "kecamatan" | "sungai";
  nama: string;
  kode_wilayah?: string;
  level?: string;
  luas_km2?: number | null;
  elevasi_min_m?: number | null;
  elevasi_max_m?: number | null;
  elevasi_mean_m?: number | null;
  hand_mean_m?: number | null;
  s1_freq_max?: number | null;
  // sungai
  kategori?: string;
  panjang_km?: number | null;
  sub_das?: string | null;
}

export interface LegendEntry {
  color: string;
  label: string;
}
