"use client";

import { useCallback, useEffect, useState } from "react";
import MapCanvas from "@/components/map/map-canvas";
import LayerPanel, { groupLayers } from "@/components/map/layer-panel";
import MetadataPanel from "@/components/map/metadata-panel";
import SearchBox from "@/components/map/search-box";
import type {
  InspectResult,
  LayerGroup,
  MapLayer,
  SearchResult,
} from "@/lib/types";

export default function MapPage() {
  const [groups, setGroups] = useState<LayerGroup[]>([]);
  const [visibility, setVisibility] = useState<Record<string, boolean | number>>({});
  const [searchTarget, setSearchTarget] = useState<{
    bbox: [number, number, number, number];
  } | null>(null);

  const [inspect, setInspect] = useState<InspectResult | null>(null);
  const [inspectLoading, setInspectLoading] = useState(false);
  const [inspectError, setInspectError] = useState<string | null>(null);

  // Muat katalog layer
  useEffect(() => {
    fetch("/api/layers")
      .then((r) => r.json())
      .then((data: MapLayer[]) => {
        const g = groupLayers(data);
        setGroups(g);
      })
      .catch((err) => {
        console.error("API/LAYERS error:", err);
        setGroups([]);
      });
  }, []);

  const onToggle = useCallback((layerId: string, visible: boolean) => {
    setVisibility((v) => ({ ...v, [layerId]: visible }));
  }, []);

  const onOpacity = useCallback((layerId: string, opacity: number) => {
    setVisibility((v) => ({ ...v, [`op_${layerId}`]: opacity }));
  }, []);

  const onSelectSearch = useCallback((r: SearchResult) => {
    setSearchTarget({ bbox: r.bbox });
  }, []);

  const onPick = useCallback(({ lon, lat }: { lon: number; lat: number }) => {
    setInspectLoading(true);
    setInspectError(null);
    fetch(`/api/inspect?lon=${lon}&lat=${lat}`)
      .then((r) => {
        if (!r.ok) throw new Error("Tidak ditemukan data di titik ini");
        return r.json();
      })
      .then((data: InspectResult) => setInspect(data))
      .catch((e) => setInspectError(e.message))
      .finally(() => setInspectLoading(false));
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden">
      <MapCanvas
        layers={groups.flatMap((g) => g.layers)}
        visibility={visibility}
        searchTarget={searchTarget}
        onPick={onPick}
      />
      <LayerPanel
        groups={groups}
        onToggle={onToggle}
        onOpacity={onOpacity}
        visibility={visibility}
      />
      <SearchBox onSelect={onSelectSearch} />
      <MetadataPanel
        inspect={inspect}
        loading={inspectLoading}
        error={inspectError}
        onClose={() => setInspect(null)}
      />
    </main>
  );
}
