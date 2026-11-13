import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "VentTwin — Ventilation Intelligence",
  description:
    "Reconstruct industrial facilities from a floor plan and photos into an interactive 3D digital twin with a first-person walkthrough.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
