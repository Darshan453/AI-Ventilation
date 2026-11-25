/**
 * Uploaded plan (scene graph) → a thermal pilot zone the 3D solver can run.
 *
 * Geometry comes from the plan (room polygon, doors, windows, vents, equipment footprints).
 * What a plan cannot say — heat output in watts, fan ratings — gets a transparent default by
 * equipment category and heat class, listed in `plan.notes` and editable in the UI.
 */
import { AIR, SOLID, SPACE } from "./solver";
import type { SceneGraph, WorldObject, WorldZone } from "../types";
import type { Box3, Fan, HeatSource, Obstacle, Opening, SensorNode, ShedSpec, Station, WallFace } from "./types";

export const MAX_CELLS = 45000;

/** Default heat by category: [convective W, radiant W] for heat class high / low. Indicative only. */
const HEAT_TABLE: Record<string, { high: [number, number]; low: [number, number] }> = {
  furnace: { high: [30000, 9000], low: [8000, 2000] },
  oven: { high: [10000, 3000], low: [4000, 1000] },
  boiler: { high: [12000, 3000], low: [4000, 1000] },
  dryer: { high: [12000, 3000], low: [3000, 0] },
  reactor: { high: [8000, 3000], low: [1500, 0] },
  generator: { high: [15000, 1000], low: [5000, 0] },
  compressor: { high: [8000, 0], low: [4000, 0] },
  machine: { high: [6000, 1000], low: [1500, 0] },
  chiller: { high: [6000, 0], low: [3000, 0] },
  transformer: { high: [4000, 0], low: [2000, 0] },
  centrifuge: { high: [3000, 0], low: [1500, 0] },
  pump: { high: [1500, 0], low: [600, 0] },
  panel: { high: [800, 0], low: [300, 0] },
  tank: { high: [3000, 500], low: [0, 0] },
};
const DEFAULT_HEAT = { high: [3000, 0] as [number, number], low: [300, 0] as [number, number] };
const FURNACE_KINDS = new Set(["furnace", "oven"]);
const FAN_CATEGORIES = new Set(["fan", "exhaust", "extract", "exhaust_fan", "blower", "ahu"]);

export interface ZoneOptions {
  ceiling?: number;
  /** Excess temperature of neighbouring rooms seen through doors, K. */
  adjacentExcess?: number;
  tMin?: number;
  tMax?: number;
  roofPeakWm2?: number;
  /** Real hourly weather to drive the zone (overrides tMin/tMax). */
  weather?: { label: string; T: number[]; SW?: number[]; wGkg: number };
  /** Per-object heat overrides (W). */
  heat?: Record<string, { convW: number; radW: number }>;
  projectId?: string;
}

type P2 = [number, number];

function inside(poly: P2[], x: number, z: number) {
  let r = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi) r = !r;
  }
  return r;
}

function distToPoly(poly: P2[], x: number, z: number) {
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[j], [bx, bz] = poly[i];
    const dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz + 1e-12)));
    best = Math.min(best, Math.hypot(x - (ax + t * dx), z - (az + t * dz)));
  }
  return best;
}

function area(poly: P2[]) {
  let a = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) a += poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1];
  return Math.abs(a) / 2;
}

export function zoneArea(z: WorldZone) { return area(z.polygon as P2[]); }

/** Size check before building (cells at 1 m). */
export function zoneCells(z: WorldZone, ceiling?: number) {
  const xs = z.polygon.map((p) => p[0]), zs = z.polygon.map((p) => p[1]);
  const nx = Math.ceil(Math.max(...xs)) - Math.floor(Math.min(...xs)) + 2;
  const nz = Math.ceil(Math.max(...zs)) - Math.floor(Math.min(...zs)) + 2;
  const ny = Math.max(3, Math.min(14, Math.round(ceiling ?? z.ceiling ?? 6)));
  return nx * ny * nz;
}

export function heatFor(o: WorldObject): { convW: number; radW: number } {
  const row = HEAT_TABLE[o.category] ?? DEFAULT_HEAT;
  const [convW, radW] = o.heat === "high" ? row.high : o.heat === "medium" ? row.high.map((v) => v / 2) as [number, number] : row.low;
  return { convW, radW };
}

export function buildZoneSpec(scene: SceneGraph, zoneId: string, opt: ZoneOptions = {}): ShedSpec {
  const zone = scene.zones.find((z) => z.id === zoneId);
  if (!zone) throw new Error(`zone ${zoneId} not found`);
  const poly = zone.polygon as P2[];
  const notes: string[] = [];
  const xs = poly.map((p) => p[0]), zs = poly.map((p) => p[1]);
  const ox = Math.floor(Math.min(...xs)) - 1, oz = Math.floor(Math.min(...zs)) - 1;
  const NX = Math.ceil(Math.max(...xs)) - ox + 1, NZ = Math.ceil(Math.max(...zs)) - oz + 1;
  const ceiling = opt.ceiling ?? zone.ceiling ?? scene.ceiling_height ?? 6;
  const NY = Math.max(3, Math.min(14, Math.round(ceiling)));
  if (NX * NY * NZ > MAX_CELLS) throw new Error(`zone is ${NX}×${NZ}×${NY} m — too large for a live pilot (max ${MAX_CELLS} cells). Pick a smaller room.`);
  const c = (i: number, j: number, k: number) => i + NX * (j + NY * k);
  const ct = new Uint8Array(NX * NY * NZ).fill(SOLID);
  const ex = new Float32Array(NX * NY * NZ);
  const local = (x: number, z: number): P2 => [x - ox, z - oz];
  const lpoly = poly.map(([x, z]) => local(x, z));

  // 1. Room interior = air.
  for (let k = 0; k < NZ; k++)
    for (let i = 0; i < NX; i++)
      if (inside(lpoly, i + 0.5, k + 0.5)) for (let j = 0; j < NY; j++) ct[c(i, j, k)] = AIR;
  let airCols = 0;
  for (let k = 0; k < NZ; k++) for (let i = 0; i < NX; i++) if (ct[c(i, 0, k)] === AIR) airCols++;
  if (!airCols) throw new Error("zone polygon contains no 1 m cells");

  // 2. Openings on the room boundary → SPACE cells (outdoors or the neighbouring room).
  type Cand = { id: string; label: string; kind: Opening["kind"]; p: P2; n: P2; width: number; sill: number; height: number; other?: string | null };
  const cands: Cand[] = [];
  for (const d of scene.doors ?? []) {
    if (distToPoly(poly, d.mid[0], d.mid[1]) > 2.5) continue;
    const other = d.zone_a === zone.id ? d.zone_b : d.zone_b === zone.id ? d.zone_a : null;
    cands.push({ id: d.id, label: d.name || "Door", kind: "door", p: d.mid, n: d.n, width: d.width, sill: 0, height: d.height || 2.1, other });
  }
  for (const w of scene.walls) {
    const dx = w.b[0] - w.a[0], dz = w.b[1] - w.a[1];
    const len = Math.hypot(dx, dz);
    if (len < 0.3) continue;
    const t: P2 = [dx / len, dz / len];
    for (const [n, o] of w.openings.entries()) {
      if (o.door_id && scene.doors?.length) continue;
      const s = o.start + o.width / 2;
      const p: P2 = [w.a[0] + t[0] * s, w.a[1] + t[1] * s];
      if (distToPoly(poly, p[0], p[1]) > 2.5) continue;
      const kind: Opening["kind"] = o.type === "window" ? "window" : o.type === "vent" ? "louvre" : "door";
      cands.push({ id: `${w.id}-o${n}`, label: o.type === "window" ? "Window" : o.type === "vent" ? "Wall vent" : "Opening", kind, p, n: [-t[1], t[0]], width: o.width, sill: o.sill ?? 0, height: o.height || 2.1 });
    }
  }
  const openings: Opening[] = [];
  const openGeom: NonNullable<ShedSpec["plan"]>["openings"] = [];
  const adj = opt.adjacentExcess ?? 1.5;
  const snap = (x: number, z: number): { q: P2; t: P2 } => {
    let best = Infinity, q: P2 = [x, z], t: P2 = [1, 0];
    for (let i = 0, j = lpoly.length - 1; i < lpoly.length; j = i++) {
      const [ax, az] = lpoly[j], [bx, bz] = lpoly[i];
      const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz) || 1;
      const tt = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (L * L)));
      const qx = ax + tt * dx, qz = az + tt * dz, dd = Math.hypot(x - qx, z - qz);
      if (dd < best) { best = dd; q = [qx, qz]; t = [dx / L, dz / L]; }
    }
    return { q, t };
  };
  const seen: P2[] = [];
  for (const cd of cands) {
    const sn = snap(...local(cd.p[0], cd.p[1]));
    const [px, pz] = sn.q;
    if (seen.some(([a, b]) => Math.hypot(a - px, b - pz) < Math.max(0.6, cd.width / 2))) continue;
    seen.push([px, pz]);
    let nx = -sn.t[1], nz = sn.t[0];
    // Orient n outward (away from the room).
    if (inside(lpoly, px + nx * 0.9, pz + nz * 0.9) && !inside(lpoly, px - nx * 0.9, pz - nz * 0.9)) { nx = -nx; nz = -nz; }
    const outX = cd.p[0] + nx * 1.6, outZ = cd.p[1] + nz * 1.6;
    const neighbour = cd.other && cd.other !== zone.id ? cd.other
      : scene.zones.find((z) => z.id !== zone.id && inside(z.polygon as P2[], outX, outZ))?.id ?? null;
    const leadsTo = neighbour ? "adjacent room" as const : "outdoors" as const;
    const excess = neighbour ? adj : 0;
    const cells = new Set<number>();
    const j0 = Math.max(0, Math.floor(cd.sill)), j1 = Math.min(NY, Math.max(j0 + 1, Math.round(cd.sill + cd.height)));
    const tx = -nz, tz = nx;
    for (let s = -cd.width / 2; s <= cd.width / 2 + 1e-6; s += 0.5) {
      for (const dd of [0.3, 0.7, 1.1, 1.5]) {
        const qx = px + tx * s + nx * dd, qz = pz + tz * s + nz * dd;
        const i = Math.floor(qx), k = Math.floor(qz);
        if (i < 0 || k < 0 || i >= NX || k >= NZ) continue;
        if (ct[c(i, j0, k)] !== SOLID) continue;
        const nbAir = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([di, dk]) => {
          const a = i + di, b = k + dk;
          return a >= 0 && b >= 0 && a < NX && b < NZ && ct[c(a, j0, b)] === AIR;
        });
        if (!nbAir) continue;
        for (let j = j0; j < j1; j++) cells.add(c(i, j, k));
        break;
      }
    }
    if (!cells.size) continue;
    for (const q of cells) { ct[q] = SPACE; ex[q] = excess; }
    openings.push({ id: cd.id, label: `${cd.label} → ${leadsTo}`, kind: cd.kind, side: "x0", a0: 0, a1: 0, b0: 0, b1: 0, cells: [...cells], leadsTo });
    openGeom.push({ id: cd.id, label: cd.label, kind: cd.kind, p: [px, pz], n: [nx, nz], width: cd.width, sill: cd.sill, height: cd.height, leadsTo });
  }
  if (!openings.length) notes.push("No doors or openings were found on this room's boundary — it is modelled as sealed unless fans are added.");

  // 3. Equipment → heat sources + solid bodies.
  const inRoom = (o: WorldObject) => inside(poly, o.position[0], o.position[2]) || distToPoly(poly, o.position[0], o.position[2]) < 0.3;
  const objects = scene.objects.filter(inRoom).filter((o) => !FAN_CATEGORIES.has(o.category));
  const sources: HeatSource[] = [];
  const obstacles: Obstacle[] = [];
  const equipment: NonNullable<ShedSpec["plan"]>["equipment"] = [];
  for (const o of objects) {
    const swap = Math.abs(Math.sin(o.rotation_y ?? 0)) > 0.7;
    const w = Math.max(0.6, swap ? o.size[2] : o.size[0]), d = Math.max(0.6, swap ? o.size[0] : o.size[2]);
    const h = Math.max(0.5, Math.min(NY - 0.5, o.size[1]));
    const [lx, lz] = local(o.position[0], o.position[2]);
    const box: Box3 = {
      x0: Math.max(1, Math.round(lx - w / 2)), x1: Math.min(NX - 1, Math.max(Math.round(lx - w / 2) + 1, Math.round(lx + w / 2))),
      y0: 0, y1: Math.max(1, Math.round(h)),
      z0: Math.max(1, Math.round(lz - d / 2)), z1: Math.min(NZ - 1, Math.max(Math.round(lz - d / 2) + 1, Math.round(lz + d / 2))),
    };
    const hv = opt.heat?.[o.id] ?? heatFor(o);
    equipment.push({ id: o.id, label: o.label, category: o.category, box, heat: o.heat, convW: hv.convW, radW: hv.radW });
    if (h >= 1.2 && w * d >= 0.8) obstacles.push({ id: `${o.id}-body`, label: o.label, box });
    if (hv.convW + hv.radW > 0) {
      sources.push({
        id: o.id, label: o.label, kind: FURNACE_KINDS.has(o.category) ? "furnace" : "machine",
        box, convW: hv.convW, radW: hv.radW,
      });
    }
  }
  if (!sources.length) notes.push("No heat-producing equipment was identified in this room — only roof gain, people and adjacent spaces drive temperatures.");

  // 4. Fans: existing ones from the plan, mounted in the nearest wall face.
  const wallFaceNear = (x: number, z: number, j: number): WallFace | null => {
    let best: WallFace | null = null, bd = Infinity;
    for (let k = 0; k < NZ; k++)
      for (let i = 0; i < NX; i++) {
        if (ct[c(i, j, k)] !== AIR) continue;
        const dist = Math.hypot(i + 0.5 - x, k + 0.5 - z);
        if (dist > bd) continue;
        const opts: [number, number, WallFace][] = [
          [i - 1, k, { axis: 0, i, j, k, out: -1 }], [i + 1, k, { axis: 0, i: i + 1, j, k, out: 1 }],
          [i, k - 1, { axis: 2, i, j, k, out: -1 }], [i, k + 1, { axis: 2, i, j, k: k + 1, out: 1 }],
        ];
        for (const [a, b, f] of opts) {
          if (a < 0 || b < 0 || a >= NX || b >= NZ || ct[c(a, j, b)] !== SOLID) continue;
          bd = dist; best = f;
        }
      }
    return best;
  };
  const extendFace = (f: WallFace, count: number): WallFace[] => {
    const out: WallFace[] = [f];
    const isWall = (g: WallFace) => {
      const [ai, aj, ak] = g.axis === 0 ? [g.out > 0 ? g.i - 1 : g.i, g.j, g.k] : [g.i, g.j, g.out > 0 ? g.k - 1 : g.k];
      const [wi, wj, wk] = g.axis === 0 ? [g.out > 0 ? g.i : g.i - 1, g.j, g.k] : [g.i, g.j, g.out > 0 ? g.k : g.k - 1];
      const okA = ai >= 0 && ak >= 0 && ai < NX && ak < NZ && aj >= 0 && aj < NY && ct[c(ai, aj, ak)] === AIR;
      const okW = wi >= 0 && wk >= 0 && wi < NX && wk < NZ && wj >= 0 && wj < NY && ct[c(wi, wj, wk)] === SOLID;
      return okA && okW;
    };
    const steps: [number, number, number][] = f.axis === 0 ? [[0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]] : [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]];
    for (const [di, dj, dk] of steps) {
      if (out.length >= count) break;
      const g: WallFace = { ...f, i: f.i + di, j: f.j + dj, k: f.k + dk };
      if (isWall(g)) out.push(g);
    }
    return out;
  };
  const fans: Fan[] = [];
  const plannedFans = [...scene.existing_ventilation, ...scene.objects.filter((o) => FAN_CATEGORIES.has(o.category))]
    .filter((o) => inside(poly, o.position[0], o.position[2]) || distToPoly(poly, o.position[0], o.position[2]) < 1.5);
  for (const o of plannedFans) {
    const [lx, lz] = local(o.position[0], o.position[2]);
    const dia = Math.max(0.5, Math.max(o.size[0], o.size[2]));
    const flow = Math.min(12, 6.25 * dia * dia);
    const j = Math.max(0, Math.min(NY - 1, Math.round(o.position[1] || NY - 2)));
    const f0 = wallFaceNear(lx, lz, j);
    if (!f0) continue;
    fans.push({
      id: o.id, label: o.label || "Exhaust fan", kind: "exhaust", mount: "wall", side: "x0", a0: 0, a1: 0, b0: 0, b1: 0,
      flow, kw: Math.round((0.13 * flow + 0.1) * 100) / 100, wallFaces: extendFace(f0, Math.max(1, Math.min(4, Math.ceil(flow / 2.5)))),
    });
  }

  // 5. Advisor: targeted high-level extracts at the hottest sources (retrofit), sized to the room
  //    heat load: Q = convective load / (ρ·cp·ΔT) with a 4 K design rise, split over ≤4 fans of ≤9 m³/s.
  const ranked = [...sources].sort((a, b) => b.convW + b.radW - (a.convW + a.radW));
  const hottest = ranked[0];
  const totalHeat = sources.reduce((a, s) => a + s.convW, 0) + area(poly) * 20;
  if (hottest) {
    const need = totalHeat / (1206 * 4);
    const n = Math.max(1, Math.min(4, Math.ceil(need / 9)));
    const flow = Math.round(Math.max(1.5, Math.min(9, need / n)) * 10) / 10;
    const used = new Set<string>();
    for (const src of ranked) {
      if (fans.filter((f) => f.proposed).length >= n) break;
      const hx = (src.box.x0 + src.box.x1) / 2, hz = (src.box.z0 + src.box.z1) / 2;
      const f0 = wallFaceNear(hx, hz, NY - 2) ?? wallFaceNear(hx, hz, NY - 1);
      if (!f0) continue;
      // keep proposed fans at least ~6 m apart along the walls
      const key = `${f0.axis}:${Math.round(f0.i / 6)}:${Math.round(f0.k / 6)}`;
      if (used.has(key)) continue;
      used.add(key);
      const idx = fans.filter((f) => f.proposed).length;
      fans.push({
        id: idx === 0 ? "adv-extract" : `adv-extract-${idx + 1}`, label: `Proposed extract near ${src.label}`, kind: "exhaust", mount: "wall", side: "x0", a0: 0, a1: 0, b0: 0, b1: 0,
        flow, kw: Math.round((0.13 * flow + 0.1) * 100) / 100, retrofit: true, proposed: true, wallFaces: extendFace(f0, Math.max(1, Math.ceil(flow / 2.5))),
      });
    }
    if (n > 1) notes.push(`Advisor: ${n} high-level extracts of ${flow} m³/s each (${(n * flow).toFixed(1)} m³/s total) to hold a ~4 K rise against ${(totalHeat / 1000).toFixed(0)} kW of convective + roof load.`);
  }
  // A fan needs a make-up path: if the room has none, add an assumed low-level louvre on the far wall.
  if (fans.length && !openings.length) {
    const fx = hottest ? (hottest.box.x0 + hottest.box.x1) / 2 : NX / 2, fz = hottest ? (hottest.box.z0 + hottest.box.z1) / 2 : NZ / 2;
    const far = wallFaceNear(NX - fx, NZ - fz, 1);
    if (far) {
      const [wi, wj, wk] = far.axis === 0 ? [far.out > 0 ? far.i : far.i - 1, far.j, far.k] : [far.i, far.j, far.out > 0 ? far.k : far.k - 1];
      const cells = [c(wi, wj, wk), c(wi, wj - 1 >= 0 ? wj - 1 : wj, wk)];
      for (const q of cells) { ct[q] = SPACE; ex[q] = 0; }
      openings.push({ id: "assumed-inlet", label: "Assumed make-up louvre → outdoors", kind: "louvre", side: "x0", a0: 0, a1: 0, b0: 0, b1: 0, cells, leadsTo: "outdoors" });
      openGeom.push({ id: "assumed-inlet", label: "Assumed make-up louvre", kind: "louvre", p: [wi + 0.5, wk + 0.5], n: far.axis === 0 ? [far.out, 0] : [0, far.out], width: 1, sill: 0, height: 2, leadsTo: "outdoors" });
      notes.push("The room had no opening, so an assumed low-level make-up louvre was added for the fans to draw from.");
    }
  }

  // 6. Worker stations next to heat sources, then sensor nodes.
  const isAir = (x: number, y: number, z: number) => {
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
    return i >= 0 && k >= 0 && j >= 0 && i < NX && k < NZ && j < NY && ct[c(i, j, k)] === AIR &&
      !obstacles.some((o) => i >= o.box.x0 && i < o.box.x1 && k >= o.box.z0 && k < o.box.z1 && j < o.box.y1);
  };
  let cx = 0, cz = 0, nAir = 0;
  for (let k = 0; k < NZ; k++) for (let i = 0; i < NX; i++) if (ct[c(i, 0, k)] === AIR) { cx += i + 0.5; cz += k + 0.5; nAir++; }
  cx /= nAir; cz /= nAir;
  const nearAir = (x: number, z: number): P2 | null => {
    for (let r = 0; r < 6; r += 0.5)
      for (let a = 0; a < 16; a++) {
        const qx = x + r * Math.cos((a * Math.PI) / 8), qz = z + r * Math.sin((a * Math.PI) / 8);
        if (isAir(qx, 1.5, qz)) return [Math.floor(qx) + 0.5, Math.floor(qz) + 0.5];
      }
    return null;
  };
  const stations: Station[] = [];
  for (const s of [...sources].sort((a, b) => b.convW + b.radW - (a.convW + a.radW)).slice(0, 6)) {
    const sx = (s.box.x0 + s.box.x1) / 2, sz = (s.box.z0 + s.box.z1) / 2;
    const dx = cx - sx, dz = cz - sz, dl = Math.hypot(dx, dz) || 1;
    const reach = Math.max(s.box.x1 - s.box.x0, s.box.z1 - s.box.z0) / 2 + 1.6;
    const p = nearAir(sx + (dx / dl) * reach, sz + (dz / dl) * reach);
    if (p && !stations.some((t) => Math.hypot(t.x - p[0], t.z - p[1]) < 1.5))
      stations.push({ id: `st-${s.id}`, label: `At ${s.label}`, x: p[0], z: p[1], work: s.kind === "furnace" || s.convW + s.radW > 10000 ? "heavy" : "moderate" });
  }
  if (!stations.length) {
    const p = nearAir(cx, cz);
    if (p) stations.push({ id: "st-centre", label: "Room centre", x: p[0], z: p[1], work: "moderate" });
  }
  const sensors: SensorNode[] = [];
  stations.slice(0, 5).forEach((st, n) => sensors.push({ id: `N${n + 1}`, label: st.label, role: "worker", x: st.x, y: 1.5, z: st.z, co2: n < 2 }));
  if (hottest) {
    const hx = (hottest.box.x0 + hottest.box.x1) / 2, hz = (hottest.box.z0 + hottest.box.z1) / 2;
    const top = nearAir(hx, hz);
    if (top) sensors.push({ id: `N${sensors.length + 1}`, label: `Ceiling over ${hottest.label}`, role: "ceiling", x: top[0], y: Math.max(2, NY - 1.2), z: top[1] });
    const side = nearAir(hx + 0.5, hz + 0.5);
    if (side) sensors.push({ id: `N${sensors.length + 1}`, label: `${hottest.label} side`, role: "heat", x: side[0], y: 1.5, z: side[1] });
  }
  for (const og of openGeom.slice(0, 2)) {
    const p = nearAir(og.p[0] - og.n[0] * 1.0, og.p[1] - og.n[1] * 1.0);
    if (p) sensors.push({ id: `N${sensors.length + 1}`, label: `${og.label} inlet`, role: "supply", x: p[0], y: Math.min(NY - 0.5, Math.max(1, og.sill + 1)), z: p[1] });
  }
  const anyFan = fans.find((f) => !f.retrofit);
  if (anyFan?.wallFaces?.[0]) {
    const f = anyFan.wallFaces[0];
    const p = nearAir(f.i + 0.5 - (f.axis === 0 ? f.out : 0), f.k + 0.5 - (f.axis === 2 ? f.out : 0));
    if (p) sensors.push({ id: `N${sensors.length + 1}`, label: `${anyFan.label}`, role: "exhaust", x: p[0], y: Math.min(NY - 0.5, f.j + 0.5), z: p[1] });
  }
  sensors.push({ id: "OUT", label: "Outdoor reference", role: "outdoor", x: -3, y: 1.8, z: NZ / 2 });

  notes.push("Heat loads are category defaults (edit them); fan ratings are estimated from the drawn size.");
  notes.push(`Doors to other rooms are modelled as connected spaces at outdoor + ${adj} K (assumption).`);

  return {
    name: `${zone.name}`,
    subtitle: "From uploaded plan — heat loads are editable defaults",
    L: NX, W: NZ, H: NY, ridge: NY + 0.8, bay: 6,
    sources, obstacles, openings, fans, stations, sensors,
    climate: opt.weather
      ? { tMin: Math.min(...opt.weather.T), tMax: Math.max(...opt.weather.T), wGkg: opt.weather.wGkg, roofPeakWm2: opt.roofPeakWm2 ?? 35, hourly: { label: opt.weather.label, T: opt.weather.T, SW: opt.weather.SW } }
      : { tMin: opt.tMin ?? 26, tMax: opt.tMax ?? 37, wGkg: 16, roofPeakWm2: opt.roofPeakWm2 ?? 35 },
    grid: { cellType: ct, spaceExcess: ex },
    plan: { projectId: opt.projectId, zoneId: zone.id, origin: { x: ox, z: oz }, polygon: lpoly, openings: openGeom, equipment, notes },
  };
}
