/**
 * lib/map-style.ts
 * Style MapLibre GL untuk Flood Intelligence Platform.
 *
 * Basemap: OpenFreeMap (Positron) — gratis tanpa API key.
 * Layer dinamis (PMTiles/raster) akan didaftarkan oleh MapCanvas dari
 * katalog map_layers (SQLite) via /api/layers.
 */
import type { StyleSpecification } from "maplibre-gl";

export const BASEMAP_STYLE: StyleSpecification = {
  version: 8,
  glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
  sources: {
    openfreemap: {
      type: "vector",
      url: "https://tiles.openfreemap.org/planet",
    },
  },
  layers: [
    {
      id: "background",
      type: "background",
      paint: { "background-color": "#eef1f4" },
    },
    {
      id: "land",
      type: "fill",
      source: "openfreemap",
      "source-layer": "landcover",
      paint: { "fill-color": "#e8ecef" },
    },
    {
      id: "water",
      type: "fill",
      source: "openfreemap",
      "source-layer": "water",
      paint: { "fill-color": "#a5c7e0" },
    },
    {
      id: "roads",
      type: "line",
      source: "openfreemap",
      "source-layer": "transportation",
      paint: { "line-color": "#d0d4d8", "line-width": 1 },
    },
    {
      id: "boundaries",
      type: "line",
      source: "openfreemap",
      "source-layer": "boundary",
      paint: { "line-color": "#9aa4ac", "line-width": 0.5 },
    },
  ],
};

/**
 * Bounding box Kab. Banjarnegara (dari ring batas resmi):
 *   lon 109.36152–109.91771, lat -7.54089 s/d -7.17098
 * Aplikasi ini HANYA untuk wilayah Kab. Banjarnegara, sehingga viewport
 * dikunci (maxBounds + boundsMargin) agar tidak bisa pan/zoom keluar jauh.
 */
export const BANJARNEGARA_BOUNDS: [[number, number], [number, number]] = [
  [109.36152, -7.54089],
  [109.91771, -7.17098],
];

/** Margin padding di luar batas kabupaten (derajat) agar batas tidak terpotong */
export const BOUNDS_PADDING = 0.015;

/** Viewport terkunci: maxBounds dengan margin kecil di luar batas kabupaten */
export const MAX_BOUNDS: [[number, number], [number, number]] = [
  [BANJARNEGARA_BOUNDS[0][0] - BOUNDS_PADDING, BANJARNEGARA_BOUNDS[0][1] - BOUNDS_PADDING],
  [BANJARNEGARA_BOUNDS[1][0] + BOUNDS_PADDING, BANJARNEGARA_BOUNDS[1][1] + BOUNDS_PADDING],
];

/** Koordinat center awal: Kab. Banjarnegara */
export const INITIAL_VIEW = {
  center: [109.7, -7.35] as [number, number],
  zoom: 10.5,
  // Rentang zoom dibatasi ke skala kabupaten (tidak bisa zoom-out global)
  minZoom: 9.5,
  maxZoom: 18,
};

/** Sumber elevasi terrain (DEM GLO-30 sebagai Terrain RGB tiles) */
export const TERRAIN_URL = "/tiles/dem_terrain_rgb/{z}/{x}/{y}.png";
