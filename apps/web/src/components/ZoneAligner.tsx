"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, errorMessage, fileUrl } from "@/lib/api";
import { useProjectStore } from "@/lib/store";
import type { SceneGraph, Vec2, WorldModelInfo, ZoneAlign } from "@/lib/types";
import { polygonBBox } from "@/lib/zones";
import { alignFromPoints } from "@/lib/zones";

/**
 * Two-click pinning. The operator clicks the walk start and walk end on the
 * floor plan; those two points plus the splat camera track give a similarity
 * transform (scale, yaw, translation) that seats the zone splat on its room.
 */
export default function ZoneAligner({
  scene,
  planUrl,
  projectId,
}: {
  scene: SceneGraph;
  planUrl: string | null;
  projectId: string;
}) {
  const world = scene.meta?.world_model as WorldModelInfo | undefined;
  const twins = useMemo(() => world?.zones ?? [], [world]);
  const portals = useMemo(() => world?.portals ?? [], [world]);
  const activeZoneId = useProjectStore((s) => s.activeZone);
  const setActiveZone = useProjectStore((s) => s.setActiveZone);
  const setZoneAlign = useProjectStore((s) => s.setZoneAlign);
  const close = useProjectStore((s) => s.closeAligner);

  const [start, setStart] = useState<Vec2 | null>(null);
  const [end, setEnd] = useState<Vec2 | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [planSize, setPlanSize] = useState<{ w: number; h: number } | null>(null);
  const originalAlign = useRef<ZoneAlign | null>(null);

  const zone = twins.find((z) => z.id === activeZoneId) ?? twins[0] ?? null;
  const bbox = useMemo(() => polygonBBox(scene.footprint), [scene.footprint]);
  const widthM = Math.max(1, bbox.maxX);
  const depthM = Math.max(1, bbox.maxZ);

  useEffect(() => {
    originalAlign.current = zone?.align ?? null;
    setStart(null);
    setEnd(null);
    setSaved(false);
    setError(null);
  }, [zone?.id]);

  const track = zone?.track ?? null;
  const draft = useMemo(() => {
    if (!track || track.length < 2 || !start || !end) return null;
    return alignFromPoints(track[0], track[track.length - 1], start, end);
  }, [track, start, end]);

  useEffect(() => {
    if (!zone || !draft) return;
    setZoneAlign(zone.id, draft);
    setSaved(false);
  }, [draft?.x, draft?.z, draft?.rot_y, draft?.scale, zone?.id, setZoneAlign]);

  const project = useCallback(
    (e: React.PointerEvent<SVGSVGElement>): Vec2 | null => {
      const rect = e.currentTarget.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width) * widthM;
      const z = ((e.clientY - rect.top) / rect.height) * depthM;
      if (x < 0 || z < 0 || x > widthM || z > depthM) return null;
      return [Math.round(x * 100) / 100, Math.round(z * 100) / 100];
    },
    [widthM, depthM],
  );

  function reset() {
    if (zone) setZoneAlign(zone.id, originalAlign.current);
    setStart(null);
    setEnd(null);
    setSaved(false);
  }

  async function save(next: boolean) {
    if (!zone || !draft) return;
    setSaving(true);
    setError(null);
    try {
      const res = await api<{ align?: ZoneAlign }>(
        `/api/projects/${projectId}/zones/${zone.id}/align`,
        {
          method: "POST",
          body: JSON.stringify({
            x: draft.x,
            z: draft.z,
            rot_y: draft.rot_y,
            scale: draft.scale,
            y: 0,
          }),
        },
      );
      const persisted: ZoneAlign = { ...draft, saved_at: res?.align?.saved_at ?? Date.now() / 1000 };
      originalAlign.current = persisted;
      setZoneAlign(zone.id, persisted);
      setSaved(true);
      if (next) {
        const pending = twins.find((z) => z.id !== zone.id && z.track && !z.align);
        if (pending) setActiveZone(pending.id);
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  const alignedCount = twins.filter((z) => z.align?.saved_at).length;
  const imageAspect = planSize ? planSize.w / planSize.h : widthM / depthM;
  const previewTrack = useMemo(() => {
    if (!zone?.track || !draft) return null;
    return zone.track.map(([x, z]) => {
      const c = Math.cos(draft.rot_y);
      const s = Math.sin(draft.rot_y);
      return [draft.scale * (c * x + s * z) + draft.x, draft.scale * (-s * x + c * z) + draft.z];
    });
  }, [zone, draft]);

  const polyPoints = (poly: Vec2[]) => poly.map((p) => `${p[0]},${p[1]}`).join(" ");

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#05080b]/95 backdrop-blur-sm">
      <div className="flex items-center justify-between border-b border-[var(--line)] px-4 py-3">
        <div className="flex items-center gap-3">
          <span className="chip chip-amber">PLAN ALIGN</span>
          <div className="text-[14px] font-semibold">Pin zone splats to the floor plan</div>
          <span className="mono text-[10px] uppercase tracking-wider text-[var(--faint)]">
            {alignedCount}/{twins.length} zones pinned
          </span>
        </div>
        <button className="btn btn-ghost h-8 px-3 text-[11px] mono" onClick={close}>
          CLOSE
        </button>
      </div>

      <div className="grid min-h-0 flex-1 gap-4 p-4 lg:grid-cols-[1.35fr_0.65fr]">
        <div className="panel flex min-h-0 flex-col p-3">
          {planUrl ? (
            <div
              className="relative mx-auto w-full"
              style={{ aspectRatio: `${imageAspect}`, maxWidth: `calc(52vh * ${imageAspect})` }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={fileUrl(planUrl)}
                alt="Floor plan"
                className="absolute inset-0 h-full w-full rounded border border-[var(--line)] object-fill"
                onLoad={(e) =>
                  setPlanSize({
                    w: e.currentTarget.naturalWidth || 1600,
                    h: e.currentTarget.naturalHeight || 900,
                  })
                }
              />
              <svg
                viewBox={`0 0 ${widthM} ${depthM}`}
                preserveAspectRatio="none"
                className="absolute inset-0 h-full w-full cursor-crosshair"
                onPointerDown={(e) => {
                  const point = project(e);
                  if (!point) return;
                  if (!start || (start && end)) {
                    setStart(point);
                    setEnd(null);
                    setSaved(false);
                  } else {
                    setEnd(point);
                    setSaved(false);
                  }
                }}
              >
                {scene.zones.map((z) => (
                  <polygon
                    key={z.id}
                    points={polyPoints(z.polygon)}
                    fill={z.id === zone?.id ? "rgba(245,165,36,0.14)" : "rgba(120,140,160,0.06)"}
                    stroke={z.id === zone?.id ? "rgba(245,165,36,0.8)" : "rgba(148,163,184,0.35)"}
                    strokeWidth={Math.max(0.03, widthM / 500)}
                  />
                ))}
                {portals.map((p, i) => (
                  <circle
                    key={i}
                    cx={p.x}
                    cy={p.z}
                    r={Math.max(0.18, widthM / 180)}
                    fill="rgba(53,201,216,0.55)"
                    stroke="#35c9d8"
                    strokeWidth={Math.max(0.02, widthM / 900)}
                  />
                ))}
                {previewTrack && (
                  <polyline
                    points={polyPoints(previewTrack as Vec2[])}
                    fill="none"
                    stroke="#f5a524"
                    strokeWidth={Math.max(0.05, widthM / 300)}
                    strokeDasharray={`${widthM / 90} ${widthM / 160}`}
                  />
                )}
                {start && <circle cx={start[0]} cy={start[1]} r={Math.max(0.2, widthM / 160)} fill="#f5a524" />}
                {end && <circle cx={end[0]} cy={end[1]} r={Math.max(0.2, widthM / 160)} fill="#35c9d8" />}
                {start && end && previewTrack && previewTrack.length > 1 && (
                  <line
                    x1={start[0]}
                    y1={start[1]}
                    x2={end[0]}
                    y2={end[1]}
                    stroke="#ffffff"
                    strokeOpacity={0.45}
                    strokeWidth={Math.max(0.02, widthM / 700)}
                  />
                )}
              </svg>
            </div>
          ) : (
            <div className="mono flex flex-1 items-center justify-center text-[11px] text-[var(--faint)]">
              No floor plan uploaded for this project.
            </div>
          )}
          <div className="mono mt-2 flex items-center justify-between text-[9px] uppercase tracking-[0.16em] text-[var(--faint)]">
            <span>plan · {widthM.toFixed(1)} × {depthM.toFixed(1)} m</span>
            <span>
              <span className="text-[var(--amber)]">● pick</span> start · <span className="text-[#35c9d8]">● pick</span> end ·{" "}
              <span className="text-[#35c9d8]">●</span> doorway
            </span>
          </div>
        </div>

        <div className="panel flex min-h-0 flex-col gap-3 overflow-y-auto p-4">
          <div>
            <div className="mono text-[10px] uppercase tracking-[0.16em] text-[var(--faint)]">Zones</div>
            <div className="mt-2 space-y-1.5">
              {twins.map((z) => (
                <button
                  key={z.id}
                  className={`flex w-full items-center justify-between gap-2 rounded-md border px-2.5 py-2 text-left transition-colors ${
                    z.id === zone?.id
                      ? "border-[rgba(245,165,36,0.5)] bg-[var(--amber-soft)]"
                      : "border-[var(--line-soft)] hover:border-[var(--line)]"
                  }`}
                  onClick={() => setActiveZone(z.id)}
                >
                  <div className="min-w-0">
                    <div className="truncate text-[12px] font-medium">{z.name}</div>
                    <div className="mono text-[9px] uppercase tracking-wider text-[var(--faint)]">
                      {z.error
                        ? "solve failed"
                        : !z.track
                          ? "no camera track"
                          : z.splat_url
                            ? "splat ready"
                            : "procedural only"}
                    </div>
                  </div>
                  <span
                    className={`mono text-[10px] ${
                      z.align?.saved_at
                        ? "text-[var(--ok)]"
                        : z.align
                          ? "text-[var(--amber)]"
                          : "text-[var(--faint)]"
                    }`}
                  >
                    {z.align?.saved_at ? "PINNED" : z.align ? "DRAFT" : "—"}
                  </span>
                </button>
              ))}
              {!twins.length && (
                <div className="mono text-[10px] text-[var(--faint)]">
                  This twin has no video zones yet.
                </div>
              )}
            </div>
          </div>

          <div className="rounded-md border border-[var(--line-soft)] p-3">
            <div className="mono text-[10px] uppercase tracking-[0.16em] text-[var(--faint)]">Two-click pin</div>
            <ol className="mt-2 list-decimal space-y-1 pl-4 text-[11px] leading-5 text-[var(--muted)]">
              <li>Click where the walk started on the plan.</li>
              <li>Click where it ended.</li>
              <li>Check the orange track sits on the walked route, then save.</li>
            </ol>
            <div className="mono mt-2 text-[10px] leading-4 text-[var(--faint)]">
              {!zone?.track
                ? "This zone has no camera track — run the pipeline on the zone frames first."
                : start && end
                  ? `scale ×${draft?.scale.toFixed(2) ?? "—"} · yaw ${draft ? ((draft.rot_y * 180) / Math.PI).toFixed(1) : "—"}°`
                  : start
                    ? "Now click the walk end."
                    : "Click the walk start."}
            </div>
          </div>

          {error && <div className="mono text-[10px] leading-4 text-[var(--bad)]">{error}</div>}

          <div className="mt-auto flex flex-wrap gap-2">
            <button
              className="btn btn-amber h-8 px-3 text-[11px] mono"
              disabled={!draft || saving}
              onClick={() => save(false)}
            >
              {saving ? "SAVING…" : saved ? "SAVED" : "SAVE PIN"}
            </button>
            <button
              className="btn h-8 px-3 text-[11px] mono"
              disabled={!draft || saving}
              onClick={() => save(true)}
            >
              SAVE & NEXT
            </button>
            <button className="btn btn-ghost h-8 px-3 text-[11px] mono" onClick={reset} disabled={!start}>
              RESET
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
