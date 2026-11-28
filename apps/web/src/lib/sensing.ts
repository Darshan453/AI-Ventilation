"use client";

import { useEffect } from "react";
import { create } from "zustand";

/** Shape of GET /api/state from the sensing testbed (sensing/src/server.js). */
export type ShiftSlice = {
  day: number;
  shift: string;
  mean_c: number | null;
  peak_c: number | null;
  hot_share_pct: number;
  kwh: number;
};

export interface SensingNode {
  id: string;
  label: string;
  role: string;
  height_m: number;
  x: number;
  z: number;
  temp_c: number | null;
  rh: number | null;
  share_before_pct: number | null;
  share_after_pct: number | null;
  hot_shifts_before: number;
  hot_shifts_after: number;
  hotspot_before: boolean;
  hotspot_after: boolean;
}

export interface SensingHotspot {
  node_id: string;
  shifts: number;
  hot_shifts: number;
  share_pct: number;
  peak_c: number;
  hotspot: boolean;
}

export interface SensingEvent {
  sim_day: number;
  sim_min: number;
  action: string;
  reason: string;
  actor: string;
}

export interface SensingState {
  clock: {
    day: number;
    minute: number;
    label: string;
    shift: string | null;
    sim_minutes_per_second: number;
    running: boolean;
    simulated: boolean;
  };
  pilot: {
    zone_id: string;
    zone_name: string;
    area_m2: number;
    volume_m3: number;
    threshold_c: number;
    shift_minutes: number;
    min_hot_shifts: number;
    hot_share: number;
  };
  outdoor: { temp_c: number; rh: number } | null;
  zone_mean_c: number | null;
  ach: {
    available: boolean;
    value: number | null;
    reason: string | null;
    inputs: Record<string, number>;
  };
  fan: {
    id: string;
    label: string;
    x: number;
    z: number;
    on: boolean;
    kw: number;
    m3h: number;
    on_c: number;
    off_c: number;
    mandatory_extract: boolean;
    decision: { mean: number; want: boolean; reason: string; at: string } | null;
    override: { on: boolean; until_abs: number; active: boolean } | null;
    energy_shift_kwh: number;
  };
  nodes: SensingNode[];
  hotspots: { before: SensingHotspot[]; after: SensingHotspot[] };
  history: ShiftSlice[];
  /** Baseline shifts plus the most recent controlled shifts (for the chart). Older servers omit it. */
  history_chart?: ShiftSlice[];
  events: SensingEvent[];
  ingest: {
    readings: number;
    buffered: number;
    last_ts: string | null;
    mqtt_port: number;
    broker: string;
  };
}

export const SENSING_API =
  process.env.NEXT_PUBLIC_SENSING_API ?? "http://127.0.0.1:8020";

interface SensingStore {
  state: SensingState | null;
  error: string | null;
  busy: boolean;
  fetchedAt: number | null;
  refresh: () => Promise<void>;
  sendFan: (on: boolean, minutes?: number) => Promise<{ ok: boolean; message: string }>;
  sendSim: (action: "start" | "pause" | "reset") => Promise<void>;
}

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, cache: "no-store" });
  const body = await res.json();
  if (!res.ok) throw new Error(body?.reason ?? `${res.status} ${res.statusText}`);
  return body as T;
}

export const useSensingStore = create<SensingStore>((set, get) => ({
  state: null,
  error: null,
  busy: false,
  fetchedAt: null,
  refresh: async () => {
    try {
      const next = await getJson<SensingState>(`${SENSING_API}/api/state`);
      set({ state: next, error: null, fetchedAt: Date.now() });
    } catch (err) {
      set({ error: err instanceof Error ? err.message : String(err) });
    }
  },
  sendFan: async (on, minutes = 60) => {
    set({ busy: true });
    try {
      await getJson(`${SENSING_API}/api/fan`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ on, minutes }),
      });
      await get().refresh();
      return { ok: true, message: on ? `boost accepted · ${minutes} min` : "stop accepted" };
    } catch (err) {
      await get().refresh();
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    } finally {
      set({ busy: false });
    }
  },
  sendSim: async (action) => {
    set({ busy: true });
    try {
      await getJson(`${SENSING_API}/api/sim`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action }),
      });
      await get().refresh();
    } catch (err) {
      set({ error: err instanceof Error ? err.message : String(err) });
    } finally {
      set({ busy: false });
    }
  },
}));

let timer: ReturnType<typeof setInterval> | null = null;

/** Poll while a sensing view is on screen; pauses when the tab is hidden. */
export function useSensingPolling(on: boolean) {
  useEffect(() => {
    if (!on) return;
    void useSensingStore.getState().refresh();
    timer = setInterval(() => {
      if (document.visibilityState === "visible") void useSensingStore.getState().refresh();
    }, 1500);
    return () => {
      if (timer) clearInterval(timer);
      timer = null;
    };
  }, [on]);
}