"use client";

import { create } from "zustand";
import type { PipelineEvent, SceneGraph } from "./types";

type Phase = "loading" | "pipeline" | "viewer";
export type PointerMode = "none" | "locked" | "drag";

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
  respawn: () => set((s) => ({ respawnTick: s.respawnTick + 1 })),
  setError: (error) => set({ error }),
  setSplatStatus: (splatStatus, splatMessage = null) => set({ splatStatus, splatMessage }),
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
    }),
}));
