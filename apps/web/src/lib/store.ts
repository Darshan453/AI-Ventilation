"use client";

import { create } from "zustand";
import type { FlowDevice, FlowObstacle, SolvedFlow } from "./flow";
import type { PipelineEvent, SceneGraph, Vec3, VentReport, ZoneAlign, WorldModelInfo } from "./types";

type Phase = "loading" | "pipeline" | "viewer";
export type PointerMode = "none" | "locked" | "drag";

export interface ZoneEntry {
  position: Vec3;
  yaw: number;
}

/** Air at the walker's feet, sampled from the solved field. */
export interface WalkerReading {
  x: number;
  z: number;
  speed: number;
  zoneId: string | null;
  zoneName: string | null;
  share: number | null;
  nearDevice: { id: string; kind: "supply" | "extract"; dist: number } | null;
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
  sensingPanel: boolean;
  showFlow: boolean;
  flowMode: "particles" | "streamlines";
  placing: boolean;
  placedObstacles: FlowObstacle[];
  devices: FlowDevice[];
  solved: SolvedFlow | null;
  advisorOpen: boolean;
  doorPanel: boolean;
  assetPanel: boolean;
  /** true = that door is shut. Empty map means every traced door is open. */
  closedDoors: Record<string, boolean>;
  planOpen: boolean;
  focusZone: string | null;
  /** The advisor's un-applied suggestion, drawn as a ghost in 3D. */
  proposed: { device: import("./flow").FlowDevice; note: string } | null;
  thresholdMs: number;
  walker: WalkerReading | null;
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
  setSensingPanel: (open: boolean) => void;
  toggleFlow: () => void;
  toggleFlowMode: () => void;
  setPlacing: (placing: boolean) => void;
  addObstacle: (obstacle: FlowObstacle) => void;
  clearObstacles: () => void;
  addDevice: (device: FlowDevice) => void;
  removeDevice: (id: string) => void;
  clearDevices: () => void;
  setSolved: (solved: SolvedFlow | null) => void;
  setAdvisorOpen: (open: boolean) => void;
  setDoorPanel: (open: boolean) => void;
  setAssetPanel: (open: boolean) => void;
  toggleDoor: (id: string) => void;
  setAllDoors: (closed: boolean) => void;
  togglePlan: () => void;
  setFocusZone: (id: string | null) => void;
  setProposed: (proposed: ProjectState["proposed"]) => void;
  setThresholdMs: (ms: number) => void;
  setWalker: (walker: WalkerReading | null) => void;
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
  sensingPanel: false,
  showFlow: true,
  flowMode: "streamlines",
  placing: false,
  placedObstacles: [],
  devices: [],
  solved: null,
  advisorOpen: false,
  doorPanel: false,
  assetPanel: false,
  closedDoors: {},
  planOpen: false,
  focusZone: null,
  proposed: null,
  thresholdMs: 0.25,
  walker: null,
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
  setSensingPanel: (sensingPanel) => set({ sensingPanel }),
  toggleFlow: () => set((s) => ({ showFlow: !s.showFlow })),
  toggleFlowMode: () =>
    set((s) => ({ flowMode: s.flowMode === "streamlines" ? "particles" : "streamlines" })),
  setPlacing: (placing) => set({ placing }),
  addObstacle: (obstacle) =>
    set((s) => ({ placedObstacles: [...s.placedObstacles, obstacle] })),
  clearObstacles: () => set({ placedObstacles: [] }),
  addDevice: (device) => set((s) => ({ devices: [...s.devices, device] })),
  removeDevice: (id) => set((s) => ({ devices: s.devices.filter((d) => d.id !== id) })),
  clearDevices: () => set({ devices: [] }),
  setSolved: (solved) => set({ solved }),
  setAdvisorOpen: (advisorOpen) => set({ advisorOpen }),
  setDoorPanel: (doorPanel) => set({ doorPanel }),
  setAssetPanel: (assetPanel) => set({ assetPanel }),
  toggleDoor: (id) =>
    set((s) => {
      const closedDoors = { ...s.closedDoors };
      if (closedDoors[id]) delete closedDoors[id];
      else closedDoors[id] = true;
      return { closedDoors };
    }),
  setAllDoors: (closed) =>
    set((s) => {
      if (!closed) return { closedDoors: {} };
      const closedDoors: Record<string, boolean> = {};
      for (const d of s.scene?.doors ?? []) closedDoors[d.id] = true;
      return { closedDoors };
    }),
  togglePlan: () => set((s) => ({ planOpen: !s.planOpen })),
  setFocusZone: (focusZone) => set({ focusZone }),
  setProposed: (proposed) => set({ proposed }),
  setThresholdMs: (thresholdMs) => set({ thresholdMs }),
  setWalker: (walker) => set({ walker }),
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
      sensingPanel: false,
      showFlow: true,
      flowMode: "streamlines",
      placing: false,
      placedObstacles: [],
      devices: [],
      solved: null,
      advisorOpen: false,
      doorPanel: false,
      assetPanel: false,
      closedDoors: {},
      planOpen: false,
      focusZone: null,
          proposed: null,
      thresholdMs: 0.25,
      walker: null,
      nearSensor: null,
    }),
}));
