import type { NextConfig } from "next";

// The separate engineer pages were folded into the one plant-twin flow at /app (2026-11-28).
// Old links keep working.
const OLD = ["/thermal", "/simulate", "/landing", "/projects", "/projects/new", "/projects/:id"];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  devIndicators: false,
  async redirects() {
    return OLD.map((source) => ({ source, destination: "/app", permanent: false }));
  },
};

export default nextConfig;
