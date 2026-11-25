"use client";

import "@/app/thermal/thermal.css";
import { outdoorTemp } from "@/lib/thermal/physics";
import { WEATHER_DAYS } from "@/lib/thermal/weather";
import { ShiftChart, type Series } from "./ShiftChart";

const C_A = "#c97a12", C_B = "#1f9fae", C_OUT = "#6b7c8c", C_INK = "#d9e2ea";

/** Linear interpolation of samples every `step` minutes onto a per-minute array. */
function perMinute(vals: (number | null)[], step: number): number[] {
  const n = (vals.length - 1) * step + 1, out = new Array<number>(n).fill(NaN);
  for (let m = 0; m < n; m++) {
    const i = Math.floor(m / step), f = (m % step) / step;
    const a = vals[i], b = vals[Math.min(vals.length - 1, i + 1)];
    if (a == null || b == null) continue;
    out[m] = a * (1 - f) + b * f;
  }
  return out;
}

export function WeatherChart() {
  const [a, b] = WEATHER_DAYS;
  const design = Array.from({ length: 25 }, (_, h) => outdoorTemp(h, 26, 37));
  const series: Series[] = [
    { id: "a", label: a.label.replace("Coimbatore · ", ""), color: C_A, values: perMinute([...a.T, a.T[0]], 60) },
    { id: "b", label: b.label.replace("Coimbatore · ", "").replace(" of 2024 season", ""), color: C_B, values: perMinute([...b.T, b.T[0]], 60) },
    { id: "d", label: "Idealised design day", color: C_OUT, values: perMinute(design, 60), dashed: true },
  ];
  return <ShiftChart title="Outdoor air temperature, hourly" unit="°C" series={series} minutes={24 * 60 + 1} cursor={-1} startHour={0} height={170} />;
}

export interface CalibrationData {
  startHour: number; stepMin: number;
  heldSeries: { node: string; logger: (number | null)[]; defaultModel: number[]; calibrated: number[]; outdoor: number[] };
  best: number;
}

export function CalibrationChart({ data }: { data: CalibrationData }) {
  const s = data.heldSeries;
  const series: Series[] = [
    { id: "log", label: "Logger (synthetic)", color: C_INK, values: perMinute(s.logger, data.stepMin) },
    { id: "def", label: "Model, default loads", color: C_A, values: perMinute(s.defaultModel, data.stepMin) },
    { id: "cal", label: `Model, calibrated ×${data.best}`, color: C_B, values: perMinute(s.calibrated, data.stepMin) },
    { id: "out", label: "Outdoor (ERA5)", color: C_OUT, values: perMinute(s.outdoor, data.stepMin), dashed: true },
  ];
  return (
    <ShiftChart title={`Held-out node ${s.node} — air temperature at 1.5 m`} unit="°C" series={series}
      minutes={(s.logger.length - 1) * data.stepMin + 1} cursor={-1} startHour={data.startHour} height={190} />
  );
}
