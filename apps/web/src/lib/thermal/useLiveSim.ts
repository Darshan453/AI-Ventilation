"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { MinuteRow, ScenarioConfig, ShedSpec, Snapshot } from "./types";
import type { LiveScenario } from "./useThermalSim";

export interface LiveControls {
  hour: number;
  tMax: number;
  shields: boolean;
  speeds: Record<string, number>;
  closed: string[];
}

export interface LiveStats { simSeconds: number; simMinPerSec: number; envLoss: number; outHeat: number; heatIn: number }

/** Continuous live simulation in a worker. Exposes the latest frame as a one-snapshot LiveScenario. */
export function useLiveSim(spec: ShedSpec | null, initial: LiveControls, cfg: ScenarioConfig) {
  const worker = useRef<Worker | null>(null);
  const [controls, setControls] = useState<LiveControls>(initial);
  const [frame, setFrame] = useState<{ snap: Snapshot; row: MinuteRow } | null>(null);
  const [stats, setStats] = useState<LiveStats | null>(null);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (!spec) return;
    const w = new Worker(new URL("./liveWorker.ts", import.meta.url), { type: "module" });
    worker.current = w;
    w.onmessage = (ev) => {
      const m = ev.data;
      if (m.type !== "frame") return;
      setFrame({ snap: m.snap, row: m.row });
      setStats({ simSeconds: m.simSeconds, simMinPerSec: m.simMinPerSec, envLoss: m.envLoss, outHeat: m.outHeat, heatIn: m.heatIn });
    };
    w.postMessage({ type: "init", spec, ...initial });
    setRunning(true);
    return () => { w.terminate(); worker.current = null; setRunning(false); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spec]);

  const setFan = useCallback((id: string, speed: number) => {
    worker.current?.postMessage({ type: "fan", id, speed });
    setControls((c) => ({ ...c, speeds: { ...c.speeds, [id]: speed } }));
  }, []);
  const setOpening = useCallback((id: string, open: boolean) => {
    worker.current?.postMessage({ type: "opening", id, open });
    setControls((c) => ({ ...c, closed: open ? c.closed.filter((x) => x !== id) : [...c.closed, id] }));
  }, []);
  const setShields = useCallback((on: boolean) => {
    worker.current?.postMessage({ type: "shields", on });
    setControls((c) => ({ ...c, shields: on }));
  }, []);
  const setHour = useCallback((hour: number) => {
    worker.current?.postMessage({ type: "hour", hour });
    setControls((c) => ({ ...c, hour }));
  }, []);
  /** Swap the spec (e.g. a fan placed by hand) without restarting: the solver keeps its field. */
  const updateSpec = useCallback((next: ShedSpec, speeds: Record<string, number>) => {
    worker.current?.postMessage({ type: "spec", spec: next, speeds });
    setControls((c) => ({ ...c, speeds: { ...c.speeds, ...speeds } }));
  }, []);
  const pause = useCallback((p: boolean) => {
    worker.current?.postMessage({ type: p ? "pause" : "resume" });
    setRunning(!p);
  }, []);

  const live: LiveScenario | null = frame
    ? { config: { ...cfg, retrofitMode: "on", shields: controls.shields }, rows: [frame.row], snapshots: [frame.snap], progress: 1, status: "running", source: "live" }
    : null;

  return { live, stats, controls, running, setFan, setOpening, setShields, setHour, pause, updateSpec };
}
