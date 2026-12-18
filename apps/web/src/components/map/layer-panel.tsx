"use client";

import { useMemo, useState } from "react";
import { Layers, Eye, EyeOff, ChevronDown } from "lucide-react";
import type { LayerGroup, MapLayer } from "@/lib/types";

interface LayerPanelProps {
  groups: LayerGroup[];
  onToggle: (layerId: string, visible: boolean) => void;
  onOpacity: (layerId: string, opacity: number) => void;
  visibility: Record<string, boolean | number>;
}

export default function LayerPanel({
  groups,
  onToggle,
  onOpacity,
  visibility,
}: LayerPanelProps) {
  const [open, setOpen] = useState<Record<string, boolean>>({});

  const toggleGroup = (name: string) =>
    setOpen((o) => ({ ...o, [name]: !o[name] }));

  return (
    <div className="absolute left-3 top-3 z-10 w-72 rounded-xl bg-white/95 shadow-xl backdrop-blur">
      <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3">
        <Layers className="h-4 w-4 text-flood-700" />
        <h2 className="text-sm font-semibold text-slate-800">Layer Peta</h2>
      </div>

      <div className="thin-scroll max-h-[calc(100vh-180px)] overflow-y-auto px-2 py-2">
        {groups.map((group) => {
          const isOpen = open[group.name] ?? true;
          return (
            <div key={group.name} className="mb-1">
              <button
                onClick={() => toggleGroup(group.name)}
                className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left hover:bg-slate-100"
              >
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {group.name}
                </span>
                <ChevronDown
                  className={`h-4 w-4 text-slate-400 transition ${isOpen ? "" : "-rotate-90"}`}
                />
              </button>

              {isOpen &&
                group.layers.map((layer) => {
                  const vis = Boolean(visibility[layer.id] ?? layer.default_visible === 1);
                  return (
                    <div key={layer.id} className="ml-2 rounded-md px-2 py-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => onToggle(layer.id, !vis)}
                            className="text-slate-400 hover:text-flood-700"
                            title={vis ? "Sembunyikan" : "Tampilkan"}
                          >
                            {vis ? (
                              <Eye className="h-4 w-4" />
                            ) : (
                              <EyeOff className="h-4 w-4" />
                            )}
                          </button>
                          <span className="text-sm text-slate-700">{layer.title}</span>
                        </div>
                      </div>
                      {vis && (
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.05}
                          value={
                            (visibility[`op_${layer.id}`] as number) ??
                            layer.default_opacity
                          }
                          onChange={(e) =>
                            onOpacity(layer.id, Number(e.target.value))
                          }
                          className="mt-1 w-full"
                        />
                      )}
                    </div>
                  );
                })}
            </div>
          );
        })}

        {groups.length === 0 && (
          <p className="px-2 py-3 text-xs text-slate-400">
            Belum ada layer. Pastikan tabel <code>map_layers</code> terisi.
          </p>
        )}
      </div>
    </div>
  );
}

export function groupLayers(layers: MapLayer[]): LayerGroup[] {
  const map = new Map<string, MapLayer[]>();
  for (const l of layers) {
    const arr = map.get(l.group_name) ?? [];
    arr.push(l);
    map.set(l.group_name, arr);
  }
  return Array.from(map.entries())
    .map(([name, list]) => ({
      name,
      layers: list.sort((a, b) => a.sort_order - b.sort_order),
    }))
    .sort((a, b) => a.layers[0].sort_order - b.layers[0].sort_order);
}
