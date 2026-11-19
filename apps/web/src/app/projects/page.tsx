"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api, errorMessage } from "@/lib/api";
import type { Health, Project } from "@/lib/types";

function statusChip(status: string) {
  if (status === "ready") return <span className="chip chip-ok">twin ready</span>;
  if (status === "running") return <span className="chip chip-amber">running</span>;
  if (status === "error") return <span className="chip chip-bad">error</span>;
  return <span className="chip">{status}</span>;
}

export default function ProjectsPage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [health, setHealth] = useState<Health | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [list, status] = await Promise.all([
        api<Project[]>("/api/projects"),
        api<Health>("/api/health"),
      ]);
      setProjects(list);
      setHealth(status);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <main className="min-h-screen">
      <header className="site-head sticky top-0 z-30">
        <div className="topline" />
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <Link href="/" className="flex items-center gap-3">
            <span className="brand-mark" aria-hidden />
            <span>
              <span className="block text-[15px] font-semibold leading-tight">VentTwin</span>
              <span className="mono block text-[8.5px] uppercase tracking-[0.18em] text-[var(--faint)]">
                facility projects
              </span>
            </span>
          </Link>
          <div className="flex items-center gap-2">
            {health && (
              <span className={`chip hidden sm:inline-flex ${health.gemini ? "chip-ok" : ""}`} title={health.gemini_model}>
                gemini {health.gemini ? "online" : "demo"}
              </span>
            )}
            {health && (
              <span className={`chip hidden sm:inline-flex ${health.openai ? "chip-ok" : ""}`} title={health.openai_model}>
                cse {health.openai ? "online" : "fusion"}
              </span>
            )}
            <Link href="/" className="btn btn-ghost h-8 px-3 text-[10.5px] mono uppercase tracking-[0.1em]">
              Site
            </Link>
            <Link href="/projects/new" className="btn btn-amber h-8 px-3.5 text-[10.5px] uppercase tracking-[0.08em]">
              New project
            </Link>
          </div>
        </div>
      </header>

      <section className="mx-auto w-full max-w-6xl px-4 pb-14 pt-6">
        <div className="panel flex flex-wrap items-end justify-between gap-4 px-6 py-5">
          <div>
            <div className="eyebrow">workspace</div>
            <h1 className="mt-2 text-[24px] font-semibold tracking-tight">Facility projects</h1>
            <p className="mt-1.5 max-w-xl text-[12.5px] leading-5 text-[var(--muted)]">
              Each project is one plant, built from its own drawing and photos. Projects run on your machine;
              the reconstruction is stored in the local backend.
            </p>
          </div>
          <button className="btn btn-ghost h-8 px-2 text-[11px] mono" onClick={load} disabled={loading}>
            {loading ? "LOADING…" : "REFRESH"}
          </button>
        </div>

        {error && (
          <div className="panel mt-3 p-4" style={{ borderColor: "rgba(240,113,103,0.4)" }}>
            <div className="mono text-[10px] uppercase tracking-wider text-[var(--bad)]">backend unreachable</div>
            <div className="mt-1 text-[12px] leading-5 text-[var(--muted)]">{error}</div>
            <button className="btn mt-3 h-8 px-3 text-[11px]" onClick={load}>
              Try again
            </button>
          </div>
        )}

        {loading && !projects.length && !error && (
          <div className="mt-3 grid gap-3 md:grid-cols-2" aria-busy="true">
            {[0, 1].map((i) => (
              <div key={i} className="panel p-5">
                <div className="h-4 w-48 animate-pulse rounded bg-white/[0.06]" />
                <div className="mt-2 h-3 w-64 animate-pulse rounded bg-white/[0.04]" />
                <div className="mt-5 grid grid-cols-4 gap-2">
                  {[0, 1, 2, 3].map((j) => (
                    <div key={j} className="h-12 animate-pulse rounded-md bg-white/[0.04]" />
                  ))}
                </div>
              </div>
            ))}
            <span className="sr-only">Loading projects</span>
          </div>
        )}

        {!loading && !error && projects.length === 0 && (
          <div className="panel mt-3 flex flex-col items-center gap-3 px-6 py-12 text-center">
            <div className="text-[15px] font-semibold">No facilities digitized yet</div>
            <div className="max-w-md text-[12px] leading-5 text-[var(--muted)]">
              Upload a floor plan and a handful of interior photos. The pipeline will reconstruct a walkable
              twin in about a minute.
            </div>
            <Link href="/projects/new" className="btn btn-amber">
              Create the first project
            </Link>
          </div>
        )}

        <div className="mt-3 grid gap-3 md:grid-cols-2">
          {projects.map((project) => (
            <Link
              key={project.id}
              href={`/projects/${project.id}`}
              className="panel group p-5 transition-colors hover:border-[#2b3b4a]"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-[15px] font-semibold">{project.name}</div>
                  <div className="mono mt-1 text-[10px] uppercase tracking-wider text-[var(--faint)]">
                    {project.facility_type} · {project.width_m} m wide ·{" "}
                    {new Date(project.created_at * 1000).toLocaleDateString()}
                  </div>
                </div>
                {statusChip(project.status)}
              </div>
              <div className="mt-4 grid grid-cols-4 gap-2">
                {[
                  ["ZONES", project.stats?.zones ?? "—"],
                  ["WALLS", project.stats?.walls ?? "—"],
                  ["EQUIP", project.stats?.objects ?? "—"],
                  ["SOURCES", project.asset_count ?? 0],
                ].map(([label, value]) => (
                  <div key={label} className="panel-soft px-2 py-1.5">
                    <div className="mono text-[15px] leading-none">{value}</div>
                    <div className="mono mt-1 text-[8px] uppercase tracking-[0.14em] text-[var(--faint)]">
                      {label}
                    </div>
                  </div>
                ))}
              </div>
              <div className="mono mt-4 text-[10px] uppercase tracking-wider text-[var(--amber)] opacity-0 transition-opacity group-hover:opacity-100">
                open project →
              </div>
            </Link>
          ))}
        </div>

        <div className="mono mt-6 text-[10px] text-[var(--faint)]">
          Looking for a walkthrough without a project?{" "}
          <Link href="/projects/prj_ddbc7ce812" className="link">
            open the demo twin
          </Link>{" "}
          or read <Link href="/docs" className="link">the docs</Link>.
        </div>
      </section>
    </main>
  );
}
