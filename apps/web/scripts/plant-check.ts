// Headless check: sample plan → whole-plant spec → run the live solver for N simulated minutes,
// baseline vs all recommendations applied. Usage: npx tsx scripts/plant-check.ts [minutes]
import { readFileSync } from "node:fs";
import { buildPlantSpec, roomHeat } from "../src/lib/thermal/fromPlant";
import { toPlantInput, type Extraction } from "../src/lib/thermal/fromExtraction";
import { buildDomain, irradianceAt, sampleSensors } from "../src/lib/thermal/run";
import { outdoorAt, roofAt } from "../src/lib/thermal/physics";
import { ThermalSolver, AIR, SPACE } from "../src/lib/thermal/solver";
import { WEATHER_DAYS } from "../src/lib/thermal/weather";

const minutes = Number(process.argv[2] ?? 30);
const DTS = Number(process.argv[3] ?? 10);
const ex = JSON.parse(readFileSync("public/samples/ground-floor.json", "utf8")) as Extraction;
const DAY = WEATHER_DAYS[0];
const t0 = Date.now();
const spec = buildPlantSpec(toPlantInput(ex, {
  widthM: ex.scale!.building_width_m!, ceiling: 8, name: "Team ground floor",
  roomName: (id) => ex.labels.rooms[id]?.name ?? id, roomKind: (id) => ex.labels.rooms[id]?.kind ?? "production",
  eq: (id) => ex.labels.equipment[id] ?? { label: id, category: "machine", heat: "low", real: true }, excluded: [],
  weather: { label: DAY.label, T: DAY.T, SW: DAY.SW, wGkg: DAY.wGkg },
}));
const ct = spec.grid!.cellType;
let air = 0, space = 0;
for (const v of ct) { if (v === AIR) air++; else if (v === SPACE) space++; }
console.log(`grid ${spec.L}×${spec.W}×${spec.H} = ${ct.length} cells · air ${air} · space ${space} · build ${Date.now() - t0} ms`);
console.log(`sources ${spec.sources.length} (${(spec.sources.reduce((a, s) => a + s.convW, 0) / 1000).toFixed(0)} kW conv) · obstacles ${spec.obstacles.length} · openings ${spec.openings.length} · fans ${spec.fans.length} · stations ${spec.stations.length}`);
for (const r of spec.plant.rooms) console.log(`  room ${r.id.padEnd(4)} ${r.name.padEnd(40)} ${r.area.toFixed(0).padStart(5)} m²  airCols ${r.airCols}`);
for (const r of spec.plant.recs) console.log(`  REC ${r.kind.padEnd(8)} ${r.title} — ${r.cost}`);
spec.plant.notes.forEach((n) => console.log("  note:", n));

function run(applied: boolean) {
  const closed = new Set(applied ? [] : spec.plant.proposedOpenings);
  const { domain, fanIds } = buildDomain(spec, true, applied, closed);
  const s = new ThermalSolver(domain);
  const hour = 13;
  const tOut = outdoorAt(spec.climate, hour, DAY.tMax);
  s.init(tOut + 2, tOut);
  s.tOut = tOut; s.roofWm2 = roofAt(spec.climate, hour);
  fanIds.forEach((id, i) => { const f = spec.fans.find((x) => x.id === id)!; s.fanSpeed[i] = f.proposed ? (applied ? 1 : 0) : 1; });
  const irr = spec.sensors.map((x) => (x.role === "outdoor" ? 0 : irradianceAt(spec, x.x, x.y, x.z, applied)));
  const ts = Date.now();
  const steps = (minutes * 60) / DTS;
  for (let n = 0; n < steps; n++) s.step(DTS);
  const ms = Date.now() - ts;
  const snap = s.snapshot();
  const { WB } = sampleSensors(spec, s, irr, spec.climate.wGkg);
  const rh = roomHeat(spec, snap.T, tOut);
  console.log(`\n${applied ? "WITH RECOMMENDATIONS" : "BASELINE"} · ${minutes} sim-min in ${(ms / 1000).toFixed(1)} s (${(minutes / (ms / 1000)).toFixed(1)} sim-min/s) · tOut ${tOut.toFixed(1)}`);
  for (const r of rh.filter((r) => r.cells > 0).sort((a, b) => b.excess - a.excess)) console.log(`  ${r.name.padEnd(40)} +${r.excess.toFixed(2)} K  peak +${r.peak.toFixed(1)}  hot ${r.hotPct.toFixed(0)}%`);
  const wb = spec.sensors.map((x, i) => (x.role === "worker" ? `${x.label}: ${WB[i].toFixed(1)}` : null)).filter(Boolean);
  console.log("  WBGT", wb.join(" · "));
  let nan = 0; for (const v of snap.T) if (!Number.isFinite(v)) nan++;
  console.log("  non-finite T cells:", nan);
}
run(false);
run(true);
