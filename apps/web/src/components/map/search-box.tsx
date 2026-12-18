"use client";

import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import type { SearchResult } from "@/lib/types";

interface SearchBoxProps {
  onSelect: (result: SearchResult) => void;
}

export default function SearchBox({ onSelect }: SearchBoxProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout>>();

  // Shortcut Ctrl+K / Cmd+K
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  useEffect(() => {
    if (!query.trim()) {
      setResults([]);
      setOpen(false);
      return;
    }
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(
          `/api/search?q=${encodeURIComponent(query)}`,
        );
        if (res.ok) {
          setResults((await res.json()) as SearchResult[]);
          setOpen(true);
        }
      } finally {
        setLoading(false);
      }
    }, 200);
    return () => clearTimeout(debounceRef.current);
  }, [query]);

  const select = (r: SearchResult) => {
    onSelect(r);
    setOpen(false);
    setQuery(r.nama);
    inputRef.current?.blur();
  };

  return (
    <div className="absolute left-1/2 top-3 z-20 w-[420px] max-w-[calc(100vw-24px)] -translate-x-1/2">
      <div className="flex items-center gap-2 rounded-full bg-white/95 px-4 py-2 shadow-xl backdrop-blur">
        <Search className="h-4 w-4 text-slate-400" />
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Cari desa / kecamatan / sungai… (Ctrl+K)"
          className="w-full bg-transparent text-sm text-slate-800 outline-none placeholder:text-slate-400"
        />
        {loading && <span className="text-xs text-slate-400">…</span>}
      </div>

      {open && results.length > 0 && (
        <ul className="thin-scroll mt-1 max-h-80 overflow-y-auto rounded-xl bg-white/95 shadow-xl backdrop-blur">
          {results.map((r) => (
            <li key={`${r.kind}-${r.id}`}>
              <button
                onClick={() => select(r)}
                className="flex w-full items-center justify-between px-4 py-2 text-left hover:bg-flood-50"
              >
                <div>
                  <div className="text-sm font-medium text-slate-800">{r.nama}</div>
                  <div className="text-xs capitalize text-slate-400">{r.kind}</div>
                </div>
                {r.level && (
                  <span className="text-xs text-slate-400">{r.level}</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
