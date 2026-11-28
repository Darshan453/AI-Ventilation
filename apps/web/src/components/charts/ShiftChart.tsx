"use client";

// Per-shift "minutes above the limit" (bars) and fan kWh (line) for the sensing
// testbed: baseline shifts in amber, controlled shifts in cyan. Simulated data.
import { useMemo } from "react";
import type { ShiftSlice } from "@/lib/sensing";
import { EChart, CHART_THEME as T, type EChartOption } from "./EChart";

export function ShiftChart({ slices, controlFrom = 0, limit }: { slices: ShiftSlice[]; controlFrom?: number; limit: number }) {
  const option = useMemo<EChartOption>(() => {
    const cats = slices.map((s) => `D${s.day} ${s.shift}`);
    const firstCtrl = slices.findIndex((s) => s.day >= controlFrom);
    return {
      animationDuration: 500,
      textStyle: { fontFamily: "ui-monospace, Consolas, monospace", color: T.text, fontSize: 10 },
      grid: { left: 6, right: 6, top: 30, bottom: 4, containLabel: true },
      legend: { top: 0, left: 0, itemWidth: 10, itemHeight: 8, textStyle: { color: T.faint, fontSize: 9 },
        data: ["% of shift above limit", "fan kWh"] },
      // bars: amber = baseline (fan off), cyan = controlled
      tooltip: { trigger: "axis", backgroundColor: "rgba(12,14,18,.95)", borderColor: "rgba(255,255,255,.1)", textStyle: { color: "#e5e8ec", fontSize: 11 },
        formatter: (ps: { dataIndex: number }[]) => {
          const s = slices[ps[0].dataIndex];
          return `<b>D${s.day} · shift ${s.shift}</b> ${s.day < controlFrom ? "(baseline)" : "(controlled)"}<br/>above ${limit} °C: ${s.hot_share_pct.toFixed(1)}% of shift<br/>mean ${s.mean_c?.toFixed(1) ?? "—"} °C · peak ${s.peak_c?.toFixed(1) ?? "—"} °C<br/>fan ${s.kwh.toFixed(2)} kWh<br/><span style="color:${T.faint}">simulated readings</span>`;
        } },
      xAxis: { type: "category", data: cats, axisLabel: { color: T.faint, fontSize: 9, interval: 0, rotate: cats.length > 10 ? 45 : 0 }, axisTick: { show: false }, axisLine: { lineStyle: { color: T.grid } } },
      yAxis: [
        { type: "value", max: 100, axisLabel: { color: T.faint, fontSize: 9, formatter: "{value}%" }, splitLine: { lineStyle: { color: T.grid } } },
        { type: "value", axisLabel: { color: T.faint, fontSize: 9, formatter: "{value}" }, splitLine: { show: false } },
      ],
      series: [
        {
          name: "% of shift above limit", type: "bar", barMaxWidth: 16, itemStyle: { color: T.amber },
          data: slices.map((s) => ({ value: s.hot_share_pct, itemStyle: { color: s.day < controlFrom ? T.amber : T.cool, borderRadius: [3, 3, 0, 0] } })),
          markLine: firstCtrl > 0 ? { symbol: "none", silent: true, label: { color: T.faint, fontSize: 9, formatter: "control on" },
            lineStyle: { color: "rgba(255,255,255,.35)", type: "dashed" }, data: [{ xAxis: firstCtrl - 0.5 }] } : undefined,
        },
        { name: "fan kWh", type: "line", yAxisIndex: 1, smooth: false, symbolSize: 4, lineStyle: { color: T.ok, width: 1.5 }, itemStyle: { color: T.ok }, data: slices.map((s) => s.kwh) },
      ],
    };
  }, [slices, controlFrom, limit]);
  if (!slices.length) return null;
  return <EChart option={option} height={190} ariaLabel="Chart: share of each shift above the temperature limit, baseline versus controlled, with fan energy per shift. Simulated readings." />;
}
