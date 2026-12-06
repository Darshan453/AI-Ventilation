"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useProjectStore } from "@/lib/store";
import { obstaclesFromScene } from "@/lib/flow";
import { THRESHOLDS, floorShare, suggestFix, zoneStats, type Fix } from "@/lib/advisor";
import { setCameraFocus } from "@/lib/cameraFocus";

const pct = (share: number) => `${Math.round(share * 100)}%`;
const m2 = (area: number) => `${Math.round(area)} m²`;

function ShareBar({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="mono w-9 text-[9px] text-[var(--faint)]">{label}</span>
      <div className="h-1.5 flex-1 overflow-hidden rounded-sm bg-white/5">
        <div
          className="h-full rounded-sm transition-[width] duration-500"
          style={{ width: `${Math.min(100, Math.round(value * 100))}%`, background: color }}
        />
      </div>
      <span className="mono w-7 text-right text-[9px]" style={{ color }}>
        {pct(value)}
      </span>
    </div>
  );
}

export default function FlowAdvisor() {
  const open = useProjectStore((s) => s.advisorOpen);
  const locked = useProjectStore((s) => s.locked);
  const setOpen = useProjectStore((s) => s.setAdvisorOpen);
  const scene = useProjectStore((s) => s.scene);
  const solved = useProjectStore((s) => s.solved);
  const ventFlow = useProjectStore((s) => s.vent?.flow ?? null);
  const devices = useProjectStore((s) => s.devices);
  const rackCount = useProjectStore((s) => s.placedObstacles.length);
  const focusId = useProjectStore((s) => s.focusZone);
  const setFocus = useProjectStore((s) => s.setFocusZone);
  const setProposed = useProjectStore((s) => s.setProposed);
  const addDevice = useProjectStore((s) => s.addDevice);
  const removeDevice = useProjectStore((s) => s.removeDevice);
  const clearDevices = useProjectStore((s) => s.clearDevices);
  const thresholdMs = useProjectStore((s) => s.thresholdMs);
  const setThresholdMs = useProjectStore((s) => s.setThresholdMs);
  const [fix, setFix] = useState<Fix | null>(null);
  const [applied, setApplied] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [thinking, setThinking] = useState(false);
  const fixRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!fix) return;
    fixRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [fix]);

  const placed = useProjectStore((s) => s.placedObstacles);
  const zones = scene?.zones ?? [];
  const stats = useMemo(
    () => (solved ? zoneStats(solved, zones, thresholdMs) : []),
    [solved, zones, thresholdMs],
  );
  const ranked = useMemo(() => [...stats].sort((a, b) => b.deadShare - a.deadShare), [stats]);
  const focus = stats.find((s) => s.id === focusId) ?? ranked[0] ?? null;
  const stagnantRooms = ranked.filter((s) => s.deadShare >= 0.1).length;

  // A new rack or a new proposal changes the field, so an old suggestion is stale.
  useEffect(() => {
    setFix(null);
    setApplied(false);
    setAttempted(false);
    setProposed(null);
  }, [rackCount, thresholdMs, setProposed]);

  useEffect(() => {
    if (!open || focusId || !ranked.length) return;
    setFocus(ranked[0].id);
  }, [open, focusId, ranked, setFocus]);

  // The panel is for the plan view; walking starts with a clear screen.
  useEffect(() => {
    if (!locked) return;
    setOpen(false);
    setCameraFocus(null);
    setProposed(null);
  }, [locked, setOpen, setProposed]);

  if (!open || !scene) return null;

  const runSuggest = () => {
    if (!solved || !ventFlow || !focus || !focusId) return;
    setThinking(true);
    setFix(null);
    setAttempted(true);
    // Let the button paint first; the search re-solves a few dozen times.
    setTimeout(() => {
      const result = suggestFix({
        // The survey field, not the already-deflected solve: solveFlow re-applies
        // obstacles, so feeding it a solved field would count them twice.
        flow: ventFlow,
        obstacles: [...obstaclesFromScene(scene), ...placed],
        walls: scene.walls,
        devices,
        zones,
        focusId,
        threshold: thresholdMs,
      });
      setFix(result);
      setProposed(
        result ? { device: result.device, note: `${pct(result.before.deadShare)} → ${pct(result.after.deadShare)} in ${result.before.name}` } : null,
      );
      setThinking(false);
    }, 30);
  };

  const share = solved ? floorShare(stats) : 0;
  const proposed = devices.length;

  const dropProposal = (id: string) => {
    removeDevice(id);
    setApplied(false);
    setFix(null);
    setAttempted(false);
    setProposed(null);
  };

  return (
    <div className="pointer-events-auto fixed right-4 top-20 z-30 flex max-h-[calc(100vh-190px)] w-[352px] flex-col gap-2 overflow-y-auto">
      <div className="panel p-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="chip chip-amber">flow advisor</span>
          </div>
          <div className="flex items-center gap-2">
            {solved && (
              <span
                className={`mono text-[10px] ${share >= 0.2 ? "text-[var(--bad)]" : "text-[var(--ok)]"}`}
                title="Still air across the surveyed floor, live"
              >
                {pct(share)} still
              </span>
            )}
            <button
              className="mono text-[10px] text-[var(--faint)] hover:text-[var(--text)]"
              onClick={() => {
                setOpen(false);
                setCameraFocus(null);
                setProposed(null);
              }}
            >
              CLOSE
            </button>
          </div>
        </div>

        {!solved ? (
          <div className="mono mt-3 text-[10px] text-[var(--muted)]">
            Build the twin first — the advisor reads the solved airflow.
          </div>
        ) : (
          <>
            <div className="mono mt-2 text-[9px] leading-relaxed text-[var(--faint)]">
              Steady model, ~0.7 m grid at 1 m height. Not CFD — confirm the final layout with one
              measured point.
            </div>

            <div className="mt-3 text-[12px] leading-snug">
              {stagnantRooms > 0 ? (
                <>
                  <span className="font-semibold">{stagnantRooms}</span> of {stats.length} rooms{" "}
                  {stagnantRooms === 1 ? "sits" : "sit"} below the {thresholdMs.toFixed(2)} m/s
                  still-air line. Worst:{" "}
                  <span className="font-semibold">{ranked[0]?.name}</span> — {m2(ranked[0]?.deadM2 ?? 0)} (
                  {pct(ranked[0]?.deadShare ?? 0)}).
                </>
              ) : (
                <>No room is below the still-air line right now.</>
              )}
            </div>

            <div className="mt-3 flex items-center gap-1">
              <span className="mono text-[9px] uppercase tracking-[0.16em] text-[var(--faint)]">
                still line
              </span>
              {THRESHOLDS.map((t) => (
                <button
                  key={t}
                  onClick={() => setThresholdMs(t)}
                  className={`mono rounded border px-1.5 py-0.5 text-[9px] transition-colors ${
                    Math.abs(t - thresholdMs) < 1e-6
                      ? "border-[rgba(245,165,36,0.5)] bg-[var(--amber-soft)] text-[var(--amber)]"
                      : "border-[var(--line)] text-[var(--faint)] hover:text-[var(--muted)]"
                  }`}
                >
                  {t.toFixed(2)}
                </button>
              ))}
              <span className="mono text-[9px] text-[var(--faint)]">m/s</span>
            </div>
            <div className="mono mt-1 text-[9px] text-[var(--faint)]">
              below this, heat and welding fume stop lifting at the work zone
            </div>

            <div className="mono mt-3 text-[9px] uppercase tracking-[0.16em] text-[var(--faint)]">
              still air by room · click to focus
            </div>
            <div className="mt-1 space-y-0.5">
              {ranked.map((s) => {
                const active = s.id === focus?.id;
                return (
                  <button
                    key={s.id}
                    onClick={() => setFocus(s.id)}
                    className={`flex w-full items-baseline justify-between rounded px-2 py-0.5 text-left transition-colors ${
                      active ? "bg-[rgba(245,165,36,0.12)]" : "hover:bg-white/5"
                    }`}
                  >
                    <span className={`text-[11px] ${active ? "text-[var(--text)]" : "text-[var(--muted)]"}`}>
                      {s.name}
                    </span>
                    <span className="mono flex items-baseline gap-2 text-[10px]">
                      <span className={s.deadShare >= 0.25 ? "text-[var(--bad)]" : "text-[var(--amber)]"}>
                        {pct(s.deadShare)}
                      </span>
                      <span className="text-[var(--faint)]">{m2(s.deadM2)}</span>
                    </span>
                  </button>
                );
              })}
            </div>

            <button
              className="btn btn-amber mt-3 h-8 w-full text-[11px] mono"
              onClick={runSuggest}
              disabled={thinking || !focus || (focus?.deadShare ?? 0) < 0.02}
            >
              {thinking
                ? "TESTING PLACEMENTS…"
                : (focus?.deadShare ?? 0) < 0.02
                  ? `${focus?.name ?? ""} · NOTHING STILL LEFT`
                  : `SUGGEST A FIX · ${focus?.name ?? ""}`}
            </button>

            {fix && (
              <div ref={fixRef} className="panel-soft mt-2 p-3">
                <div className="mono flex items-baseline justify-between text-[9px] uppercase tracking-[0.16em] text-[var(--amber)]">
                  <span>{fix.device.kind === "extract" ? "add an extract" : "add a supply fan"}</span>
                  {applied && <span className="text-[var(--ok)]">applied</span>}
                </div>
                <div className="mt-1 text-[11px]">
                  At {fix.device.x.toFixed(1)} m, {fix.device.z.toFixed(1)} m in {fix.before.name}
                  {fix.device.kind === "supply" ? ", aimed at the still air." : "."}
                </div>
                <div className="mt-2 space-y-1">
                  <ShareBar label="now" value={fix.before.deadShare} color="var(--amber)" />
                  <ShareBar label="after" value={fix.after.deadShare} color="var(--ok)" />
                </div>
                <div className="mono mt-1 text-[9px] text-[var(--faint)]">
                  still air in {fix.before.name} · whole floor {pct(fix.floorBefore)} →{" "}
                  {pct(fix.floorAfter)} · {fix.evaluated} placements tested
                </div>
                <div className="mono text-[9px] text-[var(--faint)]">
                  0.75 kW · ~3,000 m³/h · ≈2,250 kWh/yr at 12 h × 250 d
                </div>
                <button
                  className="mono mt-2 text-[9px] text-[var(--cyan)] underline"
                  onClick={() => setCameraFocus({ x: fix.device.x, z: fix.device.z })}
                >
                  show the proposed spot in 3D
                </button>
                <div className="mt-2 flex gap-2">
                  {applied ? (
                    <button
                      className="btn btn-ghost h-7 flex-1 text-[10px] mono"
                      onClick={() => dropProposal(fix.device.id)}
                    >
                      REMOVE THIS PROPOSAL
                    </button>
                  ) : (
                    <>
                      <button
                        className="btn btn-amber h-7 flex-1 text-[10px] mono"
                        onClick={() => {
                          addDevice(fix.device);
                          setApplied(true);
                          setProposed(null);
                        }}
                      >
                        APPLY
                      </button>
                      <button
                        className="btn btn-ghost h-7 text-[10px] mono"
                        onClick={() => {
                          setFix(null);
                          setProposed(null);
                        }}
                      >
                        DISMISS
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}

            {attempted && !fix && !thinking && focus && (
              <div className="panel-soft mt-2 p-3">
                <div className="mono text-[9px] uppercase tracking-[0.16em] text-[var(--faint)]">
                  no single placement clears it
                </div>
                <div className="mt-1 text-[11px] leading-snug text-[var(--muted)]">
                  What is left in {focus.name} sits in a rack wake or behind a wall. Move the rack, or
                  propose a second extract.
                </div>
              </div>
            )}

            {proposed > 0 && (
              <div className="mt-1 border-t border-[var(--line-soft)] pt-1">
                {devices.map((d) => (
                  <div key={d.id} className="flex items-baseline justify-between">
                    <span className="mono text-[9px] text-[var(--muted)]">
                      on the floor · {d.kind} {d.x.toFixed(1)} m, {d.z.toFixed(1)} m
                    </span>
                    <button
                      className="mono text-[9px] text-[var(--faint)] hover:text-[var(--bad)]"
                      onClick={() => dropProposal(d.id)}
                    >
                      REMOVE
                    </button>
                  </div>
                ))}
                {proposed > 1 && (
                  <button
                    className="mono text-[9px] text-[var(--amber)] underline"
                    onClick={() => {
                      clearDevices();
                      setApplied(false);
                      setFix(null);
                      setAttempted(false);
                      setProposed(null);
                    }}
                  >
                    clear all proposals
                  </button>
                )}
              </div>
            )}



          </>
        )}
      </div>

    </div>
  );
}
