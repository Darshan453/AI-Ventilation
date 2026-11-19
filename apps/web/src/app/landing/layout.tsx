import type { Metadata } from "next";
import "./landing.css";
import "./sections.css";

export const metadata: Metadata = {
  title: "See the air move before you move a machine",
  description:
    "VentTwin rebuilds an industrial plant into a walkable twin, then solves the airflow inside it: wakes, still-air corners, doorways and equipment placement.",
};

export default function LandingLayout({ children }: { children: React.ReactNode }) {
  return <div className="l">{children}</div>;
}
