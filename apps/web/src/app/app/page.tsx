"use client";

import dynamic from "next/dynamic";
import "./studio.css";
import "./plant.css";

const PlantTwin = dynamic(() => import("@/components/plant/PlantTwin"), {
  ssr: false,
  loading: () => <div className="st-loading"><i />Loading VentTwin…</div>,
});

export default function AppPage() {
  return <PlantTwin />;
}
