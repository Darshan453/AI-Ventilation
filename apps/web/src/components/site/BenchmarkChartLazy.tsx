"use client";

import dynamic from "next/dynamic";

/** Client-only, code-split BenchmarkChart (keeps ECharts out of the page's first load). */
export const BenchmarkChartLazy = dynamic(
  () => import("./BenchmarkChart").then((m) => m.BenchmarkChart),
  { ssr: false, loading: () => <div style={{ height: 240 }} /> },
);
