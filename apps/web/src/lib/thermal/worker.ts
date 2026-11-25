/// <reference lib="webworker" />
// Runs one scenario off the main thread and streams snapshots + minute rows as they are computed.
import { runScenario } from "./run";
import type { ScenarioConfig, ShedSpec } from "./types";

interface StartMsg { type: "start"; spec: ShedSpec; cfg: ScenarioConfig; dt: number }

const ctx = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = (ev: MessageEvent<StartMsg>) => {
  if (ev.data.type !== "start") return;
  const { spec, cfg, dt } = ev.data;
  let sentRows = 0;
  const result = runScenario(spec, cfg, {
    dt,
    onProgress: (fraction, label) => ctx.postMessage({ type: "progress", fraction, label }),
    onPartial: (snap, rows) => {
      const fresh = rows.slice(sentRows);
      sentRows = rows.length;
      ctx.postMessage({ type: "partial", snap, rows: fresh });
    },
  });
  const fresh = result.rows.slice(sentRows);
  ctx.postMessage({
    type: "done",
    rows: fresh,
    hotMap: result.hotMap,
    summary: result.summary,
    computeMs: result.computeMs,
    dt: result.dt,
    meanCorrection: result.meanCorrection,
    grid: result.grid,
  });
};
