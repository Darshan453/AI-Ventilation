/**
 * `/api/plan/extract` result (pixels) → PlantInput (metres, plant frame = building top-left).
 * Shared by the app and the headless checks so both build exactly the same plant.
 */
import type { PlantInput } from "./fromPlant";

type P2 = [number, number];
export interface ExRoom { id: string; members: string[]; polygon: P2[]; bbox: [number, number, number, number]; area_px: number }
export interface ExDoor { id: string; x: number; y: number; width_px: number; horiz: boolean; a: string; b: string | null }
export interface ExEquip { id: string; bbox: [number, number, number, number]; room: string; area_px: number }
export interface ExGeo {
  width_px: number; height_px: number; unit_px: number; building_bbox_px: [number, number, number, number];
  rooms: ExRoom[]; doors: ExDoor[]; equipment: ExEquip[];
  walls?: number[][]; openings?: number[][]; outline?: P2[];
  wall_polys?: { outer: P2[]; holes: P2[][] }[]; ext_doors?: { x: number; y: number; w: number; horiz: boolean }[];
  scale_guess?: { building_width_m: number; basis: string } | null; fallback?: boolean;
}
export interface EqLabel { label: string; category: string; heat: "high" | "low" | "none"; real: boolean }
export interface Extraction {
  drawing: string; geometry: ExGeo;
  labels: { rooms: Record<string, { name: string; kind: string; ceiling_m?: number | null }>; equipment: Record<string, EqLabel> };
  scale: { building_width_m?: number; basis?: string } | null; notes: string[]; merges: string[][];
  ai: { used: boolean; reason?: string | null; groups?: { rooms: string[]; name?: string; why?: string }[] };
  sample?: { name: string; file: string; prepared: string };
}

/** Model heights by category (m) — same table the 3D plant uses for drawing. */
export const ITEM_HEIGHT: Record<string, number> = {
  furnace: 2.4, oven: 2.4, boiler: 3, dryer: 2.2, reactor: 4, generator: 2.3, compressor: 1.9, machine: 2.1, chiller: 2.3,
  transformer: 2.4, centrifuge: 2, pump: 1, panel: 2.2, tank: 3.5, conveyor: 1, rack: 5, workbench: 0.95, fan: 1.4, vehicle: 3,
  furniture: 1, other: 1.6,
};

export function toPlantInput(ex: Extraction, o: {
  widthM: number; ceiling: number; name: string;
  roomName: (id: string) => string; roomKind: (id: string) => string; eq: (id: string) => EqLabel; excluded: string[];
  weather: PlantInput["weather"];
}): PlantInput {
  const g = ex.geometry;
  const [bx, by, bw] = g.building_bbox_px;
  const mpp = o.widthM / bw;
  const P = (x: number, y: number): P2 => [(x - bx) * mpp, (y - by) * mpp];
  const live = g.rooms.filter((r) => !o.excluded.includes(r.id));
  const ids = new Set(live.map((r) => r.id));
  const doors: PlantInput["doors"] = g.doors.map((d) => ({
    id: d.id, p: P(d.x, d.y), width: Math.max(0.8, Math.min(6, d.width_px * mpp)),
    a: ids.has(d.a) ? d.a : null, b: d.b && ids.has(d.b) ? d.b : null,
  })).filter((d) => d.a || d.b).map((d) => (d.a ? d : { ...d, a: d.b, b: null }));
  // exterior doorways cut into the outer ring (no room ids) — treat as doors to outside
  for (const [n, e] of (g.ext_doors ?? []).entries()) {
    const p = P(e.x, e.y);
    if (doors.some((d) => !d.b && Math.hypot(d.p[0] - p[0], d.p[1] - p[1]) < 2)) continue;
    doors.push({ id: `X${n}`, p, width: Math.max(0.8, Math.min(6, e.w * mpp)), a: null, b: null });
  }
  return {
    name: o.name,
    ceiling: o.ceiling,
    weather: o.weather,
    rooms: live.map((r) => ({ id: r.id, name: o.roomName(r.id), kind: o.roomKind(r.id), poly: r.polygon.map(([x, y]) => P(x, y)) })),
    doors: doors.map((d) => ({ ...d, a: d.a ?? null })),
    items: g.equipment.filter((e) => o.eq(e.id).real && !o.excluded.includes(e.room)).map((e) => {
      const l = o.eq(e.id);
      const [x, y, w, h] = e.bbox;
      const [x0, z0] = P(x, y), [x1, z1] = P(x + w, y + h);
      return { id: e.id, label: l.label, category: l.category, heat: l.heat, x0, z0, x1, z1, h: ITEM_HEIGHT[l.category] ?? 1.6, room: e.room };
    }),
  };
}
