"use client";

import { useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { sampleSolved, type FlowDevice, type SolvedFlow } from "@/lib/flow";
import { zoneAtPoint, type ZoneStat } from "@/lib/advisor";
import { useProjectStore } from "@/lib/store";
import type { WorldZone } from "@/lib/types";

const INTERVAL_MS = 120;
const NEAR_DEVICE_M = 2.6;

/** Samples the solved field where the walker stands: the HUD number that moves
 *  as you walk into a dead corner. Lives inside the Canvas. */
export default function TwinProbe({
  field,
  zones,
  stats,
  devices,
}: {
  field: SolvedFlow;
  zones: WorldZone[];
  stats: ZoneStat[];
  devices: FlowDevice[];
}) {
  const camera = useThree((s) => s.camera);
  const setWalker = useProjectStore((s) => s.setWalker);
  const last = useRef(0);

  useFrame(() => {
    const locked = useProjectStore.getState().locked;
    if (!locked) {
      if (useProjectStore.getState().walker) setWalker(null);
      return;
    }
    const now = performance.now();
    if (now - last.current < INTERVAL_MS) return;
    last.current = now;

    const x = camera.position.x;
    const z = camera.position.z;
    const [u, w] = sampleSolved(field, x, z);
    const zone = zoneAtPoint(zones, x, z);
    const stat = zone ? stats.find((s) => s.id === zone.id) : undefined;
    let near: FlowDevice | null = null;
    let dist = NEAR_DEVICE_M;
    for (const device of devices) {
      const d = Math.hypot(device.x - x, device.z - z);
      if (d <= dist) {
        dist = d;
        near = device;
      }
    }
    setWalker({
      x,
      z,
      speed: Math.hypot(u, w),
      zoneId: zone?.id ?? null,
      zoneName: zone?.name ?? null,
      share: stat?.deadShare ?? null,
      nearDevice: near ? { id: near.id, kind: near.kind, dist } : null,
    });
  });

  return null;
}

/** HUD card: what the air is doing at your feet right now. */
export function WalkerCard() {
  const locked = useProjectStore((s) => s.locked);
  const walker = useProjectStore((s) => s.walker);
  const threshold = useProjectStore((s) => s.thresholdMs);
  if (!locked || !walker) return null;

  const still = walker.speed < threshold;
  const slow = !still && walker.speed < threshold * 1.8;
  const verdict = still ? "STILL AIR" : slow ? "SLOW" : "MOVING";
  const tone = still ? "text-[var(--bad)]" : slow ? "text-[var(--amber)]" : "text-[#7fe3ff]";
  const pct = (v: number) => `${Math.round(v * 100)}%`;

  return (
    <div className="pointer-events-none absolute bottom-[10.5rem] left-4 z-20 w-[256px]">
      <div className="panel px-3 py-2.5">
        <div className="mono text-[9px] uppercase tracking-[0.16em] text-[var(--faint)]">
          at the walker · 1 m grid
        </div>
        <div className="mt-1 flex items-baseline gap-1.5">
          <span className={`mono text-[26px] leading-none font-semibold ${tone}`}>
            {walker.speed.toFixed(2)}
          </span>
          <span className="mono pb-0.5 text-[10px] text-[var(--muted)]">m/s</span>
          <span className={`mono ml-auto text-[9px] uppercase tracking-[0.14em] ${tone}`}>
            {verdict}
          </span>
        </div>
        <div className="mt-1 text-[11px] leading-4 text-[var(--muted)]">
          {walker.zoneName ?? "outside the surveyed rooms"}
          {walker.share !== null && ` · ${pct(walker.share)} of this room is still`}
        </div>
        {walker.nearDevice && (
          <div className="mono mt-1.5 border-t border-[var(--line-soft)] pt-1.5 text-[9px] uppercase tracking-[0.12em] text-[#7fe3ff]">
            proposed {walker.nearDevice.kind} · {walker.nearDevice.dist.toFixed(1)} m away
          </div>
        )}
        {still && (
          <div className="mt-1 text-[10px] leading-4 text-[var(--faint)]">
            fume and heat collect here — this is the spot the advisor targets.
          </div>
        )}
      </div>
    </div>
  );
}
