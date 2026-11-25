"use client";

import dynamic from "next/dynamic";
import "./studio.css";

const Studio = dynamic(() => import("@/components/studio/Studio"), {
  ssr: false,
  loading: () => <div className="st-loading"><i />Loading VentTwin…</div>,
});

export default function AppPage() {
  return <Studio />;
}
