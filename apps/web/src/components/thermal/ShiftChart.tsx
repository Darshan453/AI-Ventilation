"use client";

import { useMemo, useRef, useState } from "react";

export interface Series {
  id: string;
  label: string;
  color: string;
  values: number[]; // one per minute
  dashed?: boolean;
}

/**
 * Small single-axis line chart over the shift with a crosshair + tooltip.
 * Two series max are direct-labelled at their line ends; the legend is always shown.
 */
export function ShiftChart({ title, unit, series, minutes, cursor, startHour, height = 150, digits = 1, onSeek }: {
  title: string; unit: string; series: Series[]; minutes: number; cursor: number; startHour: number;
  height?: number; digits?: number; onSeek?: (minute: number) => void;
}) {
  const W = 360, H = height, padL = 34, padR = 58, padT = 10, padB = 20;
  const ref = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const { lo, hi } = useMemo(() => {
    let lo = Infinity, hi = -Infinity;
    for (const s of series) for (const v of s.values) if (Number.isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    if (!Number.isFinite(lo)) { lo = 0; hi = 1; }
    const pad = Math.max(0.2, (hi - lo) * 0.08);
    return { lo: lo - pad, hi: hi + pad };
  }, [series]);
  const x = (m: number) => padL + (m / Math.max(1, minutes - 1)) * (W - padL - padR);
  const y = (v: number) => padT + (1 - (v - lo) / (hi - lo)) * (H - padT - padB);
  const path = (vals: number[]) => {
    let d = "";
    vals.forEach((v, i) => { if (Number.isFinite(v)) d += `${d ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`; });
    return d;
  };
  const ticks = useMemo(() => {
    const n = 4, out: number[] = [];
    for (let i = 0; i <= n; i++) out.push(lo + ((hi - lo) * i) / n);
    return out;
  }, [lo, hi]);
  const clock = (m: number) => {
    const t = (startHour * 60 + m) % 1440;
    return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
  };
  const toMinute = (clientX: number) => {
    const r = ref.current!.getBoundingClientRect();
    const sx = ((clientX - r.left) / r.width) * W;
    return Math.round(Math.max(0, Math.min(minutes - 1, ((sx - padL) / (W - padL - padR)) * (minutes - 1))));
  };
  const hv = hover ?? null;
  return (
    <div className="tt-chart">
      <div className="tt-chart-head">
        <span>{title}</span>
        <span className="tt-legend">
          {series.map((s) => (
            <span key={s.id}><i style={{ background: s.dashed ? "transparent" : s.color, borderColor: s.color }} className={s.dashed ? "dash" : ""} />{s.label}</span>
          ))}
        </span>
      </div>
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="tt-svg"
        onPointerMove={(e) => setHover(toMinute(e.clientX))}
        onPointerLeave={() => setHover(null)}
        onClick={(e) => onSeek?.(toMinute(e.clientX))}
        role="img" aria-label={`${title} over the shift`}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} className="tt-grid" />
            <text x={padL - 5} y={y(t) + 3} className="tt-tick" textAnchor="end">{t.toFixed(digits === 0 ? 0 : 1)}</text>
          </g>
        ))}
        {[0, 0.25, 0.5, 0.75, 1].map((f) => (
          <text key={f} x={x(f * (minutes - 1))} y={H - 5} className="tt-tick" textAnchor="middle">{clock(f * (minutes - 1))}</text>
        ))}
        {series.map((s) => (
          <path key={s.id} d={path(s.values)} fill="none" stroke={s.color} strokeWidth={2}
            strokeDasharray={s.dashed ? "4 4" : undefined} strokeLinejoin="round" strokeLinecap="round" />
        ))}
        {/* direct labels at line ends */}
        {series.filter((s) => !s.dashed).length <= 2 && series.filter((s) => !s.dashed).map((s) => {
          const last = s.values.length - 1;
          if (last < 0 || !Number.isFinite(s.values[last])) return null;
          return (
            <g key={s.id}>
              <circle cx={x(last)} cy={y(s.values[last])} r={4} fill={s.color} stroke="#0b1219" strokeWidth={2} />
              <text x={x(last) + 8} y={y(s.values[last]) + 4} className="tt-direct">{s.values[last].toFixed(digits)}</text>
            </g>
          );
        })}
        {cursor >= 0 && <line x1={x(cursor)} x2={x(cursor)} y1={padT} y2={H - padB} className="tt-cursor" />}
        {hv !== null && (
          <g>
            <line x1={x(hv)} x2={x(hv)} y1={padT} y2={H - padB} className="tt-cross" />
            {series.map((s) => Number.isFinite(s.values[hv]) && (
              <circle key={s.id} cx={x(hv)} cy={y(s.values[hv])} r={4} fill={s.color} stroke="#0b1219" strokeWidth={2} />
            ))}
          </g>
        )}
      </svg>
      {hv !== null && (
        <div className="tt-tooltip" style={{ left: `${(x(hv) / W) * 100}%` }}>
          <b>{clock(hv)}</b>
          {series.map((s) => (
            <div key={s.id}><i style={{ background: s.color }} />{s.label} <span>{Number.isFinite(s.values[hv]) ? `${s.values[hv].toFixed(digits)} ${unit}` : "—"}</span></div>
          ))}
        </div>
      )}
    </div>
  );
}
