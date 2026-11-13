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

export default function HomePage() {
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
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-5">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-md border border-[rgba(245,165,36,0.4)] bg-[var(--amber-soft)]">
            <span className="mono text-[13px] font-bold text-[var(--amber)]">VT</span>
          </div>
          <div>
            <div className="text-[15px] font-semibold leading-tight">VentTwin</div>
            <div className="mono text-[9px] uppercase tracking-[0.18em] text-[var(--faint)]">
              ventilation intelligence
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {health && (
            <span className={`chip ${health.gemini ? "chip-ok" : ""}`} title={health.gemini_model}>
              gemini {health.gemini ? "online" : "demo"}
            </span>
          )}
          {health && (
            <span className={`chip ${health.openai ? "chip-ok" : ""}`} title={health.openai_model}>
              cse {health.openai ? "online" : "fusion"}
            </span>
          )}
          <Link href="/projects/new" className="btn btn-amber">
            NEW PROJECT
          </Link>
        </div>
      </header>

      <section className="mx-auto w-full max-w-6xl px-4">
        <div className="panel relative overflow-hidden px-6 py-8">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(700px_240px_at_85%_0%,rgba(53,201,216,0.09),transparent_65%)]" />
          <div className="relative max-w-2xl">
            <div className="mono text-[10px] uppercase tracking-[0.2em] text-[var(--amber)]">
              industrial ventilation planning · digital twin
            </div>
            <h1 className="mt-3 text-[30px] font-semibold leading-[1.15]">
              Turn a floor plan and a handful of photos into a walkable factory twin.
            </h1>
            <p className="mt-3 max-w-xl text-[14px] leading-6 text-[var(--muted)]">
              Gemini Vision surveys the layout and six specialist agent teams read the walkthrough photos in
              parallel. A consensus engine fuses everything into one metric scene graph — then you step inside
              it. Ventilation planning, airflow simulation and scenario comparison build on this twin.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <span className="chip">gemini vision</span>
              <span className="chip">6 agent teams · asyncio</span>
              <span className="chip">openai consensus engine</span>
              <span className="chip">react three fiber</span>
              <span className="chip">fhir-style resource store</span>
            </div>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-4">
          {[
            ["01", "Survey", "Floor plan + 5–6 interior photos, tagged by area."],
            ["02", "Extract", "Gemini Vision → walls, openings, equipment, zones."],
            ["03", "Synthesize", "Six teams in parallel → CSE merge into one scene graph."],
            ["04", "Walk", "First-person twin with collision, HUD and spawn logic."],
          ].map(([num, title, body]) => (
            <div key={num} className="panel p-4">
              <div className="mono text-[10px] text-[var(--amber)]">{num}</div>
              <div className="mt-2 text-[13px] font-semibold">{title}</div>
              <div className="mt-1 text-[11px] leading-4 text-[var(--muted)]">{body}</div>
            </div>
          ))}
        </div>

        <div className="mt-8 flex items-center justify-between">
          <h2 className="mono text-[11px] uppercase tracking-[0.18em] text-[var(--faint)]">
            Facility projects
          </h2>
          <button className="btn btn-ghost h-7 px-2 text-[11px] mono" onClick={load}>
            REFRESH
          </button>
        </div>

        {error && (
          <div className="panel mt-3 border-[rgba(240,113,103,0.4)] p-4">
            <div className="mono text-[10px] uppercase tracking-wider text-[var(--bad)]">
              backend unreachable
            </div>
            <div className="mt-1 text-[12px] leading-5 text-[var(--muted)]">{error}</div>
            <div className="mono mt-2 text-[11px] text-[var(--faint)]">
              cd backend && python -m uvicorn app.main:app --port 8000
            </div>
          </div>
        )}

        {loading && !projects.length && !error && (
          <div className="mono mt-4 text-[11px] text-[var(--faint)]">loading projects…</div>
        )}

        {!loading && !error && projects.length === 0 && (
          <div className="panel mt-3 flex flex-col items-center gap-3 px-6 py-12 text-center">
            <div className="text-[15px] font-semibold">No facilities digitized yet</div>
            <div className="max-w-md text-[12px] leading-5 text-[var(--muted)]">
              Upload a floor plan and six interior photos. The pipeline will reconstruct a walkable twin in
              about a minute.
            </div>
            <Link href="/projects/new" className="btn btn-amber">
              CREATE THE FIRST PROJECT
            </Link>
          </div>
        )}

        <div className="mt-3 grid gap-3 pb-14 md:grid-cols-2">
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
      </section>
    </main>
  );
}
