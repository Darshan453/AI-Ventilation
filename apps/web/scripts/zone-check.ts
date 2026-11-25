// Plan → zone → thermal check:  npx tsx scripts/zone-check.ts <twin.json> [zoneId] [hours]
import { readFileSync } from "node:fs";
import { buildZoneSpec, zoneArea, zoneCells, heatFor } from "../src/lib/thermal/fromScene";
import { defaultScenarios } from "../src/lib/thermal/pilot";
import { runScenario } from "../src/lib/thermal/run";
import type { SceneGraph } from "../src/lib/types";

const raw = JSON.parse(readFileSync(process.argv[2], "utf8"));
const scene: SceneGraph = raw.scene ?? raw;
const zoneId = process.argv[3];
const hours = Number(process.argv[4] ?? 1);
if (!zoneId) {
  const rows = scene.zones.map((z) => {
    const objs = scene.objects.filter((o) => {
      const p = z.polygon; let r = false;
      for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > o.position[2]) !== (p[j][1] > o.position[2]) && o.position[0] < ((p[j][0] - p[i][0]) * (o.position[2] - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) r = !r;
      return r;
    });
    const kw = objs.reduce((a, o) => a + (heatFor(o).convW + heatFor(o).radW) / 1000, 0);
    return { id: z.id, name: z.name, area: zoneArea(z), cells: zoneCells(z), kw, n: objs.length };
  }).filter((r) => r.kw > 0).sort((a, b) => b.kw - a.kw);
  for (const r of rows.slice(0, 15)) console.log(`${r.id.padEnd(9)} ${r.name.slice(0, 28).padEnd(28)} ${r.area.toFixed(0).padStart(6)} m² ${String(r.cells).padStart(7)} cells ${r.kw.toFixed(1).padStart(6)} kW  ${r.n} objs`);
  process.exit(0);
}
const t0 = Date.now();
const spec = buildZoneSpec(scene, zoneId);
console.log(`${spec.name}: grid ${spec.L}×${spec.W}×${spec.H}, ${spec.sources.length} sources (${spec.sources.reduce((a, s) => a + s.convW + s.radW, 0) / 1000} kW), ${spec.obstacles.length} bodies, ${spec.openings.length} openings [${spec.openings.map((o) => `${o.label}:${o.cells?.length}`).join(", ")}], fans ${spec.fans.map((f) => `${f.id}${f.retrofit ? "*" : ""} ${f.flow}m³/s×${f.wallFaces?.length}`).join(", ")}, ${spec.stations.length} stations, ${spec.sensors.length} nodes  (${Date.now() - t0} ms)`);
spec.plan!.notes.forEach((n) => console.log("  note:", n));
for (const cfg of defaultScenarios(10, 37)) {
  cfg.hours = hours;
  const r = runScenario(spec, cfg, { dt: 20 });
  const s = r.summary;
  console.log(`  ${cfg.id.padEnd(9)} ${(r.computeMs / 1000).toFixed(1)}s | worker ${s.workerMeanT.toFixed(1)}°C excess ${s.workerExcess.toFixed(2)} K | WBGT max ${s.workerMaxWBGT.toFixed(1)} | hot area ${s.hotspotAreaPct.toFixed(0)}% [${s.hotspotNodes}] | ACH ${s.meanACH.toFixed(1)} | kWh ${s.fanKWh.toFixed(2)} | corr ${(r.meanCorrection * 100).toFixed(1)}%`);
}
