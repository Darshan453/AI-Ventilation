import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Plant twin",
  description: "Upload a 2D floor plan: OpenCV and AI rebuild it as a 3D twin, a live heat-and-airflow simulation runs inside it, and fixes are tested in place.",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
