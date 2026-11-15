"use client";

import { useMemo } from "react";
import { solveDoors } from "@/lib/doorflow";
import { useProjectStore } from "@/lib/store";

export default function DoorPanel() {
  const open = useProjectStore((s) => s.doorPanel);
  const scene = useProjectStore((s) => s.scene);
  const closedDoors = useProjectStore((s) => s.closedDoors);
  const toggleDoor = useProjectStore((s) => s.toggleDoor);
  const setAllDoors = useProjectStore((s) => s.setAllDoors);
  const setDoorPanel = useProjectStore((s) => s.setDoorPanel);

  const flows = useMemo(
    () => (scene ? solveDoors(scene, closedDoors) : []),
    [scene, closedDoors],
  );
  if (!open || !scene?.doors?.length) return null;

  const closedCount = scene.doors.filter((d) => closedDoors[d.id]).length;
  const openCount = scene.doors.length - closedCount;
  const total = flows.reduce((sum, f) => sum + (f.open ? f.q_m3h : 0), 0);
  const rows = [...flows].sort((a, b) => b.q_m3h - a.q_m3h);

  return (
    <div className="pointer-events-auto absolute bottom-28 left-4 z-30 w-[340px] max-w-[calc(100vw-2rem)]">
      <div className="panel p-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="mono text-[9px] uppercase tracking-[0.16em] text-[var(--amber)]">
              doorway airflow · buoyancy
            </div>
            <div className="mt-1 text-[13px] font-semibold">
              {openCount}/{scene.doors.length} doors open · {(total / 1000).toFixed(1)}k m³/h exchange
            </div>
          </div>
          <button
            className="mono text-[10px] text-[var(--faint)] hover:text-[var(--ink)]"
            onClick={() => setDoorPanel(false)}
          >
            close ×
          </button>
        </div>

        <div className="mono mt-2 rounded border border-[var(--line-soft)] bg-[#0a1017] px-2 py-1.5 text-[9px] leading-4 text-[var(--muted)]">
          q = ⅓·0.62·W·H<sup>1.5</sup>·√(g·ΔT/T). Warm air leaves along the top lane, cool air
          returns along the bottom; close the leaf and the flow stops and the wall seals.
        </div>

        <div className="mt-2 flex gap-2">
          <button className="btn btn-ghost h-7 flex-1 px-2 text-[10px] mono" onClick={() => setAllDoors(false)}>
            OPEN ALL
          </button>
          <button className="btn btn-ghost h-7 flex-1 px-2 text-[10px] mono" onClick={() => setAllDoors(true)}>
            CLOSE ALL
          </button>
        </div>

        <div className="mt-2 max-h-[46vh] overflow-auto pr-1">
          {rows.map((f) => {
            const door = scene.doors!.find((d) => d.id === f.id)!;
            return (
              <button
                key={f.id}
                className="flex w-full items-center justify-between gap-2 border-b border-[var(--line-soft)] py-1.5 text-left last:border-0"
                onClick={() => toggleDoor(f.id)}
                title="Toggle this door — the airflow re-solves"
              >
                <span className="min-w-0">
                  <span className="block truncate text-[11px] leading-4">{door.name}</span>
                  <span className="mono block text-[9px] text-[var(--faint)]">
                    {door.width.toFixed(1)} m wide · ΔT {f.dt.toFixed(1)} K
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  <span className={`mono text-right text-[11px] ${f.open ? "text-[var(--amber)]" : "text-[var(--faint)]"}`}>
                    {f.open ? `${f.q_m3h} m³/h` : "sealed"}
                  </span>
                  <span
                    className={`mono rounded border px-1.5 py-0.5 text-[9px] ${
                      f.open
                        ? "border-[rgba(245,165,36,0.5)] text-[var(--amber)]"
                        : "border-[var(--line)] text-[var(--faint)]"
                    }`}
                  >
                    {f.open ? "OPEN" : "SHUT"}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        <div className="mono mt-2 text-[9px] leading-4 text-[var(--faint)]">
          {flows.filter((f) => f.open && f.q_m3h === 0).length} open doors carry no exchange: the air on
          both faces is at the same temperature.
        </div>
      </div>
    </div>
  );
}
