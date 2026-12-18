"use client";

import { useEffect, useState } from "react";
import { X, MapPin, Droplets, Mountain } from "lucide-react";
import type { InspectResult } from "@/lib/types";

interface MetadataPanelProps {
  inspect: InspectResult | null;
  loading: boolean;
  error: string | null;
  onClose: () => void;
}

function Field({ label, value }: { label: string; value: string | number | null | undefined }) {
  if (value === null || value === undefined || value === "") return null;
  return (
    <div className="flex justify-between gap-3 py-1">
      <span className="text-xs text-slate-500">{label}</span>
      <span className="text-right text-sm font-medium text-slate-800">{value}</span>
    </div>
  );
}

export default function MetadataPanel({
  inspect,
  loading,
  error,
  onClose,
}: MetadataPanelProps) {
  if (!inspect && !loading && !error) return null;

  return (
    <div className="absolute right-3 top-3 z-10 w-80 rounded-xl bg-white/95 shadow-xl backdrop-blur">
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
        <div className="flex items-center gap-2">
          <MapPin className="h-4 w-4 text-flood-700" />
          <h3 className="text-sm font-semibold text-slate-800">Metadata Wilayah</h3>
        </div>
        <button onClick={onClose} className="text-slate-400 hover:text-slate-600">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="thin-scroll max-h-[calc(100vh-200px)] overflow-y-auto px-4 py-3">
        {loading && <p className="text-sm text-slate-500">Memuat…</p>}
        {error && <p className="text-sm text-red-600">{error}</p>}

        {inspect && (
          <>
            <h4 className="mb-2 text-base font-bold text-slate-900">{inspect.nama}</h4>
            <div className="text-xs uppercase tracking-wide text-slate-400">
              {inspect.kind === "sungai" ? "Sungai" : inspect.level}
            </div>
            <div className="mt-2 divide-y divide-slate-100">
              <Field label="Kode Wilayah" value={inspect.kode_wilayah} />
              <Field
                label="Luas"
                value={inspect.luas_km2 != null ? `${inspect.luas_km2.toFixed(2)} km²` : null}
              />
              <Field
                label="Elevasi (min–max)"
                value={
                  inspect.elevasi_min_m != null
                    ? `${inspect.elevasi_min_m} – ${inspect.elevasi_max_m} m`
                    : null
                }
              />
              <Field
                label="Elevasi rata-rata"
                value={inspect.elevasi_mean_m != null ? `${inspect.elevasi_mean_m.toFixed(1)} m` : null}
              />
              <Field
                label="HAND rata-rata"
                value={inspect.hand_mean_m != null ? `${inspect.hand_mean_m.toFixed(2)} m` : null}
              />
              <Field label="Sub-DAS" value={inspect.sub_das} />
              <Field
                label="Panjang"
                value={inspect.panjang_km != null ? `${inspect.panjang_km.toFixed(2)} km` : null}
              />
              <Field label="Kategori" value={inspect.kategori} />
            </div>

            {/* Penjelasan HAND (indikator utama) */}
            {inspect.hand_mean_m != null && (
              <div className="mt-3 flex items-start gap-2 rounded-md bg-flood-50 p-2">
                <Droplets className="mt-0.5 h-4 w-4 shrink-0 text-flood-700" />
                <p className="text-xs text-slate-600">
                  HAND = ketinggian relatif terhadap sungai terdekat. Semakin kecil,
                  semakin rawan luapan. Nilai &lt; 5 m berisiko tinggi.
                </p>
              </div>
            )}
          </>
        )}

        {!inspect && !loading && !error && (
          <p className="flex items-center gap-2 text-xs text-slate-400">
            <Mountain className="h-4 w-4" /> Klik wilayah pada peta untuk inspeksi.
          </p>
        )}
      </div>
    </div>
  );
}
