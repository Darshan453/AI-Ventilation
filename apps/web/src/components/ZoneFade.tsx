"use client";

import { useEffect, useRef, useState } from "react";
import { useProjectStore } from "@/lib/store";
import type { WorldModelInfo } from "@/lib/types";

const SWAP_MS = 320;
const LIFT_MS = 480;
const DONE_MS = 900;

/**
 * Door transition: fade out, swap the active zone splat, fade back in.
 * The swap happens while the screen is black so the new zone never pops.
 * The sequence owns its timers — swapping clears `transit`, which must not
 * cancel the fade-out halfway through.
 */
export default function ZoneFade() {
  const transit = useProjectStore((s) => s.transit);
  const setActiveZone = useProjectStore((s) => s.setActiveZone);
  const clearTransit = useProjectStore((s) => s.clearTransit);
  const [opacity, setOpacity] = useState(0);
  const [label, setLabel] = useState<string | null>(null);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    if (!transit) return;
    const scene = useProjectStore.getState().scene;
    const world = scene?.meta?.world_model as WorldModelInfo | undefined;
    setLabel(world?.zones?.find((z) => z.id === transit.zone)?.name ?? null);
    setOpacity(1);
    timers.current = [
      window.setTimeout(() => setActiveZone(transit.zone, transit.entry), SWAP_MS),
      window.setTimeout(() => setOpacity(0), LIFT_MS),
      window.setTimeout(() => {
        clearTransit();
        setLabel(null);
      }, DONE_MS),
    ];
  }, [transit, setActiveZone, clearTransit]);

  useEffect(
    () => () => {
      timers.current.forEach((t) => window.clearTimeout(t));
    },
    [],
  );

  return (
    <div
      className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-black transition-opacity duration-300"
      style={{ opacity }}
      aria-hidden
    >
      {label && (
        <div className="mono text-[10px] uppercase tracking-[0.28em] text-white/70">
          entering · {label}
        </div>
      )}
    </div>
  );
}
