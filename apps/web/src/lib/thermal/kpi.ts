import { WBGT_LIMIT } from "./physics";
import type { MinuteRow, ShedSpec, Station } from "./types";

export interface Kpis {
  minutes: number;
  workerMeanT: number;
  workerExcess: number;
  workerMeanWBGT: number;
  workerMaxWBGT: number;
  minutesOverWBGT: number;
  hotspotNodes: string[];
  meanACH: number;
  fanKWh: number;
  /** Fan energy scaled to a full shift from the minutes so far. */
  fanKWhShift: number;
  meanCO2: number;
  workerSpeed: number;
}

function workClass(spec: ShedSpec, x: number, z: number): Station["work"] {
  let best = spec.stations[0], bd = Infinity;
  for (const st of spec.stations) {
    const d = (st.x - x) ** 2 + (st.z - z) ** 2;
    if (d < bd) { bd = d; best = st; }
  }
  return best.work;
}

/** KPIs over the first `n` minutes (so two scenarios still streaming compare like-for-like). */
export function computeKpis(spec: ShedSpec, rows: MinuteRow[], n: number, hotspotExcess: number, shiftMinutes: number): Kpis | null {
  const use = rows.slice(0, n);
  if (!use.length) return null;
  const workers = spec.sensors.map((s, i) => (s.role === "worker" ? i : -1)).filter((i) => i >= 0);
  const work = workers.map((i) => workClass(spec, spec.sensors[i].x, spec.sensors[i].z));
  let sT = 0, sEx = 0, sWB = 0, mWB = -Infinity, over = 0, sV = 0, sC = 0, nC = 0, ach = 0, kwh = 0;
  for (const r of use) {
    workers.forEach((i, w) => {
      sT += r.T[i]; sEx += r.T[i] - r.tOut; sWB += r.WBGT[i]; sV += r.V[i];
      if (r.WBGT[i] > mWB) mWB = r.WBGT[i];
      if (r.WBGT[i] > WBGT_LIMIT[work[w]]) over++;
    });
    spec.sensors.forEach((s, i) => { if (s.co2) { sC += r.CO2[i]; nC++; } });
    ach += r.ach;
    kwh += r.fans.reduce((a, f) => a + f.kw, 0) / 60;
  }
  const nw = use.length * workers.length;
  const hotspotNodes = spec.sensors
    .filter((s, i) => (s.role === "worker" || s.role === "heat") &&
      use.filter((r) => r.T[i] - r.tOut >= hotspotExcess).length / use.length >= 0.1)
    .map((s) => s.id);
  return {
    minutes: use.length,
    workerMeanT: sT / nw,
    workerExcess: sEx / nw,
    workerMeanWBGT: sWB / nw,
    workerMaxWBGT: mWB,
    minutesOverWBGT: over / workers.length,
    hotspotNodes,
    meanACH: ach / use.length,
    fanKWh: kwh,
    fanKWhShift: (kwh * shiftMinutes) / use.length,
    meanCO2: nC ? sC / nC : NaN,
    workerSpeed: sV / nw,
  };
}

export function workerMeanSeries(spec: ShedSpec, rows: MinuteRow[]): number[] {
  const workers = spec.sensors.map((s, i) => (s.role === "worker" ? i : -1)).filter((i) => i >= 0);
  return rows.map((r) => workers.reduce((a, i) => a + r.T[i], 0) / workers.length);
}

export function workerMaxWbgtSeries(spec: ShedSpec, rows: MinuteRow[]): number[] {
  const workers = spec.sensors.map((s, i) => (s.role === "worker" ? i : -1)).filter((i) => i >= 0);
  return rows.map((r) => Math.max(...workers.map((i) => r.WBGT[i])));
}

export function fanKwSeries(rows: MinuteRow[]): number[] {
  return rows.map((r) => r.fans.reduce((a, f) => a + f.kw, 0));
}
