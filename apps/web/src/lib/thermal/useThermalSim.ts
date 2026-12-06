"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { configKey, decodeSnapshots, unpackRows } from "./precomputed";
import type { MinuteRow, ScenarioConfig, ScenarioSummary, ShedSpec, Snapshot } from "./types";

export interface LiveScenario {
  config: ScenarioConfig;
  rows: MinuteRow[];
  snapshots: Snapshot[];
  progress: number;
  status: "idle" | "running" | "done" | "error";
  summary?: ScenarioSummary;
  hotMap?: Float32Array;
  computeMs?: number;
  dt?: number;
  meanCorrection?: number;
  error?: string;
  source?: "precomputed" | "live";
}

/**
 * Runs each scenario in its own Web Worker (in parallel) and exposes the results as they stream in.
 * `version` bumps whenever new data arrives so consumers can re-render cheaply.
 */
export function useThermalSim(spec: ShedSpec) {
  const [scenarios, setScenarios] = useState<LiveScenario[]>([]);
  const [version, setVersion] = useState(0);
  const workers = useRef<Worker[]>([]);
  const store = useRef<LiveScenario[]>([]);

  const stop = useCallback(() => {
    workers.current.forEach((w) => w.terminate());
    workers.current = [];
  }, []);

  const run = useCallback((configs: ScenarioConfig[], dt: number) => {
    stop();
    store.current = configs.map((config) => ({ config, rows: [], snapshots: [], progress: 0, status: "running", source: "live" }));
    setScenarios([...store.current]);
    configs.forEach((cfg, idx) => {
      const w = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
      workers.current.push(w);
      w.onmessage = (ev) => {
        const m = ev.data;
        const s = store.current[idx];
        if (!s) return;
        if (m.type === "progress") s.progress = m.fraction;
        else if (m.type === "partial") {
          s.rows.push(...m.rows);
          s.snapshots.push(m.snap);
        } else if (m.type === "done") {
          s.rows.push(...m.rows);
          s.status = "done";
          s.progress = 1;
          s.summary = m.summary;
          s.hotMap = m.hotMap;
          s.computeMs = m.computeMs;
          s.dt = m.dt;
          s.meanCorrection = m.meanCorrection;
          w.terminate();
        }
        store.current[idx] = { ...s };
        setScenarios([...store.current]);
        setVersion((v) => v + 1);
      };
      w.onerror = (e) => {
        const s = store.current[idx];
        if (s) { s.status = "error"; s.error = e.message; store.current[idx] = { ...s }; setScenarios([...store.current]); }
      };
      w.postMessage({ type: "start", spec, cfg, dt });
    });
  }, [spec, stop]);

  /** Load the shipped precomputed run if it matches these configs exactly. Returns false otherwise. */
  const load = useCallback(async (configs: ScenarioConfig[], dt: number): Promise<boolean> => {
    try {
      const meta = await (await fetch("/thermal/default.json")).json();
      const want = configs.map((c) => configKey(c, dt));
      const have: string[] = meta.scenarios.map((x: { key: string }) => x.key);
      if (want.length !== have.length || want.some((k, i) => k !== have[i])) return false;
      const buf = await (await fetch("/thermal/default.bin")).arrayBuffer();
      stop();
      let offset = 0;
      store.current = meta.scenarios.map((x: {
        config: ScenarioConfig; grid: { NX: number; NY: number; NZ: number }; rows: never; snapshotMinutes: number[];
        hotMap: number[]; summary: ScenarioSummary; computeMs: number; dt: number; meanCorrection: number;
      }) => {
        const cells = x.grid.NX * x.grid.NY * x.grid.NZ;
        const snapshots = decodeSnapshots(buf, x.snapshotMinutes, cells, offset);
        offset += x.snapshotMinutes.length;
        return {
          config: x.config, rows: unpackRows(x.rows), snapshots, progress: 1, status: "done",
          summary: x.summary, hotMap: Float32Array.from(x.hotMap), computeMs: x.computeMs, dt: x.dt,
          meanCorrection: x.meanCorrection, source: "precomputed",
        } satisfies LiveScenario;
      });
      setScenarios([...store.current]);
      setVersion((v) => v + 1);
      return true;
    } catch {
      return false;
    }
  }, [stop]);

  useEffect(() => stop, [stop]);

  return { scenarios, version, run, load, stop };
}

/** Interpolated field sample helpers on cell-centred snapshot arrays (NX*NY*NZ, index i + NX*(j + NY*k)). */
export function snapshotPair(snaps: Snapshot[], minute: number): { a: Snapshot; b: Snapshot; t: number } | null {
  if (!snaps.length) return null;
  if (minute <= snaps[0].minute) return { a: snaps[0], b: snaps[0], t: 0 };
  for (let n = 0; n < snaps.length - 1; n++) {
    const a = snaps[n], b = snaps[n + 1];
    if (minute >= a.minute && minute <= b.minute) {
      const span = Math.max(1e-6, b.minute - a.minute);
      return { a, b, t: (minute - a.minute) / span };
    }
  }
  const last = snaps[snaps.length - 1];
  return { a: last, b: last, t: 0 };
}

export function sampleCell(arr: Float32Array, NX: number, NY: number, NZ: number, x: number, y: number, z: number): number {
  let fx = x - 0.5, fy = y - 0.5, fz = z - 0.5;
  fx = Math.min(NX - 1, Math.max(0, fx)); fy = Math.min(NY - 1, Math.max(0, fy)); fz = Math.min(NZ - 1, Math.max(0, fz));
  const i0 = Math.min(NX - 2, fx | 0), j0 = Math.min(NY - 2, fy | 0), k0 = Math.min(NZ - 2, fz | 0);
  const tx = fx - i0, ty = fy - j0, tz = fz - k0;
  const sy = NX, sz = NX * NY;
  const b = i0 + NX * (j0 + NY * k0);
  const c00 = arr[b] * (1 - tx) + arr[b + 1] * tx;
  const c10 = arr[b + sy] * (1 - tx) + arr[b + sy + 1] * tx;
  const c01 = arr[b + sz] * (1 - tx) + arr[b + sz + 1] * tx;
  const c11 = arr[b + sz + sy] * (1 - tx) + arr[b + sz + sy + 1] * tx;
  return (c00 * (1 - ty) + c10 * ty) * (1 - tz) + (c01 * (1 - ty) + c11 * ty) * tz;
}
