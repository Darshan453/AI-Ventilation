"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import Hud from "@/components/Hud";
import PipelinePanel from "@/components/PipelinePanel";
import SensorCard from "@/components/SensorCard";
import VentPanel from "@/components/VentPanel";
import SensingPanel from "@/components/SensingPanel";
import FlowAdvisor from "@/components/FlowAdvisor";
import DoorPanel from "@/components/DoorPanel";
import AssetPanel from "@/components/AssetPanel";
import PlanInset from "@/components/PlanInset";
import ZoneAligner from "@/components/ZoneAligner";
import ZoneFade from "@/components/ZoneFade";
import { api, errorMessage, wsUrl } from "@/lib/api";
import { useProjectStore } from "@/lib/store";
import { useSensingPolling } from "@/lib/sensing";
import type { PipelineEvent, ProjectDetail, SceneGraph, VentReport } from "@/lib/types";

const SceneViewer = dynamic(() => import("@/components/SceneViewer"), { ssr: false });

export default function ProjectPage() {
  const params = useParams<{ id: string }>();
  const id = typeof params?.id === "string" ? params.id : "";

  const scene = useProjectStore((s) => s.scene);
  const phase = useProjectStore((s) => s.phase);
  const events = useProjectStore((s) => s.events);
  const pipelineError = useProjectStore((s) => s.error);
  const setScene = useProjectStore((s) => s.setScene);
  const setPhase = useProjectStore((s) => s.setPhase);
  const addEvents = useProjectStore((s) => s.addEvents);
  const setError = useProjectStore((s) => s.setError);
  const reset = useProjectStore((s) => s.reset);
  const aligner = useProjectStore((s) => s.aligner);
  const openAligner = useProjectStore((s) => s.openAligner);
  const setActiveZone = useProjectStore((s) => s.setActiveZone);
  const setVent = useProjectStore((s) => s.setVent);
  const sceneStamp = Number((scene?.meta as Record<string, unknown> | undefined)?.updated_at ?? 0);
  useSensingPolling(phase === "viewer");

  useEffect(() => {
    if (!id || !sceneStamp) {
      setVent(null);
      return;
    }
    let cancelled = false;
    api<VentReport>(`/api/projects/${id}/vent`)
      .then((v) => {
        if (!cancelled) setVent(v);
      })
      .catch(() => {
        if (!cancelled) setVent(null);
      });
    return () => {
      cancelled = true;
    };
  }, [id, sceneStamp, setVent]);

  const [detail, setDetail] = useState<ProjectDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);

  // initial load
  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    reset();
    setDetail(null);
    setLoadError(null);
    (async () => {
      try {
        const d = await api<ProjectDetail>(`/api/projects/${id}`);
        if (cancelled) return;
        setDetail(d);
        setRunning(d.project.status === "running" || d.run?.status === "running");
        const history = await api<PipelineEvent[]>(`/api/projects/${id}/events`);
        if (cancelled) return;
        addEvents(history);
        if (d.scene) {
          setScene(d.scene as SceneGraph);
          setPhase("viewer");
        } else {
          setPhase("pipeline");
        }
      } catch (err) {
        if (!cancelled) setLoadError(errorMessage(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, reset, setScene, setPhase, addEvents]);

  // live event stream
  useEffect(() => {
    if (!id) return;
    let ws: WebSocket | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let closed = false;

    const connect = () => {
      ws = new WebSocket(wsUrl(id));
      ws.onmessage = (raw) => {
        try {
          const event = JSON.parse(raw.data) as PipelineEvent;
          if (!event || typeof event.id !== "number") return;
          addEvents([event]);
          if (event.type === "scene" && event.data?.scene) {
            setScene(event.data.scene as SceneGraph);
            setPhase("viewer");
            setRunning(false);
          }
          if (event.type === "error") {
            setRunning(false);
            setError(String(event.data?.message ?? "Pipeline failed"));
          }
        } catch {
          /* ignore malformed frames */
        }
      };
      ws.onclose = () => {
        if (!closed) retry = setTimeout(connect, 1500);
      };
    };
    connect();

    return () => {
      closed = true;
      if (retry) clearTimeout(retry);
      ws?.close();
    };
  }, [id, addEvents, setScene, setPhase, setError]);

  const startRun = useCallback(async () => {
    setError(null);
    setRunning(true);
    try {
      await api(`/api/projects/${id}/run`, { method: "POST" });
    } catch (err) {
      const message = errorMessage(err);
      if (!message.includes("already running")) {
        setRunning(false);
        setError(message);
      }
    }
  }, [id, setError]);

  if (loadError) {
    return (
      <main className="mx-auto flex min-h-screen w-full max-w-2xl flex-col items-center justify-center gap-4 px-4">
        <div className="panel w-full p-6">
          <div className="mono text-[10px] uppercase tracking-wider text-[var(--bad)]">
            project unavailable
          </div>
          <div className="mt-2 text-[13px] leading-6 text-[var(--muted)]">{loadError}</div>
          <Link href="/projects" className="btn mt-4 w-fit">
            BACK TO PROJECTS
          </Link>
        </div>
      </main>
    );
  }

  if (!detail || phase === "loading") {
    return (
      <main className="flex min-h-screen items-center justify-center">
        <div className="mono flex items-center gap-3 text-[11px] uppercase tracking-[0.2em] text-[var(--faint)]">
          <span className="pulse-dot" /> loading facility…
        </div>
      </main>
    );
  }

  const meta = (scene?.meta ?? {}) as Record<string, any>;
  const projectName = detail.project.name;
  const planAsset = detail.assets.find((a) => a.kind === "floorplan");
  const planUrl = planAsset?.url ?? null;

  if (phase === "viewer" && scene) {
    return (
      <main className="relative h-screen w-screen overflow-hidden">
        <SceneViewer scene={scene} />
        <Hud
          scene={scene}
          projectName={projectName}
          facilityType={detail.project.facility_type}
          synthesis={String(meta.synthesis ?? "fallback")}
          visionModel={String(meta.vision_model ?? "gemini")}
          onBack={() => setPhase("pipeline")}
          onAlign={() => openAligner()}
          hasPlan={!!planUrl}
        />
        <PlanInset planUrl={planUrl} />
        <ZoneFade />
        {aligner && <ZoneAligner scene={scene} planUrl={planUrl} projectId={id} />}
        <FlowAdvisor />
        <DoorPanel />
        <AssetPanel projectId={id} />
        <VentPanel />
        <SensingPanel />
        <SensorCard />
        {pipelineError && (
          <div className="pointer-events-none absolute left-1/2 top-16 z-20 -translate-x-1/2">
            <div className="panel border-[rgba(240,113,103,0.45)] px-4 py-2">
              <div className="mono text-[10px] text-[var(--bad)]">{pipelineError}</div>
            </div>
          </div>
        )}
      </main>
    );
  }

  return (
    <main className="min-h-screen">
      <header className="fixed inset-x-0 top-0 z-20 border-b border-[var(--line)] bg-[#080c11]/90 backdrop-blur">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-3">
            <Link href="/projects" className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-md border border-[rgba(245,165,36,0.4)] bg-[var(--amber-soft)]">
                <span className="mono text-[11px] font-bold text-[var(--amber)]">VT</span>
              </div>
              <span className="text-[13px] font-semibold">VentTwin</span>
            </Link>
            <div className="hairline h-5 w-px bg-[var(--line)]" />
            <span className="mono text-[10px] uppercase tracking-[0.14em] text-[var(--faint)]">
              {projectName}
            </span>
          </div>
          {scene && (
            <button
              className="btn btn-amber h-8 px-3 text-[11px] mono"
              onClick={() => setPhase("viewer")}
            >
              OPEN WALKTHROUGH
            </button>
          )}
        </div>
      </header>

      <PipelinePanel
        detail={detail}
        events={events}
        running={running}
        onRun={startRun}
        onOpenViewer={() => setPhase("viewer")}
        onAlignZone={(zoneId) => {
          setPhase("viewer");
          setActiveZone(zoneId);
          openAligner(zoneId);
        }}
      />

      {pipelineError && (
        <div className="pointer-events-none fixed inset-x-0 top-16 z-30 flex justify-center">
          <div className="panel border-[rgba(240,113,103,0.45)] px-4 py-2">
            <div className="mono text-[10px] text-[var(--bad)]">{pipelineError}</div>
          </div>
        </div>
      )}
    </main>
  );
}
