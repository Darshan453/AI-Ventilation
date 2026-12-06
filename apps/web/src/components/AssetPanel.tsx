"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useProjectStore } from "@/lib/store";

interface AssetRow {
  id: string;
  name: string;
  geometry: string;
  source: string;
  license: string;
  units: number;
  drawn: number;
  label: number;
}

interface Library {
  assets: AssetRow[];
  source: string;
  license: string;
  total: number;
}

export default function AssetPanel({ projectId }: { projectId: string }) {
  const open = useProjectStore((s) => s.assetPanel);
  const setOpen = useProjectStore((s) => s.setAssetPanel);
  const [lib, setLib] = useState<Library | null>(null);

  useEffect(() => {
    if (!open || !projectId) return;
    let live = true;
    api<Library>(`/api/assets?project_id=${encodeURIComponent(projectId)}`)
      .then((d) => live && setLib(d))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [open, projectId]);

  if (!open) return null;
  const rows = lib?.assets ?? [];
  const used = rows.filter((r) => r.units > 0);
  const drawn = rows.reduce((n, r) => n + r.drawn, 0);
  const label = rows.reduce((n, r) => n + r.label, 0);

  return (
    <div className="pointer-events-auto absolute right-4 top-20 z-30 w-[400px] max-w-[calc(100vw-2rem)]">
      <div className="panel p-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="mono text-[9px] uppercase tracking-[0.16em] text-[var(--amber)]">
              asset library · {rows.length || 26} parametric models
            </div>
            <div className="mt-1 text-[13px] font-semibold">
              {lib ? `${lib.total} placed in this plant` : "loading placements…"}
            </div>
          </div>
          <button
            className="mono text-[10px] text-[var(--faint)] hover:text-[var(--ink)]"
            onClick={() => setOpen(false)}
          >
            close ×
          </button>
        </div>

        <div className="mono mt-2 rounded border border-[var(--line-soft)] bg-[#0a1017] px-2 py-1.5 text-[9px] leading-4 text-[var(--muted)]">
          Source: {lib?.source ?? "VentTwin parametric library"}
          <br />
          Licence: {lib?.license ?? "in-house generated geometry"}
          <br />
          {drawn} sized from the drawing&apos;s own footprint, {label} placed from the equipment label.
        </div>

        <div className="mt-2 max-h-[52vh] overflow-auto pr-1">
          {rows.map((r) => (
            <div
              key={r.id}
              className={`flex items-start justify-between gap-2 border-b border-[var(--line-soft)] py-1.5 last:border-0 ${
                r.units ? "" : "opacity-45"
              }`}
            >
              <div className="min-w-0">
                <div className="truncate text-[11px] leading-4">{r.name}</div>
                <div className="mono text-[9px] text-[var(--faint)]">{r.geometry}</div>
              </div>
              <div className="shrink-0 text-right">
                <div className={`mono text-[11px] ${r.units ? "text-[var(--amber)]" : "text-[var(--faint)]"}`}>
                  {r.units || "—"}
                </div>
                {r.units > 0 && (
                  <div className="mono text-[8px] text-[var(--faint)]">
                    {r.drawn} drawn · {r.label} label
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="mono mt-2 text-[9px] leading-4 text-[var(--faint)]">
          Every machine is generated from these archetypes — no downloaded models or textures. Size and
          position come from the plan.
        </div>
      </div>
    </div>
  );
}
