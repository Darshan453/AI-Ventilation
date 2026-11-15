"use client";

import { fileUrl } from "@/lib/api";
import { useProjectStore } from "@/lib/store";

/** The drawing the survey was read from, kept beside the twin so a viewer can
 *  compare the source plan with what was traced from it. */
export default function PlanInset({ planUrl }: { planUrl: string | null }) {
  const open = useProjectStore((s) => s.planOpen);
  const toggle = useProjectStore((s) => s.togglePlan);
  const locked = useProjectStore((s) => s.locked);
  if (!open || !planUrl || locked) return null;
  return (
    <div className="pointer-events-auto absolute left-4 top-20 z-20 w-[248px]">
      <div className="panel overflow-hidden">
        <div className="mono flex items-center justify-between border-b border-[var(--line-soft)] px-2 py-1 text-[9px] uppercase tracking-[0.16em] text-[var(--faint)]">
          <span>source plan</span>
          <button className="hover:text-[var(--text)]" onClick={toggle}>
            HIDE
          </button>
        </div>
        <img src={fileUrl(planUrl)} alt="Source floor plan" className="block w-full" />
        <div className="mono px-2 py-1 text-[9px] text-[var(--faint)]">
          walls, openings and rooms traced from this drawing
        </div>
      </div>
    </div>
  );
}
