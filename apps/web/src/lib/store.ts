"use client";

import { create } from "zustand";
import type { FlowObstacle } from "./flow";
import type { PipelineEvent, SceneGraph, Vec3, VentReport, ZoneAlign, WorldModelInfo } from "./types";

type Phase = "loading" | "pipeline" | "viewer";
export type PointerMode = "none" | "locked" | "drag";

export interface ZoneEntry {
  position: Vec3;
  yaw: number;
}

interface ProjectState {
  scene: SceneGraph | null;
  phase: Phase;
  events: PipelineEvent[];
  locked: boolean;
  pointerMode: PointerMode;
  showCeiling: boolean;
  respawnTick: number;
  error: string | null;
  splatStatus: "idle" | "loading" | "ready" | "error";
  splatMessage: string | null;
  activeZone: string | null;
  zoneEntry: ZoneEntry | null;
  transit: { zone: string; entry: ZoneEntry } | null;
  aligner: boolean;
  vent: VentReport | null;
  ventPanel: boolean;
  showFlow: boolean;
  flowMode: "particles" | "streamlines";
  placing: boolean;
  placedObstacles: FlowObstacle[];
  nearSensor: string | null;
  setScene: (scene: SceneGraph) => void;
  setPhase: (phase: Phase) => void;
  addEvents: (events: PipelineEvent[]) => void;
  setLocked: (locked: boolean) => void;
  setPointerMode: (pointerMode: PointerMode) => void;
  toggleCeiling: () => void;
  respawn: () => void;
  setError: (error: string | null) => void;
  setSplatStatus: (
    status: "idle" | "loading" | "ready" | "error",
    message?: string | null,
  ) => void;
  setActiveZone: (zone: string | null, entry?: ZoneEntry | null) => void;
  requestTransit: (zone: string, entry: ZoneEntry) => void;
  clearTransit: () => void;
  openAligner: (zone?: string | null) => void;
  closeAligner: () => void;
  setZoneAlign: (zoneId: string, align: ZoneAlign | null) => void;
  setVent: (vent: VentReport | null) => void;
  setVentPanel: (open: boolean) => void;
  toggleFlow: () => void;
  toggleFlowMode: () => void;
  setPlacing: (placing: boolean) => void;
  addObstacle: (obstacle: FlowObstacle) => void;
  clearObstacles: () => void;
  setNearSensor: (id: string | null) => void;
  reset: () => void;
}

export const useProjectStore = create<ProjectState>((set) => ({
  scene: null,
  phase: "loading",
  events: [],
  locked: false,
  pointerMode: "none",
  showCeiling: true,
  respawnTick: 0,
  error: null,
  splatStatus: "idle",
  splatMessage: null,
  activeZone: null,
  zoneEntry: null,
  transit: null,
  aligner: false,
  vent: null,
  ventPanel: false,
  showFlow: true,
  flowMode: "streamlines",
  placing: false,
  placedObstacles: [],
  nearSensor: null,
  setScene: (scene) => set({ scene }),
  setPhase: (phase) => set({ phase }),
  addEvents: (incoming) =>
    set((state) => {
      const byId = new Map<number, PipelineEvent>();
      for (const e of state.events) byId.set(e.id, e);
      for (const e of incoming) byId.set(e.id, e);
      return { events: [...byId.values()].sort((a, b) => a.id - b.id) };
    }),
  setLocked: (locked) => set({ locked }),
  setPointerMode: (pointerMode) => set({ pointerMode }),
  toggleCeiling: () => set((s) => ({ showCeiling: !s.showCeiling })),
  respawn: () => set((s) => ({ respawnTick: s.respawnTick + 1, zoneEntry: null })),
  setError: (error) => set({ error }),
  setSplatStatus: (splatStatus, splatMessage = null) => set({ splatStatus, splatMessage }),
  setActiveZone: (activeZone, entry = null) =>
    set({ activeZone, zoneEntry: entry, transit: null }),
  requestTransit: (zone, entry) =>
    set((s) => (s.transit ? s : { transit: { zone, entry } })),
  clearTransit: () => set({ transit: null }),
  openAligner: (zone) =>
    set((s) => ({
      aligner: true,
      activeZone: zone ?? s.activeZone,
    })),
  closeAligner: () => set({ aligner: false }),
  setZoneAlign: (zoneId, align) =>
    set((s) => {
      if (!s.scene) return s;
      const world = (s.scene.meta?.world_model ?? null) as WorldModelInfo | null;
      if (!world?.zones) return s;
      const current = world.zones.find((z) => z.id === zoneId);
      if (
        align &&
        current?.align &&
        Math.abs(current.align.x - align.x) < 1e-4 &&
        Math.abs(current.align.z - align.z) < 1e-4 &&
        Math.abs(current.align.rot_y - align.rot_y) < 1e-6 &&
        Math.abs(current.align.scale - align.scale) < 1e-6 &&
        current.align.saved_at === align.saved_at
      ) {
        return s;
      }
      const zones = world.zones.map((z) => (z.id === zoneId ? { ...z, align } : z));
      return {
        scene: {
          ...s.scene,
          meta: { ...s.scene.meta, world_model: { ...world, zones } },
        },
      };
    }),
  setVent: (vent) => set({ vent }),
  setVentPanel: (ventPanel) => set({ ventPanel }),
  toggleFlow: () => set((s) => ({ showFlow: !s.showFlow })),
  toggleFlowMode: () =>
    set((s) => ({ flowMode: s.flowMode === "streamlines" ? "particles" : "streamlines" })),
  setPlacing: (placing) => set({ placing }),
  addObstacle: (obstacle) =>
    set((s) => ({ placedObstacles: [...s.placedObstacles, obstacle] })),
  clearObstacles: () => set({ placedObstacles: [] }),
  setNearSensor: (nearSensor) => set((s) => (s.nearSensor === nearSensor ? s : { nearSensor })),
  reset: () =>
    set({
      scene: null,
      phase: "loading",
      events: [],
      locked: false,
      pointerMode: "none",
      showCeiling: true,
      respawnTick: 0,
      error: null,
      splatStatus: "idle",
      splatMessage: null,
      activeZone: null,
      zoneEntry: null,
      transit: null,
      aligner: false,
      vent: null,
      ventPanel: false,
      showFlow: true,
      flowMode: "streamlines",
      placing: false,
      placedObstacles: [],
      nearSensor: null,
    }),
}));
