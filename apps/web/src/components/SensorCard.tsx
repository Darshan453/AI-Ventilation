"use client";

import { useProjectStore } from "@/lib/store";
import type { VentReading } from "@/lib/types";

function pct(base: number, post: number) {
  if (!base) return "—";
  const change = ((post - base) / base) * 100;
  return `${change >= 0 ? "+" : ""}${change.toFixed(0)}%`;
}

function Row({
  label,
  unit,
  base,
  post,
  better,
}: {
  label: string;
  unit: string;
  base: number;
  post: number;
  better: "lower" | "higher";
}) {
  const improved = better === "lower" ? post < base : post > base;
  return (
    <div className="flex items-baseline justify-between gap-3 border-t border-[var(--line-soft)] py-1.5">
      <span className="text-[11px] text-[var(--muted)]">{label}</span>
      <span className="mono text-[12px]">
        <span className="text-[var(--faint)]">{base.toFixed(base < 10 ? 2 : 0)}</span>
        <span className="mx-1 text-[var(--faint)]">→</span>
        <span className={improved ? "text-[var(--ok)]" : "text-[var(--amber)]"}>
          {post.toFixed(post < 10 ? 2 : 0)} {unit}
        </span>
        <span className="ml-2 text-[9px] text-[var(--faint)]">{pct(base, post)}</span>
      </span>
    </div>
  );
}

export default function SensorCard() {
  const vent = useProjectStore((s) => s.vent);
  const nearSensor = useProjectStore((s) => s.nearSensor);
  const setNearSensor = useProjectStore((s) => s.setNearSensor);
  const openPanel = useProjectStore((s) => s.setVentPanel);
  const locked = useProjectStore((s) => s.locked);
  const sensor = vent?.sensors.find((s) => s.id === nearSensor) ?? null;
  // In the walkthrough the card at the walker's feet matters more than the
  // sensor it happens to pass.
  if (!sensor || !vent || locked) return null;

  const b: VentReading = sensor.baseline;
  const p: VentReading = sensor.post;

  return (
    <div className="pointer-events-auto absolute bottom-32 left-4 z-20 w-72">
      <div className="panel border-[rgba(53,201,216,0.35)] p-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-[13px] font-semibold leading-tight">{sensor.name}</div>
            <div className="mono mt-0.5 text-[9px] uppercase tracking-[0.14em] text-[var(--faint)]">
              {sensor.zone} · sensor {sensor.id.replace("sen-", "#")}
            </div>
          </div>
          <button
            className="mono text-[10px] text-[var(--faint)] hover:text-[var(--muted)]"
            onClick={() => setNearSensor(null)}
            aria-label="close readings"
          >
            ✕
          </button>
        </div>

        <div className="mono mt-2 flex items-center justify-between text-[8px] uppercase tracking-[0.14em] text-[var(--faint)]">
          <span>baseline</span>
          <span>with extraction</span>
        </div>
        <div className="mt-1">
          <Row label="Air temp" unit="°C" base={b.temp_c} post={p.temp_c} better="lower" />
          <Row label="Air speed" unit="m/s" base={b.airspeed_ms} post={p.airspeed_ms} better="higher" />
          <Row label="PM2.5" unit="µg/m³" base={b.pm25} post={p.pm25} better="lower" />
          <Row label="CO₂" unit="ppm" base={b.co2} post={p.co2} better="lower" />
        </div>

        <div className="mt-2 flex items-center justify-between rounded-md bg-[var(--amber-soft)] px-2 py-1.5">
          <span className="mono text-[9px] uppercase tracking-[0.12em] text-[var(--amber)]">
            work-zone exposure
          </span>
          <span className="mono text-[11px] text-[var(--amber)]">
            {b.exposure.toFixed(2)} → {p.exposure.toFixed(2)} · −{sensor.reduction.toFixed(0)}%
          </span>
        </div>

        <div className="mt-2 flex items-center justify-between">
          <span className="mono text-[8px] uppercase tracking-[0.14em] text-[var(--faint)]">
            modelled estimate
          </span>
          <button
            className="mono text-[10px] text-[var(--amber)] underline"
            onClick={() => openPanel(true)}
          >
            full report →
          </button>
        </div>
      </div>
    </div>
  );
}
