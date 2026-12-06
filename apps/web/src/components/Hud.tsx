"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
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
  hasPlan,
}: {
  scene: SceneGraph;
  projectName: string;
  facilityType: string;
  synthesis: string;
  visionModel: string;
  onBack: () => void;
  onAlign: () => void;
  hasPlan?: boolean;
}) {
  const routeParams = useParams<{ id: string }>();
  const locked = useProjectStore((s) => s.locked);
  const pointerMode = useProjectStore((s) => s.pointerMode);
  const showCeiling = useProjectStore((s) => s.showCeiling);
  const toggleCeiling = useProjectStore((s) => s.toggleCeiling);
  const planOpen = useProjectStore((s) => s.planOpen);
  const togglePlan = useProjectStore((s) => s.togglePlan);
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
  const setAdvisorOpen = useProjectStore((s) => s.setAdvisorOpen);
  const advisorOpen = useProjectStore((s) => s.advisorOpen);
  const closedDoors = useProjectStore((s) => s.closedDoors);
  const doorPanel = useProjectStore((s) => s.doorPanel);
  const setDoorPanel = useProjectStore((s) => s.setDoorPanel);
  const assetPanel = useProjectStore((s) => s.assetPanel);
  const setAssetPanel = useProjectStore((s) => s.setAssetPanel);
  const sensingPanel = useProjectStore((s) => s.sensingPanel);
  const setSensingPanel = useProjectStore((s) => s.setSensingPanel);
  const [embedded, setEmbedded] = useState(false);

  useEffect(() => {
    setEmbedded(window.self !== window.top);
  }, []);

  const worldModel = scene.meta?.world_model as WorldModelInfo | undefined;
  // A twin traced straight from CAD vectors has no survey model behind it.
  const cadTrace = String((scene.meta as Record<string, unknown> | undefined)?.source ?? "").includes("vector");
  const zoneTwins = worldModel?.zones ?? [];
  const zoneMode = zoneTwins.length > 0;
  const activeZone = zoneTwins.find((z) => z.id === activeZoneId) ?? null;
  const activeIndex = Math.max(0, zoneTwins.findIndex((z) => z.id === activeZoneId));
  const pinned = zoneTwins.filter((z) => z.align?.saved_at).length;
  const splatMode = zoneMode
    ? Boolean(activeZone?.splat_url && activeZone?.align)
    : Boolean(worldModel?.splat_url);
  const hvac = scene.existing_ventilation ?? [];
  const supply = hvac.filter((o) => ["fan", "blower", "supply"].includes(o.category)).length;
  const extract = hvac.filter((o) => ["duct", "extract", "extractor", "hood"].includes(o.category)).length;
  const doors = scene.doors ?? [];
  const doorsOpen = doors.filter((d) => !closedDoors[d.id]).length;
  const stats = scene.stats;
  const allCells: Array<[string, number | string]> = [
    ["ZONES", stats.zones],
    ["WALLS", stats.walls],
    ["EQUIPMENT", stats.objects],
    ["OPENINGS", stats.openings],
    ["VENT CANDIDATES", stats.vent_candidates],
  ];
  // The world-frame survey carries no walls or openings, so drop empty rows.
  const cells = allCells.filter(
    ([label, value]) => value !== 0 || (label !== "WALLS" && label !== "OPENINGS"),
  );

  return (
    <div className="pointer-events-none absolute inset-0 z-10">
      {/* top bar */}
      <div className="hud-bar pointer-events-auto absolute inset-x-0 top-0 flex items-center justify-between gap-3 border-b border-[rgba(148,163,184,0.08)] px-4 py-2.5">
        <div className="flex items-center gap-3">
          <span className="brand-mark shrink-0" aria-hidden />
          <button className="btn btn-ghost h-8 px-2.5 text-[11px] mono" onClick={onBack}>
            {"<"} PIPELINE
          </button>
          <div className="h-5 w-px bg-[rgba(148,163,184,0.16)]" />
          <div>
            <div className="flex items-center gap-2 text-[15px] font-semibold leading-tight tracking-tight">
              {projectName}
              <span className="pulse-dot" />
            </div>
            <div className="mono text-[9.5px] uppercase tracking-[0.18em] text-[var(--faint)]">
              {facilityType} · digital twin
            </div>
          </div>
        </div>
        <div className="no-bar hidden items-center gap-2 overflow-x-auto sm:flex">
          <span className="chip chip-amber">
            {cadTrace
              ? "CAD · vector trace"
              : zoneMode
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
          {(supply > 0 || extract > 0) && (
            <span
              className="chip"
              title="Existing fan blows into the room, extract duct pulls air out — both drive the airflow you see"
            >
              HVAC · {supply} IN · {extract} OUT
            </span>
          )}
          {doors.length > 0 && (
            <span className="chip" title="Doorways traced from the drawing; open doors exchange air by buoyancy">
              DOORS · {doorsOpen}/{doors.length} OPEN
            </span>
          )}
          {!cadTrace && (
            <span className="chip">{synthesis === "openai" ? "CSE · consensus" : "FUSION · deterministic"}</span>
          )}
          {!cadTrace && <span className="chip">{visionModel}</span>}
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

      {/* enter walkthrough prompt — sits just above the bottom bar */}
      {!locked && !placing && (
        <div className="absolute inset-x-0 bottom-[10.5rem] flex justify-center px-4">
          <button
            className="panel pointer-events-auto flex flex-wrap items-center justify-center gap-x-3 gap-y-1 px-4 py-2 backdrop-blur transition-colors hover:border-[rgba(245,165,36,0.45)]"
            onClick={() => window.dispatchEvent(new CustomEvent("venttwin:lock"))}
          >
            <span className="chip chip-amber">first-person mode</span>
            <span className="text-[12px] font-semibold">Click to walk the floor</span>
            <span className="mono text-[10px] text-[var(--muted)]">
              <span className={KEYCAP}>W</span> <span className={KEYCAP}>A</span>{" "}
              <span className={KEYCAP}>S</span> <span className={KEYCAP}>D</span> move · mouse look ·{" "}
              <span className={KEYCAP}>Esc</span> back to overview
            </span>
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
      <div className="hud-bar pointer-events-auto absolute inset-x-0 bottom-0 border-t border-[rgba(148,163,184,0.1)]">
        <div className="topline absolute inset-x-0 top-0" />
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-3">
          <div className="flex flex-wrap items-center gap-x-8 gap-y-2">
            {cells.map(([label, value]) => (
              <div key={label} className="min-w-[64px]">
                <div className="stat-num text-[21px] leading-none font-semibold">{value}</div>
                <div className="mono mt-1.5 text-[9px] uppercase tracking-[0.18em] text-[var(--faint)]">
                  {label}
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-1.5">
            <button className="btn h-8 px-3 text-[11px] mono" onClick={respawn}>
              RESTART AT SPAWN
            </button>
            <button className="btn h-8 px-3 text-[11px] mono" onClick={toggleCeiling}>
              CEILING {showCeiling ? "ON" : "OFF"}
            </button>
            <button
              className={`btn h-8 px-3 text-[11px] mono ${planOpen ? "btn-amber" : ""}`}
              onClick={togglePlan}
              disabled={!hasPlan}
              title="Show the drawing the twin was traced from"
            >
              FLOOR PLAN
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
              title="Lines show the steady field; dots are tracers moving through it"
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
            {doors.length > 0 && (
              <button
                className={`btn h-8 px-3 text-[11px] mono ${doorPanel ? "btn-amber" : ""}`}
                onClick={() => setDoorPanel(!doorPanel)}
                title="Open or close a traced door; the airflow re-solves through the doorway"
              >
                DOORS {doorsOpen}/{doors.length}
              </button>
            )}
            <button
              className={`btn h-8 px-3 text-[11px] mono ${assetPanel ? "btn-amber" : ""}`}
              onClick={() => setAssetPanel(!assetPanel)}
              title="Where the 3D machines come from: the in-house parametric library, sized from the plan"
            >
              ASSETS
            </button>
            <button
              className={`btn h-8 px-3 text-[11px] mono ${advisorOpen ? "btn-amber" : ""}`}
              onClick={() => setAdvisorOpen(!advisorOpen)}
              disabled={!vent}
              title="Finds the still air and tests fan / extract placements against the solved field"
            >
              FLOW ADVISOR
            </button>
            <button
              className={`btn h-8 px-3 text-[11px] mono ${sensingPanel ? "btn-amber" : ""}`}
              onClick={() => setSensingPanel(!sensingPanel)}
              title="Testbed sensing: MQTT nodes → Postgres → hotspot rule → fan control"
            >
              SENSING · LIVE
            </button>
            <button
              className="btn btn-amber h-8 px-3 text-[11px] mono"
              onClick={() => setVentPanel(true)}
              disabled={!vent}
              title={vent ? "Baseline vs proposed extraction report" : "Build the twin first"}
            >
              VENT REPORT
            </button>
            <Link
              href={`/simulate?project=${encodeURIComponent(String(routeParams?.id ?? ""))}`}
              className="btn h-8 px-3 text-[11px] mono"
              style={{ background: "var(--cyan)", color: "#071018", display: "inline-flex", alignItems: "center" }}
              title="Pick a room and run live 3D heat + airflow"
            >
              3D THERMAL SIM
            </Link>
          </div>
        </div>
        <div className="mono flex items-center justify-between border-t border-[var(--line-soft)] px-4 py-1.5 text-[9px] uppercase tracking-[0.16em] text-[var(--faint)]">
          <span>
            {scene.meta?.facility ? String(scene.meta.facility) : "digital twin"} · ceiling{" "}
            {scene.ceiling_height.toFixed(1)} m · footprint {scene.footprint.length}-pt
            {zoneMode
              ? ` · zone ${activeIndex + 1}/${zoneTwins.length}${splatMode ? " · splat world" : " · procedural"}`
              : splatMode
                ? worldModel?.twin_frame
                  ? " · solved in twin frame"
                  : " · splat world"
                : ""}
          </span>
          <span>
            {locked
              ? pointerMode === "drag"
                ? "WALKTHROUGH ACTIVE · DRAG TO LOOK"
                : "WALKTHROUGH ACTIVE"
              : "OVERVIEW · AIRFLOW MAP"}
          </span>
        </div>
      </div>
    </div>
  );
}
