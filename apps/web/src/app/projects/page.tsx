"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { HarnessFooter } from "@/components/harness/HarnessFooter";
import { HarnessHeader } from "@/components/harness/HarnessHeader";
import { api, errorMessage } from "@/lib/api";
import type { Health, Project } from "@/lib/types";
import "../landing/landing.css";
import "../landing/sections.css";
import "../(site)/site.css";

function statusChip(status: string) {
  if (status === "ready") return <span className="l-chip ok">twin ready</span>;
  if (status === "running") return <span className="l-chip acc">running</span>;
  if (status === "error") return <span className="l-chip bad">error</span>;
  return <span className="l-chip">{status}</span>;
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
    <div className="l l-site">
      <HarnessHeader />

      <div className="l-main">
        <main className="l-page">
          <div className="l-wrap">
            <div className="l-head-row">
              <div>
                <p className="l-eyebrow">Workspace</p>
                <h1 className="l-title" style={{ marginTop: 14 }}>
                  Facility projects
                </h1>
                <p className="l-page-lede" style={{ maxWidth: "48ch" }}>
                  Each project is one plant, built from its own drawing and photos. Projects run on your
                  machine; the reconstruction is stored in the local backend.
                </p>
              </div>
              <div className="l-cta-actions" style={{ alignItems: "center" }}>
                {health && (
                  <span
                    className={"l-chip" + (health.gemini ? " ok" : "")}
                    title={health.gemini_model}
                  >
                    gemini {health.gemini ? "online" : "demo"}
                  </span>
                )}
                {health && (
                  <span
                    className={"l-chip" + (health.openai ? " ok" : "")}
                    title={health.openai_model}
                  >
                    cse {health.openai ? "online" : "fusion"}
                  </span>
                )}
                <button
                  className="l-btn l-btn-ghost l-btn-s"
                  onClick={load}
                  disabled={loading}
                >
                  {loading ? "Refreshing…" : "Refresh"}
                </button>
                <Link href="/thermal" className="l-btn l-btn-s">
                  3D thermal twin
                </Link>
                <Link href="/projects/new" className="l-btn l-btn-light l-btn-s">
                  New project
                </Link>
              </div>
            </div>

            {error && (
              <div className="l-callout-acc" role="alert">
                <span className="l-label">Backend unreachable</span>
                {error}
                <div className="l-form-actions" style={{ marginTop: 16 }}>
                  <button className="l-btn l-btn-ghost l-btn-s" onClick={load}>
                    Try again
                  </button>
                </div>
              </div>
            )}

            {loading && !projects.length && !error && (
              <div className="l-project-grid" aria-busy="true">
                {[0, 1].map((i) => (
                  <div key={i} className="l-project">
                    <div className="h-4 w-48 animate-pulse bg-white/[0.06]" />
                    <div className="mt-3 h-3 w-64 animate-pulse bg-white/[0.04]" />
                    <div className="mt-6 grid grid-cols-4 gap-1">
                      {[0, 1, 2, 3].map((j) => (
                        <div key={j} className="h-14 animate-pulse bg-white/[0.03]" />
                      ))}
                    </div>
                  </div>
                ))}
                <span className="sr-only">Loading projects</span>
              </div>
            )}

            {!loading && !error && projects.length === 0 && (
              <div className="l-empty">
                <h2>No facilities digitized yet</h2>
                <p>
                  Upload a floor plan and a handful of interior photos. The pipeline will reconstruct a
                  walkable twin in about a minute.
                </p>
                <Link href="/projects/new" className="l-btn l-btn-light">
                  Create the first project
                </Link>
              </div>
            )}

            {projects.length > 0 && (
              <div className="l-project-grid">
                {projects.map((project) => (
                  <Link key={project.id} href={`/projects/${project.id}`} className="l-project">
                    <div className="l-project-top">
                      <div>
                        <h2>{project.name}</h2>
                        <p className="meta">
                          {project.facility_type} · {project.width_m} m wide ·{" "}
                          {new Date(project.created_at * 1000).toLocaleDateString()}
                        </p>
                      </div>
                      {statusChip(project.status)}
                    </div>
                    <div className="l-stat-grid">
                      {[
                        ["Zones", project.stats?.zones ?? "—"],
                        ["Walls", project.stats?.walls ?? "—"],
                        ["Equip", project.stats?.objects ?? "—"],
                        ["Sources", project.asset_count ?? 0],
                      ].map(([label, value]) => (
                        <div key={label} className="l-stat">
                          <b>{value}</b>
                          <span>{label}</span>
                        </div>
                      ))}
                    </div>
                    <span className="open">open project →</span>
                  </Link>
                ))}
              </div>
            )}

            <p className="l-hint" style={{ marginTop: 32 }}>
              Looking for a walkthrough without a project?{" "}
              <Link href="/projects/prj_ddbc7ce812">open the demo twin</Link> or read{" "}
              <Link href="/docs">the docs</Link>.
            </p>
          </div>
        </main>
      </div>

      <HarnessFooter />
    </div>
  );
}
