"use client";

// Thin Apache ECharts wrapper: tree-shaken core, canvas renderer, resizes with
// its box, disposes on unmount. Pass a plain ECharts option object.
import { useEffect, useRef } from "react";
import * as echarts from "echarts/core";
import { BarChart, LineChart, ScatterChart, CustomChart } from "echarts/charts";
import {
  GridComponent,
  TooltipComponent,
  LegendComponent,
  MarkAreaComponent,
  MarkLineComponent,
  DataZoomComponent,
} from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";

echarts.use([
  BarChart,
  LineChart,
  ScatterChart,
  CustomChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  MarkAreaComponent,
  MarkLineComponent,
  DataZoomComponent,
  CanvasRenderer,
]);

export type EChartOption = echarts.EChartsCoreOption;

/** Shared dark styling so every chart on the site reads as one system. */
export const CHART_THEME = {
  text: "#b3bcc6",
  faint: "#7d8794",
  grid: "rgba(255,255,255,0.07)",
  heat: "#ff6a2b",
  amber: "#f5a524",
  cool: "#3fd0e0",
  ok: "#3ddc97",
  font: "Inter, ui-sans-serif, system-ui, sans-serif",
};

export function EChart({
  option,
  height = 320,
  className,
  ariaLabel,
}: {
  option: EChartOption;
  height?: number | string;
  className?: string;
  ariaLabel: string;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const chart = echarts.init(box, undefined, { renderer: "canvas" });
    chartRef.current = chart;
    const ro = new ResizeObserver(() => chart.resize());
    ro.observe(box);
    return () => {
      ro.disconnect();
      chart.dispose();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    chartRef.current?.setOption(option, { notMerge: true });
  }, [option]);

  return (
    <div
      ref={boxRef}
      role="img"
      aria-label={ariaLabel}
      className={className}
      style={{ width: "100%", height }}
    />
  );
}
