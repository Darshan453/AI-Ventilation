// Compact (de)serialisation of scenario results for the precomputed default run.
import type { MinuteRow, ScenarioConfig, Snapshot } from "./types";

/** Stable key for a scenario config + timestep (decides whether a precomputed run can be reused). */
export function configKey(cfg: ScenarioConfig, dt: number): string {
  const { id, existingMode, retrofitMode, shields, setpoint, band, minSpeed, startHour, hours, hotspotC, hotspotExcess, tMax } = cfg;
  return JSON.stringify({ id, existingMode, retrofitMode, shields, setpoint, band, minSpeed, startHour, hours, hotspotC, hotspotExcess, tMax, dt });
}

type PackedRow = [number, number, number[], number[], number[], number[], (number | null)[], [number, number][], number, number];

const r2 = (v: number) => Math.round(v * 100) / 100;

export function packRows(rows: MinuteRow[]): PackedRow[] {
  return rows.map((r) => [
    r.minute, r2(r.tOut),
    Array.from(r.T, r2), Array.from(r.RH, (v) => Math.round(v * 10) / 10), Array.from(r.CO2, Math.round), Array.from(r.V, (v) => Math.round(v * 1000) / 1000),
    Array.from(r.WBGT, (v) => (Number.isFinite(v) ? r2(v) : null)),
    r.fans.map((f) => [Math.round(f.speed * 1000) / 1000, Math.round(f.kw * 1000) / 1000] as [number, number]),
    r2(r.ach), r2(r.ctrlT),
  ]);
}

export function unpackRows(rows: PackedRow[]): MinuteRow[] {
  return rows.map(([minute, tOut, T, RH, CO2, V, WB, fans, ach, ctrlT]) => ({
    minute, tOut,
    T: Float32Array.from(T), RH: Float32Array.from(RH), CO2: Float32Array.from(CO2), V: Float32Array.from(V),
    WBGT: Float32Array.from(WB, (v) => (v === null ? NaN : v)),
    fans: fans.map(([speed, kw]) => ({ speed, kw })),
    ach, ctrlT,
  }));
}

const T_OFFSET = 20, T_SCALE = 100, V_SCALE = 1000;

/** Int16 quantisation: T in 0.01 K steps from 20 °C, velocities in mm/s. */
export function encodeSnapshots(snaps: Snapshot[]): Int16Array {
  const n = snaps[0]?.T.length ?? 0;
  const out = new Int16Array(snaps.length * 4 * n);
  let o = 0;
  const clamp = (v: number) => Math.max(-32768, Math.min(32767, Math.round(v)));
  for (const s of snaps) {
    for (let q = 0; q < n; q++) out[o++] = clamp((s.T[q] - T_OFFSET) * T_SCALE);
    for (const f of [s.U, s.V, s.W]) for (let q = 0; q < n; q++) out[o++] = clamp(f[q] * V_SCALE);
  }
  return out;
}

export function decodeSnapshots(buf: ArrayBuffer, minutes: number[], cells: number, offsetSnaps: number): Snapshot[] {
  const all = new Int16Array(buf);
  return minutes.map((minute, n) => {
    const base = (offsetSnaps + n) * 4 * cells;
    const T = new Float32Array(cells), U = new Float32Array(cells), V = new Float32Array(cells), W = new Float32Array(cells);
    for (let q = 0; q < cells; q++) {
      T[q] = all[base + q] / T_SCALE + T_OFFSET;
      U[q] = all[base + cells + q] / V_SCALE;
      V[q] = all[base + 2 * cells + q] / V_SCALE;
      W[q] = all[base + 3 * cells + q] / V_SCALE;
    }
    return { minute, T, U, V, W };
  });
}
