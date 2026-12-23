"use client";

import { useEffect, useRef, useState } from "react";
import maplibregl, { type Map as MapInstance } from "maplibre-gl";
import { Protocol } from "pmtiles";

import "maplibre-gl/dist/maplibre-gl.css";

import { BASEMAP_STYLE, BANJARNEGARA_BOUNDS, INITIAL_VIEW, MAX_BOUNDS, TERRAIN_URL } from "@/lib/map-style";
import type { MapLayer } from "@/lib/types";
import boundaryData from "@/data_boundary.json";
import maskData from "@/data_mask.json";
import contohBangunan from "@/contoh_bangunan.json";

interface MapCanvasProps {
  layers: MapLayer[];
  visibility: Record<string, boolean | number>;
  searchTarget: { bbox: [number, number, number, number] } | null;
  onPick: (feature: { lon: number; lat: number }) => void;
}

/**
 * Daftarkan protokol pmtiles agar MapLibre dapat membaca URL `pmtiles://...`.
 */
let ptProtocolInitialized = false;
function registerPmtiles() {
  if (ptProtocolInitialized) return;
  const protocol = new Protocol();
  maplibregl.addProtocol("pmtiles", protocol.tile);
  ptProtocolInitialized = true;
}

/**
 * Bangun spec source MapLibre berdasarkan tipe layer dari katalog SQLite.
 */
function sourceForLayer(layer: MapLayer) {
  if (layer.source_type === "pmtiles") {
    return {
      type: "vector" as const,
      url: `pmtiles://${layer.source_url}`,
    };
  }
  // raster_xyz / cog disajikan sebagai raster tiles
  return {
    type: "raster" as const,
    tiles: [layer.source_url],
    tileSize: 256,
    minzoom: layer.min_zoom,
    maxzoom: layer.max_zoom,
  };
}

/** Layer vektor yang dirender sebagai garis (bukan poligon fill). */
function isLineLayer(layer: MapLayer): boolean {
  return (
    layer.id === "hydro_sungai" ||
    layer.source_layer === "rivers" ||
    layer.id === "admin_kec" ||
    layer.id === "admin_desa" ||
    layer.id === "pola_ruang" ||
    layer.id === "jalan" ||
    layer.source_layer === "roads"
  );
}

/**
 * Warna garis per jenis layer: sungai biru, admin coklat, RTRW ungu, jalan merah
 * (berjenjang menurut NAMOBJ: Tol/Arteri/Kolektor/Lokal/KA).
 */
function lineColorFor(layer: MapLayer): unknown {
  if (layer.id === "admin_kec" || layer.id === "admin_desa") return "#b45309";
  if (layer.id === "pola_ruang") return "#7c3aed";
  if (layer.id === "jalan" || layer.source_layer === "roads")
    return [
      "match",
      ["get", "NAMOBJ"],
      "Jalan Tol",
      "#b91c1c",
      "Jalan Arteri Primer",
      "#dc2626",
      "Jalan Kolektor Primer",
      "#ea580c",
      "Jaringan Jalur Kereta Api Antarkota",
      "#475569",
      "#f97316",
    ];
  return "#2563eb";
}

/** Lebar garis; jalan menebal seiring zoom dan menurut kelas NAMOBJ. */
function lineWidthFor(layer: MapLayer): unknown {
  if (layer.id === "jalan" || layer.source_layer === "roads")
    return [
      "interpolate",
      ["linear"],
      ["zoom"],
      9,
      [
        "match",
        ["get", "NAMOBJ"],
        "Jalan Tol",
        1.4,
        "Jalan Arteri Primer",
        1.2,
        "Jalan Kolektor Primer",
        1.0,
        "Jaringan Jalur Kereta Api Antarkota",
        0.8,
        0.8,
      ],
      14,
      [
        "match",
        ["get", "NAMOBJ"],
        "Jalan Tol",
        3.2,
        "Jalan Arteri Primer",
        2.6,
        "Jalan Kolektor Primer",
        2.0,
        "Jaringan Jalur Kereta Api Antarkota",
        1.4,
        1.4,
      ],
    ];
  return 1.2;
}

/**
 * Tambahkan lapisan SCOPE Kab. Banjarnegara:
 *  1. Mask — poligon menutup seluruh dunia KECUALI Banjarnegara (digelapkan).
 *  2. Batas kabupaten — garis outline resmi.
 * Efek visual: luar kabupaten redup, fokus aplikasi hanya wilayah Banjarnegara.
 */
export default function MapCanvas({ layers, visibility, searchTarget, onPick }: MapCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapInstance | null>(null);
  const [mode3d, setMode3d] = useState(false);
  const [isTerrain, setIsTerrain] = useState(false);

  // --- Scope layers (mask + batas kabupaten) ---
  const addScopeLayers = (map: maplibregl.Map) => {
    if (!map.getSource("bna-mask")) {
      map.addSource("bna-mask", { type: "geojson", data: maskData as any });
    }
    if (!map.getSource("bna-boundary")) {
      map.addSource("bna-boundary", { type: "geojson", data: boundaryData as any });
    }
    if (!map.getLayer("bna-mask-layer")) {
      map.addLayer({
        id: "bna-mask-layer",
        type: "fill",
        source: "bna-mask",
        paint: { "fill-color": "#0f172a", "fill-opacity": 0.55 },
      } as maplibregl.LayerSpecification);
    }
    if (!map.getLayer("bna-boundary-line")) {
      map.addLayer({
        id: "bna-boundary-line",
        type: "line",
        source: "bna-boundary",
        paint: { "line-color": "#f59e0b", "line-width": 6, "line-opacity": 1 },
      } as maplibregl.LayerSpecification);
      // Pastikan garis batas kabupaten selalu di atas layer katalog
      map.moveLayer("bna-boundary-line");
    }
  };

  // Init peta sekali
  useEffect(() => {
    if (mapRef.current) return;

    registerPmtiles();

    const map = new maplibregl.Map({
      container: containerRef.current!,
      style: BASEMAP_STYLE,
      center: INITIAL_VIEW.center,
      zoom: INITIAL_VIEW.zoom,
      minZoom: INITIAL_VIEW.minZoom,
      maxZoom: INITIAL_VIEW.maxZoom,
      // Aplikasi HANYA untuk Kab. Banjarnegara → kunci viewport.
      maxBounds: MAX_BOUNDS,
      attributionControl: false,
    });

    map.addControl(new maplibregl.NavigationControl(), "top-right");
    mapRef.current = map;

    // Fokus awal: fit ke bounding box Kab. Banjarnegara (aplikasi hanya wilayah ini)
    map.once("load", () => {
      map.fitBounds(BANJARNEGARA_BOUNDS, {
        padding: 40,
        duration: 0,
        maxZoom: INITIAL_VIEW.maxZoom,
      });
    });

    // Scope lapisan Kab. Banjarnegara: mask + garis batas kabupaten.
    // Pakai event 'style.load' (paling andal) + retry pada 'styledata' dan timer
    // sebagai fallback, karena style remote (OpenFreeMap TileJSON) tidak selalu
    // siap saat komponen mount. addScopeLayers() idempoten (dijaga getSource/
    // getLayer), jadi aman dipanggil berulang.
    const applyScope = () => {
      if (!map.isStyleLoaded()) return;
      try {
        addScopeLayers(map);
      } catch (e) {
        console.error("addScopeLayers:", e);
      }
    };
    map.on("style.load", applyScope);
    map.on("styledata", applyScope);
    const st = window.setTimeout(applyScope, 2500);
    const st2 = window.setTimeout(applyScope, 6000);

    // Pastikan kamera selalu fokus ke Banjarnegara (load bisa tidak fire di headless)
    const applyFit = () => {
      try {
        map.fitBounds(BANJARNEGARA_BOUNDS, {
          padding: 40,
          duration: 0,
          maxZoom: INITIAL_VIEW.maxZoom,
        });
      } catch {
        /* style belum siap */
      }
    };
    map.on("style.load", applyFit);
    const st3 = window.setTimeout(applyFit, 2600);

    mapRef.current = map;

    return () => {
      window.clearTimeout(st);
      window.clearTimeout(st2);
      window.clearTimeout(st3);
      map.off("style.load", applyScope);
      map.off("styledata", applyScope);
      map.off("style.load", applyFit);
      void map.remove();
      mapRef.current = null;
    };
  }, [onPick]);

  // Klik → ambil koordinat untuk inspeksi metadata
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const onMapClick = (e: maplibregl.MapMouseEvent) =>
      onPick({ lon: e.lngLat.lng, lat: e.lngLat.lat });
    map.on("click", onMapClick);
    return () => { map.off("click", onMapClick); };
  }, [onPick]);

  // Coba pasang terrain DEM (non-fatal jika tile belum tersedia)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    try {
      map.addSource("terrain-dem", {
        type: "raster-dem",
        tiles: [TERRAIN_URL],
        tileSize: 256,
        encoding: "terrarium",
        maxzoom: 15,
      });
    } catch {
      /* sumber terrain belum ada — abaikan */
    }
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const registerCatalog = (map: maplibregl.Map) => {
    // Dua lintasan: raster (elevasi/HAND/genangan/DEM) dulu supaya berada DI
    // BAWAH, baru vektor (garis admin, sungai, RTRW) agar tidak tertutup raster.
    const ordered = [
      ...layers.filter((l) => l.source_type !== "pmtiles"),
      ...layers.filter((l) => l.source_type === "pmtiles"),
    ];

    for (const layer of ordered) {
      const srcId = `src-${layer.id}`;
      if (map.getSource(srcId)) continue; // sudah terdaftar

      map.addSource(srcId, sourceForLayer(layer) as maplibregl.SourceSpecification);

      if (layer.source_type === "pmtiles") {
        const isLine = isLineLayer(layer);
        const basePaint: any = isLine
          ? {
              // Garis sungai = biru (#2563eb); batas administrasi = coklat/orange
              // (#b45309); pola ruang RTRW = ungu (#7c3aed); jaringan jalan =
              // merah (#dc2626) — semuanya garis, tidak ada fill yang menutupi map.
              "line-color": lineColorFor(layer),
              "line-width": lineWidthFor(layer),
              "line-opacity": layer.default_opacity,
            }
          : {
              "fill-color": "#2563eb",
              "fill-opacity": layer.default_opacity,
              "fill-outline-color": "#1e3a8a",
            };
        map.addLayer({
          id: layer.id,
          type: (isLine ? "line" : "fill") as any,
          source: srcId,
          "source-layer": layer.source_layer ?? undefined,
          minzoom: layer.min_zoom ?? 8,
          maxzoom: layer.max_zoom ?? 18,
          layout: {
            visibility: layer.default_visible ? "visible" : "none",
          },
          paint: basePaint,
        } as maplibregl.LayerSpecification);
      } else {
        // Terrain RGB harus nearest-neighbour, raster data tematik tetap linear.
        const isTerrainRgb = layer.id === "dem_terrain";
        map.addLayer({
          id: layer.id,
          type: "raster",
          source: srcId,
          minzoom: layer.min_zoom ?? 8,
          maxzoom: layer.max_zoom ?? 14,
          layout: { visibility: layer.default_visible ? "visible" : "none" },
          paint: {
            "raster-opacity": layer.default_opacity,
            "raster-resampling": isTerrainRgb ? "nearest" : "linear",
            "raster-fade-duration": 0,
          },
        } as maplibregl.LayerSpecification);
      }
    }

    // Pastikan scope layer ada (jika style belum siap saat mount) lalu taruh
    // garis batas kabupaten selalu di atas layer katalog.
    if (!map.getLayer("bna-boundary-line") && map.isStyleLoaded()) {
      try {
        addScopeLayers(map);
      } catch (e) {
        console.error("addScopeLayers (catalog):", e);
      }
    }
    if (map.getLayer("bna-boundary-line")) map.moveLayer("bna-boundary-line");
    };

    // Daftarkan langsung (registerCatalog idempoten). Jangan bergantung pada
    // event "style.load": event itu bisa sudah terlewat saat basemap masih
    // memuat tile sehingga isStyleLoaded() false tetapi event tak akan fire lagi.
    // Bila style belum selesai, coba lagi saat "style.load"/"idle" pertama.
    const onStyle = () => {
      try {
        registerCatalog(map);
      } catch (e) {
        console.error("catalog (after style):", e);
      }
    };
    map.on("style.load", onStyle);
    map.once("idle", onStyle);
    try {
      registerCatalog(map);
    } catch {
      // style belum selesai dimuat → menunggu onStyle
    }
    return () => {
      map.off("style.load", onStyle);
    };
  }, [layers]);

  // Terapkan toggle visibilitas & slider opacity dari panel Layer Peta
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    for (const layer of layers) {
      if (!map.getLayer(layer.id)) continue;

      const vis = visibility[layer.id];
      const visible =
        vis === undefined ? layer.default_visible === 1 : Boolean(vis);
      map.setLayoutProperty(layer.id, "visibility", visible ? "visible" : "none");

      const op = visibility[`op_${layer.id}`];
      const opacity = typeof op === "number" ? op : layer.default_opacity;
      const isLine = isLineLayer(layer);
      map.setPaintProperty(
        layer.id,
        isLine
          ? "line-opacity"
          : layer.source_type === "pmtiles"
            ? "fill-opacity"
            : "raster-opacity",
        opacity,
      );

      // Toggle "Terrain / DEM 3D (GLO-30)": nyalakan/matikan relief 3D.
      if (layer.id === "dem_terrain") {
        try {
          if (visible) {
            if (!map.getSource("dem-3d")) {
              const url = layer.source_url.replace(
                /dem_terrain\//,
                "dem_terrain_rgb/",
              );
              map.addSource("dem-3d", {
                type: "raster-dem",
                tiles: [url.startsWith("http") ? url : `${location.origin}${url}`],
                tileSize: 256,
                encoding: "mapbox",
                minzoom: 8,
                maxzoom: 14,
              });
            }
            map.setTerrain({ source: "dem-3d", exaggeration: 1.05 });
            map.easeTo({ pitch: 62, duration: 900 });
          } else {
            map.setTerrain(null);
            map.easeTo({ pitch: 0, duration: 700 });
          }
        } catch (e) {
          console.error("terrain toggle:", e);
        }
      }
    }
  }, [visibility, layers]);

  // Terbang ke hasil pencarian
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !searchTarget) return;
    const [minx, miny, maxx, maxy] = searchTarget.bbox;
    map.fitBounds(
      [
        [minx, miny],
        [maxx, maxy],
      ],
      { padding: 60, duration: 800 },
    );
  }, [searchTarget]);

  // Toggle 3D (pitch & bearing)
  const toggle3d = () => {
    const map = mapRef.current;
    if (!map) return;
    const next = !mode3d;
    setMode3d(next);
    if (next) {
      map.easeTo({ pitch: 60, bearing: -20, duration: 800 });
      if (map.getSource("terrain-dem")) setIsTerrain(true);
    } else {
      map.easeTo({ pitch: 0, bearing: 0, duration: 800 });
      setIsTerrain(false);
    }
  };

  return (
    <div className="absolute inset-0">
      <div ref={containerRef} className="h-full w-full" />

      {/* Toolbar overlay */}
      <div className="absolute right-3 bottom-6 flex flex-col gap-2">
        <button
          onClick={toggle3d}
          className={`rounded-lg px-3 py-2 text-sm font-medium shadow-lg transition ${
            mode3d
              ? "bg-flood-700 text-white"
              : "bg-white text-slate-700 hover:bg-slate-100"
          }`}
          title="Alihkan mode 2D/3D"
        >
          {mode3d ? "2D" : "3D"}
        </button>
      </div>
    </div>
  );
}
