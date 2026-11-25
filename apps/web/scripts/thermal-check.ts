// Headless check of the pilot-zone thermal simulation: npx tsx scripts/thermal-check.ts [startHour] [hours]
import { PILOT_ZONE, defaultScenarios } from "../src/lib/thermal/pilot";
import { runScenario } from "../src/lib/thermal/run";

const start = Number(process.argv[2] ?? 6);
const hours = Number(process.argv[3] ?? 8);
const dt = Number(process.argv[4] ?? 20);
const only = process.argv[5];
for (const cfg of defaultScenarios(start)) {
  if (only && cfg.id !== only) continue;
  cfg.hours = hours;
  if (process.env.SP) cfg.setpoint = Number(process.env.SP);
  const r = runScenario(PILOT_ZONE, cfg, { dt });
  const s = r.summary;
  console.log(`\n== ${cfg.name}  dt ${r.dt}s (${(r.computeMs / 1000).toFixed(1)} s compute, mean |corr-1| ${(r.meanCorrection * 100).toFixed(2)}%)`);
  const f = (x: number, d = 1) => (Number.isFinite(x) ? x.toFixed(d) : "—");
  console.log(`worker T mean ${f(s.workerMeanT)} max ${f(s.workerMaxT)} | WBGT mean ${f(s.workerMeanWBGT)} max ${f(s.workerMaxWBGT)} | min>WBGT ${f(s.minutesOverWBGT, 0)}`);
  console.log(`hotspot area ${f(s.hotspotAreaPct)}% nodes [${s.hotspotNodes.join(",")}] | ACH ${f(s.meanACH)} | kWh ${f(s.fanKWh, 2)} | CO2 ${f(s.meanCO2, 0)} | dT in-out ${f(s.meanIndoorOutdoorDelta)} | v ${f(s.workerMeanSpeed, 2)}`);
  for (const m of [0, 60, 120, 240, 360, r.rows.length - 1]) {
    const row = r.rows[Math.min(m, r.rows.length - 1)];
    if (!row) continue;
    const t = PILOT_ZONE.sensors.map((n, i) => `${n.id}:${row.T[i].toFixed(1)}`).join(" ");
    console.log(`  t+${String(row.minute).padStart(3)} out ${row.tOut.toFixed(1)} ctrl ${row.ctrlT.toFixed(1)} ach ${row.ach.toFixed(1)} fans ${row.fans.map((x) => x.speed.toFixed(2)).join("/")}  ${t}`);
  }
  const vmax = r.snapshots.at(-1)!;
  let mx = 0; for (let q = 0; q < vmax.U.length; q++) mx = Math.max(mx, Math.hypot(vmax.U[q], vmax.V[q], vmax.W[q]));
  let tmx = -1e9, tmn = 1e9; for (const t of vmax.T) { tmx = Math.max(tmx, t); tmn = Math.min(tmn, t); }
  console.log(`  final field: |v|max ${mx.toFixed(2)} m/s, T range ${tmn.toFixed(1)}..${tmx.toFixed(1)}`);
}
