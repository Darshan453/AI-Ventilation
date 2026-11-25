"use client";

import dynamic from "next/dynamic";
import "./thermal.css";

const ThermalApp = dynamic(() => import("@/components/thermal/ThermalApp"), {
  ssr: false,
  loading: () => <div className="tt-loading">Loading thermal twin…</div>,
});

export default function ThermalPage() {
  return <ThermalApp />;
}
