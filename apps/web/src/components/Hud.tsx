"use client";

import { useEffect, useState } from "react";
import { useProjectStore } from "@/lib/store";
import type { SceneGraph, WorldModelInfo } from "@/lib/types";

const KEYCAP =
  "inline-flex h-5 min-w-5 items-center justify-center rounded border border-[var(--line)] bg-[#0a1017] px-1 mono text-[10px] text-[var(--muted)]";

export default function Hud({
  scene,
  projectName,
  facilityType,
  synthesis,
  visionModel,
  onBack,
  onAlign,
}: {
  scene: SceneGraph;
  projectName: string;
  facilityType: string;
  synthesis: string;
  visionModel: string;
  onBack: () => void;
  onAlign: () => void;
}) {
  const locked = useProjectStore((s) => s.locked);
  const pointerMode = useProjectStore((s) => s.pointerMode);
  const showCeiling = useProjectStore((s) => s.showCeiling);
  const toggleCeiling = useProjectStore((s) => s.toggleCeiling);
  const respawn = useProjectStore((s) => s.respawn);
  const activeZoneId = useProjectStore((s) => s.activeZone);
  const vent = useProjectStore((s) => s.vent);
  const setVentPanel = useProjectStore((s) => s.setVentPanel);
  const showFlow = useProjectStore((s) => s.showFlow);
  const toggleFlow = useProjectStore((s) => s.toggleFlow);
  const flowMode = useProjectStore((s) => s.flowMode);
  const toggleFlowMode = useProjectStore((s) => s.toggleFlowMode);
  const placing = useProjectStore((s) => s.placing);
  const setPlacing = useProjectStore((s) => s.setPlacing);
  const placedCount = useProjectStore((s) => s.placedObstacles.length);
  const clearObstacles = useProjectStore((s) => s.clearObstacles);
  const [embedded, setEmbedded] = useState(false);

  useEffect(() => {
    setEmbedded(window.self !== window.top);
  }, []);

  const worldModel = scene.meta?.world_model as WorldModelInfo | undefined;
  const zoneTwins = worldModel?.zones ?? [];
  const zoneMode = zoneTwins.length > 0;
  const activeZone = zoneTwins.find((z) => z.id === activeZoneId) ?? null;
  const activeIndex = Math.max(0, zoneTwins.findIndex((z) => z.id === activeZoneId));
  const pinned = zoneTwins.filter((z) => z.align?.saved_at).length;
  const splatMode = zoneMode
    ? Boolean(activeZone?.splat_url && activeZone?.align)
    : Boolean(worldModel?.splat_url);
  const stats = scene.stats;
  const cells: Array<[string, number | string]> = [
    ["ZONES", stats.zones],
    ["WALLS", stats.walls],
    ["EQUIPMENT", stats.objects],
    ["OPENINGS", stats.openings],
    ["VENT CANDIDATES", stats.vent_candidates],
  ];

  return (
    <div className="pointer-events-none absolute inset-0 z-10">
      {/* top bar */}
      <div className="pointer-events-auto absolute inset-x-0 top-0 flex items-center justify-between gap-3 bg-gradient-to-b from-black/70 to-transparent px-4 py-3">
        <div className="flex items-center gap-3">
          <button className="btn btn-ghost h-8 px-2.5 text-[11px] mono" onClick={onBack}>
            {"<"} PIPELINE
          </button>
          <div className="hairline h-5 w-px bg-[var(--line)]" />
          <div>
            <div className="text-[14px] font-semibold leading-tight">{projectName}</div>
            <div className="mono text-[10px] uppercase tracking-[0.14em] text-[var(--faint)]">
              {facilityType} · digital twin
            </div>
          </div>
        </div>
        <div className="hidden items-center gap-2 sm:flex">
          <span className="chip chip-amber">
            {zoneMode
              ? splatMode
                ? `ATLAS · ${activeZone?.name ?? "zone"} splat`
                : `ZONE ${activeIndex + 1}/${zoneTwins.length} · ${activeZone?.name ?? "unset"}`
              : splatMode
                ? "ATLAS · gaussian splat"
                : worldModel?.provider === "atlas"
                  ? "ATLAS · posed"
                  : "AI reconstructed"}
          </span>
          {zoneMode && (
            <span className="chip" title="Zones pinned to the floor plan">
              {pinned}/{zoneTwins.length} pinned
            </span>
          )}
          {worldModel?.provider && worldModel.provider !== "atlas" && (
            <span className="chip">{worldModel.provider}</span>
          )}
          <span className="chip">{synthesis === "openai" ? "CSE · consensus" : "FUSION · deterministic"}</span>
          <span className="chip">{visionModel}</span>
        </div>
      </div>

      {/* crosshair */}
      {locked && (
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          <div className="h-1.5 w-1.5 rounded-full bg-[var(--amber)]/90 shadow-[0_0_8px_rgba(245,165,36,0.9)]" />
        </div>
      )}

      {/* pointer-lock fallback hint */}
      {locked && pointerMode === "drag" && (
        <div className="pointer-events-auto panel absolute left-1/2 top-16 -translate-x-1/2 px-3 py-2 text-center">
          <div className="mono text-[9px] uppercase tracking-[0.16em] text-[var(--faint)]">
            pointer lock blocked in this view · drag to look
          </div>
          {embedded && (
            <button
              className="mono mt-1 text-[10px] text-[var(--amber)] underline"
              onClick={() => window.open(window.location.href, "_blank", "noopener")}
            >
              open in a new tab for full mouse capture
            </button>
          )}
        </div>
      )}

      {/* enter walkthrough prompt */}
      {!locked && !placing && (
        <div className="absolute inset-0 flex items-center justify-center">
          <button
            className="panel pointer-events-auto flex flex-col items-center gap-2 px-6 py-4 text-center backdrop-blur transition-colors hover:border-[rgba(245,165,36,0.45)]"
            onClick={() => window.dispatchEvent(new CustomEvent("venttwin:lock"))}
          >
            <span className="chip chip-amber">first-person mode</span>
            <div className="text-[15px] font-semibold">Click to enter the walkthrough</div>
            <div className="mono text-[11px] text-[var(--muted)]">
              <span className={KEYCAP}>W</span> <span className={KEYCAP}>A</span>{" "}
              <span className={KEYCAP}>S</span> <span className={KEYCAP}>D</span> move · mouse look ·
              <span className={KEYCAP}>Shift</span> sprint · <span className={KEYCAP}>Esc</span> release
            </div>
          </button>
        </div>
      )}

      {placing && (
        <div className="pointer-events-none absolute left-1/2 top-16 z-20 -translate-x-1/2">
          <div className="panel border-[rgba(245,165,36,0.4)] px-4 py-2 text-center">
            <div className="mono text-[9px] uppercase tracking-[0.16em] text-[var(--amber)]">
              placing obstacle
            </div>
            <div className="mono mt-1 text-[10px] text-[var(--muted)]">
              click the floor to drop a rack · airflow re-solves instantly
            </div>
          </div>
        </div>
      )}

      {/* bottom hud */}
      <div className="pointer-events-auto absolute inset-x-0 bottom-0 border-t border-[var(--line)] bg-[#0b1016]/92 backdrop-blur">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-3">
          <div className="flex flex-wrap items-center gap-x-7 gap-y-2">
            {cells.map(([label, value]) => (
              <div key={label} className="min-w-[64px]">
                <div className="mono text-[20px] leading-none font-semibold tracking-tight">{value}</div>
                <div className="mono mt-1 text-[9px] uppercase tracking-[0.16em] text-[var(--faint)]">
                  {label}
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button className="btn h-8 px-3 text-[11px] mono" onClick={respawn}>
              RESTART AT SPAWN
            </button>
            <button className="btn h-8 px-3 text-[11px] mono" onClick={toggleCeiling}>
              CEILING {showCeiling ? "ON" : "OFF"}
            </button>
            <button
              className={`btn h-8 px-3 text-[11px] mono ${showFlow ? "" : "btn-ghost"}`}
              onClick={toggleFlow}
              title="Modelled airflow at the work zone"
            >
              AIRFLOW {showFlow ? "ON" : "OFF"}
            </button>
            <button
              className={`btn h-8 px-3 text-[11px] mono ${flowMode === "streamlines" ? "btn-amber" : ""}`}
              onClick={toggleFlowMode}
              title="Switch between streamlines and moving particles"
            >
              {flowMode === "streamlines" ? "FLOW · LINES" : "FLOW · DOTS"}
            </button>
            <button
              className={`btn h-8 px-3 text-[11px] mono ${placing ? "btn-amber" : ""}`}
              onClick={() => setPlacing(!placing)}
              title="Drop a rack on the floor; the flow re-routes around it"
            >
              {placing ? "PLACING…" : "PLACE RACK"}
            </button>
            {placedCount > 0 && (
              <button className="btn btn-ghost h-8 px-3 text-[11px] mono" onClick={clearObstacles}>
                CLEAR ×{placedCount}
              </button>
            )}
            {zoneMode && (
              <button className="btn btn-amber h-8 px-3 text-[11px] mono" onClick={onAlign}>
                PLAN ALIGN
              </button>
            )}
            <button
              className="btn btn-amber h-8 px-3 text-[11px] mono"
              onClick={() => setVentPanel(true)}
              disabled={!vent}
              title={vent ? "Baseline vs proposed extraction report" : "Build the twin first"}
            >
              VENT REPORT
            </button>
          </div>
        </div>
        <div className="mono flex items-center justify-between border-t border-[var(--line-soft)] px-4 py-1.5 text-[9px] uppercase tracking-[0.16em] text-[var(--faint)]">
          <span>
            {scene.meta?.facility ? String(scene.meta.facility) : "digital twin"} · ceiling{" "}
            {scene.ceiling_height.toFixed(1)} m · footprint {scene.footprint.length}-pt
            {zoneMode
              ? ` · zone ${activeIndex + 1}/${zoneTwins.length}${splatMode ? " · splat world" : " · procedural"}`
              : splatMode
                ? " · splat world"
                : ""}
          </span>
          <span>
            {locked
              ? pointerMode === "drag"
                ? "WALKTHROUGH ACTIVE · DRAG TO LOOK"
                : "WALKTHROUGH ACTIVE"
              : "PAUSED"}
          </span>
        </div>
      </div>
    </div>
  );
}
