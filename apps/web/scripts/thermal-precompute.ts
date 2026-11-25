// Precompute the default baseline + retrofit runs so /thermal opens instantly.
//   npx tsx scripts/thermal-precompute.ts
// Writes public/thermal/default.json (configs, rows, summaries) and default.bin (snapshots, int16-quantised).
import { mkdirSync, writeFileSync } from "node:fs";
import { PILOT_ZONE, defaultScenarios } from "../src/lib/thermal/pilot";
import { DEFAULT_DT, runScenario } from "../src/lib/thermal/run";
import { encodeSnapshots, packRows, configKey } from "../src/lib/thermal/precomputed";

const configs = defaultScenarios(6, 37);
const out: unknown[] = [];
const snaps = [];
for (const cfg of configs) {
  const t = Date.now();
  const r = runScenario(PILOT_ZONE, cfg, { dt: DEFAULT_DT });
  console.log(`${cfg.id}: ${((Date.now() - t) / 1000).toFixed(0)} s, kWh ${r.summary.fanKWh.toFixed(1)}, WBGT max ${r.summary.workerMaxWBGT.toFixed(1)}`);
  out.push({
    config: cfg,
    key: configKey(cfg, DEFAULT_DT),
    grid: r.grid,
    rows: packRows(r.rows),
    snapshotMinutes: r.snapshots.map((s) => s.minute),
    hotMap: Array.from(r.hotMap, (v) => Math.round(v * 1000) / 1000),
    summary: r.summary,
    computeMs: r.computeMs,
    dt: r.dt,
    meanCorrection: r.meanCorrection,
  });
  snaps.push(r.snapshots);
}
mkdirSync("public/thermal", { recursive: true });
writeFileSync("public/thermal/default.json", JSON.stringify({ version: 1, dt: DEFAULT_DT, scenarios: out }));
writeFileSync("public/thermal/default.bin", Buffer.from(encodeSnapshots(snaps.flat()).buffer));
console.log("wrote public/thermal/default.{json,bin}");
