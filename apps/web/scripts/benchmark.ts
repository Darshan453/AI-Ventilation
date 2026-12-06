// Benchmark the pilot melt & pour bay against published foundry WBGT measurements.
//   npx tsx scripts/benchmark.ts
// Runs the baseline (existing fans on, no shields) on real ERA5 weather, 10:00–14:00 (the window most
// field studies measure in), and writes per-section WBGT statistics to src/lib/thermal/reference/benchmark.json.
import { mkdirSync, writeFileSync } from "node:fs";
import { defaultScenarios, PILOT_ZONE } from "../src/lib/thermal/pilot";
import { runScenario } from "../src/lib/thermal/run";
import type { ShedSpec } from "../src/lib/thermal/types";
import { WEATHER_DAYS } from "../src/lib/thermal/weather";

const START = 10, HOURS = 4;
const out: Record<string, unknown>[] = [];
for (const day of WEATHER_DAYS) {
  const spec: ShedSpec = {
    ...PILOT_ZONE,
    climate: { ...PILOT_ZONE.climate, tMin: day.tMin, tMax: day.tMax, wGkg: day.wGkg, hourly: { label: day.label, T: day.T, SW: day.SW } },
  };
  const cfg = { ...defaultScenarios(START, day.tMax)[0], hours: HOURS };
  const t0 = Date.now();
  const r = runScenario(spec, cfg, { dt: 20 });
  const nodes = spec.sensors.map((s, i) => ({ s, i })).filter(({ s }) => s.role === "worker").map(({ s, i }) => {
    const wb = r.rows.map((row) => row.WBGT[i]).filter(Number.isFinite);
    const ta = r.rows.map((row) => row.T[i]);
    const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
    const sd = (a: number[]) => { const m = mean(a); return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length); };
    return {
      id: s.id, label: s.label,
      wbgtMean: +mean(wb).toFixed(2), wbgtSd: +sd(wb).toFixed(2), wbgtMax: +Math.max(...wb).toFixed(2),
      airMean: +mean(ta).toFixed(2), pctOver28: Math.round((100 * wb.filter((v) => v > 28).length) / wb.length),
    };
  });
  const outdoor = r.rows.map((row) => row.tOut);
  out.push({ day: day.id, label: day.label, outdoorMean: +(outdoor.reduce((a, b) => a + b, 0) / outdoor.length).toFixed(2), nodes });
  console.log(`${day.label}  (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  for (const n of nodes) console.log(`  ${n.id} ${n.label.padEnd(18)} WBGT ${n.wbgtMean} ± ${n.wbgtSd} (max ${n.wbgtMax})  air ${n.airMean} °C  >28: ${n.pctOver28}%`);
}
mkdirSync("src/lib/thermal/reference", { recursive: true });
writeFileSync("src/lib/thermal/reference/benchmark.json", JSON.stringify({ zone: PILOT_ZONE.name, startHour: START, hours: HOURS, scenario: "baseline", days: out }, null, 1));
