"use client";

import { useMemo } from "react";
import type { PipelineEvent, ProjectDetail, WorldModelInfo } from "@/lib/types";
import { fileUrl } from "@/lib/api";
import { useProjectStore } from "@/lib/store";
import { derivedPortals } from "@/lib/zones";

const TEAMS: Array<[string, string]> = [
  ["structure", "Structure & Geometry"],
  ["equipment", "Equipment & Heat Sources"],
  ["openings", "Openings & Obstructions"],
  ["hvac", "Ventilation Systems"],
  ["materials", "Materials & Surfaces"],
  ["safety", "Safety & Navigation"],
];

const STEPS: Array<[string, string]> = [
  ["floorplan", "Floor plan survey"],
  ["teams", "Six agent teams"],
  ["cse", "Consensus synthesis"],
  ["world", "World model / splat"],
];

function StatusIcon({ status }: { status: "pending" | "running" | "completed" | "failed" }) {
  if (status === "running") return <span className="pulse-dot" />;
  if (status === "completed") return <span className="text-[var(--ok)] text-[13px] leading-none">✓</span>;
  if (status === "failed") return <span className="text-[var(--bad)] text-[13px] leading-none">×</span>;
  return <span className="h-[7px] w-[7px] rounded-full border border-[var(--faint)]" />;
}

export default function PipelinePanel({
  detail,
  events,
  running,
  onRun,
  onOpenViewer,
  onAlignZone,
}: {
  detail: ProjectDetail;
  events: PipelineEvent[];
  running: boolean;
  onRun: () => void;
  onOpenViewer: () => void;
  onAlignZone: (zoneId: string) => void;
}) {
  const { project, assets } = detail;
  const liveScene = useProjectStore((s) => s.scene);
  const scene = liveScene ?? detail.scene;
  const worldModel = (scene?.meta?.world_model ?? null) as WorldModelInfo | null;
  const zoneTwins = worldModel?.zones ?? [];
  const portalCount = derivedPortals(zoneTwins).length;

  const stageMap = useMemo(() => {
    const map = new Map<string, Record<string, any>>();
    for (const e of events) if (e.type === "stage") map.set(e.data.stage, e.data);
    return map;
  }, [events]);

  const teamMap = useMemo(() => {
    const map = new Map<string, Record<string, any>>();
    for (const e of events) if (e.type === "team") map.set(e.data.id, e.data);
    return map;
  }, [events]);

  const logs = useMemo(
    () =>
      [...events]
        .reverse()
        .filter(
          (e) =>
            e.type === "warning" ||
            e.type === "error" ||
            (e.type === "stage" && e.data.stage === "world") ||
            (e.type === "team" && e.data.status === "completed"),
        )
        .slice(0, 6),
    [events],
  );

  const sceneReady = Boolean(scene) || events.some((e) => e.type === "scene");
  const failed = events.some((e) => e.type === "error");

  return (
    <div className="mx-auto grid w-full max-w-6xl gap-4 px-4 pb-10 pt-24 lg:grid-cols-[1.05fr_0.95fr]">
      <div className="panel p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="mono text-[10px] uppercase tracking-[0.16em] text-[var(--faint)]">
              Reconstruction pipeline
            </div>
            <h1 className="mt-1 text-[22px] font-semibold leading-tight">{project.name}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="chip">{project.facility_type}</span>
              <span className="chip">{project.width_m} m wide</span>
              <span className="chip">ceiling {project.ceiling_m} m</span>
              <span className="chip">{assets.length} scan sources</span>
            </div>
          </div>
          <span
            className={`chip ${
              sceneReady ? "chip-ok" : failed ? "chip-bad" : running ? "chip-amber" : ""
            }`}
          >
            {sceneReady ? "twin ready" : failed ? "failed" : running ? "running" : "awaiting run"}
          </span>
        </div>

        <div className="mt-5 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {STEPS.map(([key, label], i) => {
            const stage = stageMap.get(key);
            const status: "pending" | "running" | "completed" | "failed" =
              stage?.status === "completed"
                ? "completed"
                : stage?.status === "running"
                  ? "running"
                  : stage?.status === "failed"
                    ? "failed"
                    : "pending";
            return (
              <div key={key} className="panel-soft p-3">
                <div className="flex items-center justify-between">
                  <span className="mono text-[10px] text-[var(--faint)]">0{i + 1}</span>
                  <StatusIcon status={sceneReady && key === "cse" ? "completed" : status} />
                </div>
                <div className="mt-2 text-[13px] font-medium">{label}</div>
                <div className="mono mt-1 h-8 text-[10px] leading-4 text-[var(--muted)]">
                  {stage?.message ?? "queued"}
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-5 flex items-center justify-between">
          <div className="mono text-[10px] uppercase tracking-[0.16em] text-[var(--faint)]">Agent teams</div>
          <div className="mono text-[10px] text-[var(--faint)]">
            asyncio.gather · {[...teamMap.values()].filter((t) => t.status === "completed").length}/6 reported
          </div>
        </div>

        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {TEAMS.map(([id, name]) => {
            const t = teamMap.get(id);
            const status: "pending" | "running" | "completed" | "failed" =
              t?.status === "completed" ? "completed" : t?.status === "running" ? "running" : t?.status === "failed" ? "failed" : "pending";
            return (
              <div
                key={id}
                className={`panel-soft p-3 transition-colors ${
                  status === "running" ? "border-[rgba(245,165,36,0.4)]" : ""
                }`}
              >
                <div className="flex items-center gap-2">
                  <StatusIcon status={status} />
                  <span className="text-[12px] font-medium">{name}</span>
                  {typeof t?.object_count === "number" && (
                    <span className="mono ml-auto text-[10px] text-[var(--faint)]">
                      {t.object_count} obj
                    </span>
                  )}
                </div>
                <div className="mono mt-1.5 line-clamp-2 min-h-[26px] text-[10px] leading-[13px] text-[var(--muted)]">
                  {t?.summary ?? (status === "pending" ? "queued" : "analyzing photos…")}
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2">
          {sceneReady ? (
            <button className="btn btn-amber" onClick={onOpenViewer}>
              OPEN WALKTHROUGH
            </button>
          ) : (
            <button className="btn btn-amber" onClick={onRun} disabled={running}>
              {running ? "RECONSTRUCTING…" : "START RECONSTRUCTION"}
            </button>
          )}
          <button className="btn" onClick={onRun} disabled={running || !assets.length}>
            RE-RUN PIPELINE
          </button>
          {failed && (
            <span className="mono text-[11px] text-[var(--bad)]">
              pipeline failed — check the log and retry
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-4">
        <div className="panel p-5">
          <div className="mono text-[10px] uppercase tracking-[0.16em] text-[var(--faint)]">
            Scan sources
          </div>
          <div className="mt-3 grid grid-cols-4 gap-2">
            {assets.slice(0, 8).map((asset) => (
              <div key={asset.id} className="group relative overflow-hidden rounded-md border border-[var(--line)]">
                {asset.kind === "video" && !asset.poster_url ? (
                  <div className="mono flex h-16 w-full items-center justify-center bg-black/50 text-[8px] uppercase tracking-wider text-[var(--faint)]">
                    video
                  </div>
                ) : (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={fileUrl(asset.kind === "video" ? asset.poster_url! : asset.url)}
                    alt={asset.filename}
                    className="h-16 w-full object-cover opacity-90"
                  />
                )}
                <div className="mono absolute inset-x-0 bottom-0 truncate bg-black/60 px-1.5 py-0.5 text-[8px] uppercase tracking-wider text-[var(--muted)]">
                  {asset.kind === "floorplan"
                    ? "PLAN"
                    : asset.kind === "video"
                      ? `${asset.zones?.length ?? 0} ZONES`
                      : asset.area_label || "AUTO"}
                </div>
              </div>
            ))}
          </div>
          <div className="mono mt-3 text-[10px] leading-4 text-[var(--faint)]">
            Vision extracts walls, openings and equipment hints; structures always come from the surveyed
            floor plan.
          </div>
        </div>

        {zoneTwins.length > 0 && (
          <div className="panel p-5">
            <div className="flex items-center justify-between">
              <div className="mono text-[10px] uppercase tracking-[0.16em] text-[var(--faint)]">
                Video zones
              </div>
              <span className="chip">
                {zoneTwins.filter((z) => z.align?.saved_at).length}/{zoneTwins.length} pinned ·{" "}
                {portalCount} doorways
              </span>
            </div>
            <div className="mt-3 space-y-1.5">
              {zoneTwins.map((zone) => (
                <div
                  key={zone.id}
                  className="flex items-center justify-between gap-2 rounded-md border border-[var(--line-soft)] px-2.5 py-2"
                >
                  <div className="min-w-0">
                    <div className="truncate text-[12px] font-medium">{zone.name}</div>
                    <div className="mono text-[9px] uppercase tracking-wider text-[var(--faint)]">
                      {zone.error
                        ? "solve failed"
                        : !zone.track
                          ? "no camera track"
                          : zone.splat_url
                            ? `splat ready · ${zone.frames ?? 0} posed frames`
                            : `${zone.frames ?? 0} posed frames · splat gated`}
                    </div>
                  </div>
                  <button
                    className="btn h-7 px-2 text-[10px] mono"
                    onClick={() => onAlignZone(zone.id)}
                    disabled={!zone.track}
                    title={zone.track ? "Pin this zone onto the floor plan" : "Run the pipeline first"}
                  >
                    {zone.align ? "RE-PIN" : "ALIGN"}
                  </button>
                </div>
              ))}
            </div>
            {worldModel?.note && (
              <div className="mono mt-2 text-[10px] leading-4 text-[var(--amber)]">{worldModel.note}</div>
            )}
          </div>
        )}

        <div className="panel flex-1 p-5">
          <div className="flex items-center justify-between">
            <div className="mono text-[10px] uppercase tracking-[0.16em] text-[var(--faint)]">
              Event stream
            </div>
            <span className="chip chip-ok">live</span>
          </div>
          <div className="scroll-thin mt-3 max-h-64 space-y-2 overflow-y-auto pr-1">
            {logs.length === 0 && (
              <div className="mono text-[11px] text-[var(--faint)]">
                No events yet. Start the reconstruction to stream team findings.
              </div>
            )}
            {logs.map((e) => (
              <div key={e.id} className="panel-soft px-3 py-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`mono text-[9px] uppercase tracking-wider ${
                      e.type === "error"
                        ? "text-[var(--bad)]"
                        : e.type === "warning"
                          ? "text-[var(--amber)]"
                          : "text-[var(--ok)]"
                    }`}
                  >
                    {e.type === "team" ? e.data.id : e.type}
                  </span>
                  <span className="mono ml-auto text-[9px] text-[var(--faint)]">
                    {new Date(e.ts * 1000).toLocaleTimeString()}
                  </span>
                </div>
                <div className="mt-1 text-[11px] leading-4 text-[var(--muted)]">
                  {e.type === "team" ? e.data.summary : e.data.message}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
