import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "VentTwin — Ventilation Intelligence",
    template: "%s · VentTwin",
  },
  description:
    "Rebuild an industrial plant from a floor plan and photos into a walkable 3D twin, then plan ventilation, airflow and equipment placement inside it.",
  applicationName: "VentTwin",
  openGraph: {
    title: "VentTwin — Ventilation Intelligence",
    description:
      "A walkable digital twin for industrial ventilation planning. Prototype build with its limits stated plainly.",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: "#05080d",
  colorScheme: "dark",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
