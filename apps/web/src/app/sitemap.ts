import type { MetadataRoute } from "next";

const BASE = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

export default function sitemap(): MetadataRoute.Sitemap {
  const routes = [
    "",
    "/product",
    "/docs",
    "/notes",
    "/notes/what-ach-measures",
    "/notes/still-air-rack-halls",
    "/notes/doorway-exchange",
    "/pricing",
    "/faq",
    "/about",
    "/contact",
    "/privacy",
    "/terms",
    "/app",
    "/evidence",
    "/method",
  ];
  return routes.map((route) => ({
    url: `${BASE}${route}`,
    lastModified: new Date("2026-11-19"),
    changeFrequency: route === "" ? "weekly" : "monthly",
    priority: route === "" ? 1 : route === "/app" ? 0.9 : 0.8,
  }));
}
