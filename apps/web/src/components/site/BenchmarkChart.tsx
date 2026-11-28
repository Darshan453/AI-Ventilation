"use client";

// Measured foundry WBGT (published studies, bands as judged on /evidence) against VentTwin's
// model on the 2 May 2024 ERA5 day. Bands = measured range, dot = model.
import { useMemo } from "react";
import benchmark from "@/lib/thermal/reference/benchmark.json";
import { EChart, CHART_THEME as T, type EChartOption } from "@/components/charts/EChart";

// `half` = half-width of the band, exactly as the /evidence table judges it:
// ±2 SD for the Sharma sections, ±1 SD for the (already wide) Jafari whole-bay value.
const MEASURED: { label: string; mean: number; sd: number; half: number; rule: string; source: string }[] = [
  { label: "Furnace operator", mean: 33.54, sd: 0.784, half: 2 * 0.784, rule: "±2 SD", source: "Sharma et al., Work 2025" },
  { label: "Pouring", mean: 32.93, sd: 0.663, half: 2 * 0.663, rule: "±2 SD", source: "Sharma et al., Work 2025" },
  { label: "Whole foundry bay", mean: 32.97, sd: 3.22, half: 3.22, rule: "±1 SD", source: "Jafari et al., Int J Biometeorol 2020" },
];

export function BenchmarkChart({ height = 300 }: { height?: number }) {
  const option = useMemo<EChartOption>(() => {
    const day = benchmark.days[0];
    const byLabel = (l: string) => day.nodes.find((n) => n.label === l)?.wbgtMean;
    const bay = day.nodes.reduce((a, n) => a + n.wbgtMean, 0) / day.nodes.length;
    const model = MEASURED.map((m) => (m.label === "Whole foundry bay" ? bay : byLabel(m.label) ?? null));
    const cats = MEASURED.map((m) => m.label);
    return {
      animationDuration: 900,
      textStyle: { fontFamily: T.font, color: T.text },
      grid: { left: 8, right: 24, top: 36, bottom: 28, containLabel: true },
      legend: {
        top: 0, left: 0, itemGap: 18, textStyle: { color: T.text, fontSize: 12 },
        data: [{ name: "Published measured range", icon: "roundRect" }, { name: "VentTwin model", icon: "circle" }],
      },
      tooltip: {
        trigger: "axis", axisPointer: { type: "shadow" },
        backgroundColor: "rgba(12,14,18,.95)", borderColor: "rgba(255,255,255,.1)", textStyle: { color: "#e5e8ec" },
        formatter: (ps: { dataIndex: number }[]) => {
          const i = ps[0].dataIndex;
          const m = MEASURED[i];
          const v = model[i];
          return `<b>${m.label}</b><br/>Measured ${m.mean.toFixed(1)} ± ${m.sd.toFixed(1)} °C (band ${m.rule})<br/><span style="color:${T.faint}">${m.source}</span><br/>Model ${v?.toFixed(1)} °C WBGT`;
        },
      },
      xAxis: {
        type: "value", min: 26, max: 40, interval: 2,
        axisLabel: { color: T.faint, formatter: "{value}°" }, splitLine: { lineStyle: { color: T.grid } },
      },
      yAxis: { type: "category", data: cats, inverse: true, axisTick: { show: false }, axisLine: { show: false }, axisLabel: { color: "#e5e8ec", fontSize: 13 } },
      series: [
        { type: "bar", stack: "band", silent: true, itemStyle: { color: "transparent" }, barWidth: 18, data: MEASURED.map((m) => m.mean - m.half) },
        {
          name: "Published measured range", type: "bar", stack: "band", barWidth: 18,
          itemStyle: { color: "rgba(61,220,151,.28)", borderColor: "rgba(61,220,151,.7)", borderWidth: 1, borderRadius: 6 },
          data: MEASURED.map((m) => 2 * m.half),
        },
        {
          name: "VentTwin model", type: "scatter", symbolSize: 16, z: 5,
          itemStyle: { color: T.heat, borderColor: "#160a02", borderWidth: 2, shadowBlur: 12, shadowColor: "rgba(255,106,43,.6)" },
          label: { show: true, position: "right", color: "#f4f6f8", fontWeight: 600, formatter: (p: { value: number }) => `${p.value.toFixed(1)}°` },
          data: model.map((v) => (v == null ? null : Number(v.toFixed(2)))),
        },
      ],
    };
  }, []);

  return (
    <EChart
      option={option}
      height={height}
      ariaLabel="Chart: VentTwin model WBGT compared with measured ranges at Indian foundries. Pouring and whole bay fall inside the measured range; the furnace operator runs about 2 °C hot."
    />
  );
}
