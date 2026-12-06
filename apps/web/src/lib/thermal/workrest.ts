// Heat-stress work/rest guidance from WBGT, after the ACGIH TLV screening table for acclimatised
// workers (also used by NIOSH and many Indian factory guidelines). Screening only — a site WBGT meter
// and the plant's occupational-health policy decide the actual schedule.
//
//              continuous  45/15   30/30   15/45   (above → stop)
//  moderate      28.0      29.0    30.0    31.5
//  heavy         26.0      27.5    29.0    30.5     (continuous heavy is not listed by ACGIH; 26.0 used)

export type WorkLoad = "moderate" | "heavy";
export interface Schedule { level: 0 | 1 | 2 | 3 | 4; minutes: number; label: string; short: string; color: string }

const LIMITS: Record<WorkLoad, number[]> = { moderate: [28.0, 29.0, 30.0, 31.5], heavy: [26.0, 27.5, 29.0, 30.5] };
const STEPS: Omit<Schedule, "color">[] = [
  { level: 0, minutes: 60, label: "Safe for continuous work", short: "Continuous work" },
  { level: 1, minutes: 45, label: "45 min work · 15 min rest each hour", short: "45 work / 15 rest" },
  { level: 2, minutes: 30, label: "30 min work · 30 min rest each hour", short: "30 work / 30 rest" },
  { level: 3, minutes: 15, label: "15 min work · 45 min rest each hour", short: "15 work / 45 rest" },
  { level: 4, minutes: 0, label: "Unsafe — stop this work", short: "Stop work" },
];
export const SCHEDULE_COLORS = ["#3ddc97", "#a3d65c", "#f5c04a", "#f58a3a", "#f4515a"];

export function schedule(wbgt: number, load: WorkLoad): Schedule {
  const lim = LIMITS[load];
  const i = lim.findIndex((l) => wbgt <= l);
  const s = STEPS[i < 0 ? 4 : i];
  return { ...s, color: SCHEDULE_COLORS[s.level] };
}
