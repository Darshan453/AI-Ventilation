/**
 * Whole uploaded plant → one 3D heat-and-airflow domain (1 m grid), plus the advisor's recommendations.
 *
 * The rooms traced by computer vision are rasterised together: room interiors are air, a one-cell
 * partition is placed wherever two rooms meet, doorways between rooms are carved through those
 * partitions (so air and heat move room to room), and doors in the outer wall open to outdoors.
 * Equipment becomes heat sources and solid bodies. Everything a drawing cannot say — watts, fan
 * ratings — is a stated category default (see fromScene.HEAT_TABLE), listed in `plant.notes`.
 *
 * Coordinates: plant metres with the origin at the building's top-left (the same frame the 3D plant
 * view draws in). The grid origin is `plant.origin`; grid cell (i, k) covers x ∈ [ox+i, ox+i+1).
 */
import { AIR, SOLID, SPACE } from "./solver";
import { heatFor } from "./fromScene";
import type { Fan, HeatSource, Obstacle, Opening, SensorNode, ShedSpec, Station, WallFace } from "./types";
import type { WorldObject } from "../types";

type P2 = [number, number];

export const MAX_PLANT_CELLS = 150000;

export interface PlantRoom { id: string; name: string; kind: string; poly: P2[] }
export interface PlantDoor { id: string; p: P2; width: number; a: string | null; b: string | null }
export interface PlantItem {
  id: string; label: string; category: string; heat: "high" | "low" | "none";
  x0: number; z0: number; x1: number; z1: number; h: number; room: string;
}
export interface PlantInput {
  name: string;
  rooms: PlantRoom[];
  doors: PlantDoor[];
  items: PlantItem[];
  ceiling: number;
  weather: { label: string; T: number[]; SW?: number[]; wGkg: number };
}

export type RecKind = "extract" | "louvre" | "shield" | "vfd";
export interface Rec {
  id: string;
  kind: RecKind;
  room: string | null;
  title: string;
  why: string;
  cost: string;
  /** ₹ thousands, indicative range */
  costK: [number, number];
  fans: string[];
  openings: string[];
  /** where to draw it, plant metres */
  at: P2 | null;
}

export interface RoomInfo { id: string; name: string; kind: string; area: number; airCols: number }

export interface PlantMeta {
  origin: { x: number; z: number };
  /** per grid column (NX*NZ): room index into `rooms`, −1 = wall / outside */
  roomOf: Int16Array;
  rooms: RoomInfo[];
  recs: Rec[];
  /** openings that only exist once a recommendation is applied (start closed) */
  proposedOpenings: string[];
  /** worker sensor index → room index */
  sensorRoom: number[];
  notes: string[];
}

export type PlantSpec = ShedSpec & { plant: PlantMeta };

const SHIELD_CATS = new Set(["furnace", "oven", "boiler", "dryer"]);
const NO_HEAT = new Set(["rack", "furniture", "workbench", "conveyor", "tank", "vehicle", "other", "fixture"]);
const FAN_CATS = new Set(["fan", "exhaust", "extract", "blower", "ahu"]);
const OCCUPIED_KINDS = new Set(["production", "process", "utility", "logistics", "lab", "storage", "other"]);

function inside(poly: P2[], x: number, z: number) {
  let r = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi) r = !r;
  }
  return r;
}
const areaOf = (p: P2[]) => Math.abs(p.reduce((a, [x, z], i) => { const [x2, z2] = p[(i + 1) % p.length]; return a + x * z2 - x2 * z; }, 0)) / 2;
const k = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}k`;

export function plantCells(inp: Pick<PlantInput, "rooms" | "ceiling">) {
  const xs = inp.rooms.flatMap((r) => r.poly.map((p) => p[0])), zs = inp.rooms.flatMap((r) => r.poly.map((p) => p[1]));
  if (!xs.length) return 0;
  const NX = Math.ceil(Math.max(...xs)) - Math.floor(Math.min(...xs)) + 3;
  const NZ = Math.ceil(Math.max(...zs)) - Math.floor(Math.min(...zs)) + 3;
  return NX * NZ * Math.max(3, Math.min(12, Math.round(inp.ceiling)));
}

export function buildPlantSpec(inp: PlantInput): PlantSpec {
  const notes: string[] = [];
  const rooms = inp.rooms.filter((r) => r.poly.length >= 3);
  if (!rooms.length) throw new Error("No rooms to simulate.");
  const xs = rooms.flatMap((r) => r.poly.map((p) => p[0])), zs = rooms.flatMap((r) => r.poly.map((p) => p[1]));
  const ox = Math.floor(Math.min(...xs)) - 1, oz = Math.floor(Math.min(...zs)) - 1;
  const NX = Math.ceil(Math.max(...xs)) - ox + 2, NZ = Math.ceil(Math.max(...zs)) - oz + 2;
  const NY = Math.max(3, Math.min(12, Math.round(inp.ceiling)));
  if (NX * NY * NZ > MAX_PLANT_CELLS)
    throw new Error(`The plant is ${NX}×${NZ} m × ${NY} m high — ${(NX * NY * NZ).toLocaleString()} cells, above the ${MAX_PLANT_CELLS.toLocaleString()}-cell live limit. Check the building width, or lower the ceiling.`);
  const col = (i: number, kk: number) => i + NX * kk;
  const c = (i: number, j: number, kk: number) => i + NX * (j + NY * kk);
  const lp = rooms.map((r) => r.poly.map(([x, z]) => [x - ox, z - oz] as P2));

  // 1. which room each 1 m column belongs to (cell centre in polygon)
  const roomOf = new Int16Array(NX * NZ).fill(-1);
  lp.forEach((poly, ri) => {
    const bx0 = Math.max(0, Math.floor(Math.min(...poly.map((p) => p[0])))), bx1 = Math.min(NX - 1, Math.ceil(Math.max(...poly.map((p) => p[0]))));
    const bz0 = Math.max(0, Math.floor(Math.min(...poly.map((p) => p[1])))), bz1 = Math.min(NZ - 1, Math.ceil(Math.max(...poly.map((p) => p[1]))));
    for (let kk = bz0; kk <= bz1; kk++) for (let i = bx0; i <= bx1; i++)
      if (roomOf[col(i, kk)] < 0 && inside(poly, i + 0.5, kk + 0.5)) roomOf[col(i, kk)] = ri;
  });
  const colsOf = new Int32Array(rooms.length);
  for (const r of roomOf) if (r >= 0) colsOf[r]++;

  // 2. one-cell partitions where two rooms touch (the larger room gives up the strip)
  const wall = new Uint8Array(NX * NZ);
  for (let kk = 0; kk < NZ; kk++) for (let i = 0; i < NX; i++) {
    const a = roomOf[col(i, kk)];
    if (a < 0) continue;
    for (const [di, dk] of [[1, 0], [0, 1]]) {
      const i2 = i + di, k2 = kk + dk;
      if (i2 >= NX || k2 >= NZ) continue;
      const b = roomOf[col(i2, k2)];
      if (b < 0 || b === a || wall[col(i, kk)] || wall[col(i2, k2)]) continue;
      if (colsOf[a] >= colsOf[b]) wall[col(i, kk)] = 1; else wall[col(i2, k2)] = 1;
    }
  }
  const ct = new Uint8Array(NX * NY * NZ).fill(SOLID);
  const ex = new Float32Array(NX * NY * NZ);
  const air = (i: number, kk: number) => i >= 0 && kk >= 0 && i < NX && kk < NZ && ct[c(i, 0, kk)] === AIR;
  for (let kk = 0; kk < NZ; kk++) for (let i = 0; i < NX; i++)
    if (roomOf[col(i, kk)] >= 0 && !wall[col(i, kk)]) for (let j = 0; j < NY; j++) ct[c(i, j, kk)] = AIR;
  const airCols = new Int32Array(rooms.length);
  for (let q = 0; q < NX * NZ; q++) if (roomOf[q] >= 0 && !wall[q]) airCols[roomOf[q]]++;
  const roomIdx = new Map(rooms.map((r, i) => [r.id, i]));

  // 3. doorways between rooms: carve the partition run between two air cells, up to door height
  let links = 0;
  const carveAt = (px: number, pz: number, half: number, hDoor: number) => {
    let n = 0;
    const R = Math.ceil(half + 1);
    for (let kk = Math.floor(pz) - R; kk <= Math.floor(pz) + R; kk++)
      for (let i = Math.floor(px) - R; i <= Math.floor(px) + R; i++) {
        if (i < 0 || kk < 0 || i >= NX || kk >= NZ || ct[c(i, 0, kk)] !== SOLID) continue;
        if (Math.hypot(i + 0.5 - px, kk + 0.5 - pz) > half + 0.75) continue;
        for (const [di, dk] of [[1, 0], [0, 1]]) {
          // find air on both sides within 2 cells along this axis
          let lo = 0, hi = 0;
          for (let s = 1; s <= 2 && !lo; s++) if (air(i - di * s, kk - dk * s)) lo = s;
          for (let s = 1; s <= 2 && !hi; s++) if (air(i + di * s, kk + dk * s)) hi = s;
          if (!lo || !hi) continue;
          const ra = roomOf[col(i - di * lo, kk - dk * lo)], rb = roomOf[col(i + di * hi, kk + dk * hi)];
          if (ra === rb) continue;
          for (let s = -lo + 1; s <= hi - 1; s++) {
            const a = i + di * s, b = kk + dk * s;
            for (let j = 0; j < hDoor; j++) if (ct[c(a, j, b)] === SOLID) { ct[c(a, j, b)] = AIR; n++; }
          }
        }
      }
    return n;
  };
  for (const d of inp.doors) {
    if (!d.a || !d.b || !roomIdx.has(d.a) || !roomIdx.has(d.b)) continue;
    const h = Math.min(NY - 1, d.width > 2.5 ? 4 : 2);
    if (carveAt(d.p[0] - ox, d.p[1] - oz, Math.max(0.5, d.width / 2), h) > 0) links++;
  }

  // 4. doors in the outer wall → openings to outdoors (SPACE cells at outdoor temperature)
  const openings: Opening[] = [];
  const outside = (i: number, kk: number) => i < 0 || kk < 0 || i >= NX || kk >= NZ || roomOf[col(i, kk)] < 0;
  const openTo = (id: string, label: string, kind: Opening["kind"], px: number, pz: number, half: number, j0: number, j1: number, closedStart = false) => {
    const cells = new Set<number>();
    const R = Math.ceil(half + 1.5);
    for (let kk = Math.floor(pz) - R; kk <= Math.floor(pz) + R; kk++)
      for (let i = Math.floor(px) - R; i <= Math.floor(px) + R; i++) {
        if (i < 0 || kk < 0 || i >= NX || kk >= NZ || ct[c(i, j0, kk)] !== SOLID) continue;
        if (Math.hypot(i + 0.5 - px, kk + 0.5 - pz) > half + 1.1) continue;
        const nb: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        if (!nb.some(([di, dk]) => air(i + di, kk + dk))) continue;
        // must face the outside: the cell on the far side is not a room
        if (!nb.some(([di, dk]) => air(i - di, kk - dk) === false && air(i + di, kk + dk) && outside(i - di, kk - dk))) continue;
        for (let j = j0; j < j1; j++) cells.add(c(i, j, kk));
      }
    if (!cells.size) return null;
    for (const q of cells) { ct[q] = SPACE; ex[q] = 0; }
    const o: Opening = { id, label, kind, side: "x0", a0: 0, a1: 0, b0: 0, b1: 0, cells: [...cells], leadsTo: "outdoors" };
    openings.push(o);
    void closedStart;
    return o;
  };
  const extDoors = inp.doors.filter((d) => !d.b).sort((a, b) => b.width - a.width).slice(0, 40);
  const outdoorRooms = new Set<number>();
  for (const d of extDoors) {
    const h = Math.min(NY - 1, d.width > 2.5 ? 4 : 2);
    const o = openTo(d.id, d.width > 2.5 ? "Dock / shutter door" : "Door to outside", "door", d.p[0] - ox, d.p[1] - oz, Math.max(0.5, d.width / 2), 0, h);
    if (o) {
      const ri = d.a ? roomIdx.get(d.a) : undefined;
      if (ri !== undefined) outdoorRooms.add(ri);
    }
  }
  if (!openings.length) notes.push("No doors to outside were found on the outer wall — the building is modelled as sealed except for the fans.");
  notes.push(`${links} doorways connect rooms; ${openings.length} doors open to outdoors.`);

  // 5. equipment → heat sources + solid bodies; drawn fans → existing exhaust fans
  const sources: HeatSource[] = [];
  const obstacles: Obstacle[] = [];
  const srcRoom = new Map<string, number>();
  const existingFanItems: PlantItem[] = [];
  for (const it of inp.items) {
    if (FAN_CATS.has(it.category)) { existingFanItems.push(it); continue; }
    const x0 = Math.max(1, Math.round(it.x0 - ox)), x1 = Math.min(NX - 1, Math.max(Math.round(it.x0 - ox) + 1, Math.round(it.x1 - ox)));
    const z0 = Math.max(1, Math.round(it.z0 - oz)), z1 = Math.min(NZ - 1, Math.max(Math.round(it.z0 - oz) + 1, Math.round(it.z1 - oz)));
    const h = Math.max(0.5, Math.min(NY - 1, it.h));
    const box = { x0, x1, y0: 0, y1: Math.max(1, Math.round(h)), z0, z1 };
    const w = x1 - x0, d = z1 - z0;
    if (h >= 1.2 && w * d >= 1 && w * d <= 400) obstacles.push({ id: `${it.id}-body`, label: it.label, box });
    if (it.heat === "none" || NO_HEAT.has(it.category)) continue;
    const hv = heatFor({ category: it.category, heat: it.heat === "high" ? "high" : "low" } as WorldObject);
    if (hv.convW + hv.radW <= 0) continue;
    sources.push({ id: it.id, label: it.label, kind: SHIELD_CATS.has(it.category) ? "furnace" : "machine", box, convW: hv.convW, radW: hv.radW });
    const ri = roomIdx.get(it.room);
    if (ri !== undefined) srcRoom.set(it.id, ri);
  }

  const wallFace = (x: number, z: number, j: number, wantOutside: boolean): WallFace | null => {
    let best: WallFace | null = null, bd = Infinity;
    const r0 = Math.max(0, Math.floor(z) - 25), r1 = Math.min(NZ - 1, Math.floor(z) + 25);
    const q0 = Math.max(0, Math.floor(x) - 25), q1 = Math.min(NX - 1, Math.floor(x) + 25);
    for (let kk = r0; kk <= r1; kk++) for (let i = q0; i <= q1; i++) {
      if (ct[c(i, j, kk)] !== AIR) continue;
      const dist = Math.hypot(i + 0.5 - x, kk + 0.5 - z);
      if (dist >= bd) continue;
      const opts: [number, number, WallFace][] = [
        [i - 1, kk, { axis: 0, i, j, k: kk, out: -1 }], [i + 1, kk, { axis: 0, i: i + 1, j, k: kk, out: 1 }],
        [i, kk - 1, { axis: 2, i, j, k: kk, out: -1 }], [i, kk + 1, { axis: 2, i, j, k: kk + 1, out: 1 }],
      ];
      for (const [a, b, f] of opts) {
        if (a < 0 || b < 0 || a >= NX || b >= NZ || ct[c(a, j, b)] !== SOLID) continue;
        if (wantOutside && !outside(a + (a - i), b + (b - kk)) && !outside(a, b)) continue;
        bd = dist; best = f;
      }
    }
    return best;
  };

  const fans: Fan[] = [];
  for (const it of existingFanItems) {
    const cx = (it.x0 + it.x1) / 2 - ox, cz = (it.z0 + it.z1) / 2 - oz;
    const dia = Math.max(0.5, Math.max(it.x1 - it.x0, it.z1 - it.z0));
    const flow = Math.min(10, 6.25 * dia * dia);
    const f0 = wallFace(cx, cz, Math.max(1, NY - 2), true) ?? wallFace(cx, cz, Math.max(1, NY - 2), false);
    if (!f0) continue;
    fans.push({ id: it.id, label: it.label || "Exhaust fan", kind: "exhaust", mount: "wall", side: "x0", a0: 0, a1: 0, b0: 0, b1: 0,
      flow, kw: Math.round((0.13 * flow + 0.1) * 100) / 100, wallFaces: [f0] });
  }

  // 6. recommendations, room by room
  const recs: Rec[] = [];
  const proposedOpenings: string[] = [];
  const byRoom = new Map<number, HeatSource[]>();
  for (const s of sources) { const ri = srcRoom.get(s.id); if (ri === undefined) continue; (byRoom.get(ri) ?? byRoom.set(ri, []).get(ri)!).push(s); }
  const roomArea = rooms.map((r) => areaOf(r.poly));
  const ranked = [...byRoom.entries()].map(([ri, ss]) => ({ ri, ss, load: ss.reduce((a, s) => a + s.convW, 0) }))
    .filter((r) => r.load >= 4000).sort((a, b) => b.load - a.load);
  const topAir = (i: number, kk: number) => i >= 0 && kk >= 0 && i < NX && kk < NZ && ct[c(i, NY - 1, kk)] === AIR;
  const usedRoof = new Uint8Array(NX * NZ);
  for (const { ri, ss, load } of ranked.slice(0, 6)) {
    const room = rooms[ri];
    const need = (load + roomArea[ri] * 20) / (1206 * 4); // m³/s to hold ~4 K rise
    const n = Math.max(1, Math.min(3, Math.ceil(need / 8)));
    const flow = Math.round(Math.max(1.5, Math.min(8, need / n)) * 10) / 10;
    const side = Math.max(1, Math.ceil(Math.sqrt(Math.ceil(flow / 2.5))));
    const ids: string[] = [];
    let at: P2 | null = null;
    for (const s of [...ss].sort((a, b) => b.convW - a.convW)) {
      if (ids.length >= n) break;
      const cx = Math.round((s.box.x0 + s.box.x1) / 2), cz = Math.round((s.box.z0 + s.box.z1) / 2);
      // nearest roof patch of side×side air columns, not overlapping another proposed fan
      let best: [number, number] | null = null, bd = Infinity;
      for (let dz = -6; dz <= 6; dz++) for (let dx = -6; dx <= 6; dx++) {
        const a = cx + dx, b = cz + dz;
        let ok = true;
        for (let q = 0; q < side && ok; q++) for (let r = 0; r < side && ok; r++) if (!topAir(a + q, b + r) || usedRoof[col(a + q, b + r)] || roomOf[col(a + q, b + r)] !== ri) ok = false;
        if (!ok) continue;
        const dd = dx * dx + dz * dz;
        if (dd < bd) { bd = dd; best = [a, b]; }
      }
      if (!best) continue;
      for (let q = -2; q < side + 2; q++) for (let r = -2; r < side + 2; r++) { const a = best[0] + q, b = best[1] + r; if (a >= 0 && b >= 0 && a < NX && b < NZ) usedRoof[col(a, b)] = 1; }
      const id = `rx-${room.id}-${ids.length + 1}`;
      fans.push({ id, label: `Roof extract over ${s.label}`, kind: "exhaust", mount: "roof", side: "roof",
        a0: best[0], a1: best[0] + side, b0: best[1], b1: best[1] + side,
        flow, kw: Math.round((0.13 * flow + 0.1) * 100) / 100, retrofit: true, proposed: true });
      ids.push(id);
      if (!at) at = [best[0] + side / 2 + ox, best[1] + side / 2 + oz];
    }
    if (!ids.length) continue;
    const lo = 45 * ids.length, hi = 80 * ids.length;
    recs.push({
      id: `rec-x-${room.id}`, kind: "extract", room: room.id,
      title: `${ids.length} roof extract fan${ids.length > 1 ? "s" : ""} · ${room.name}`,
      why: `Takes ${(load / 1000).toFixed(0)} kW of machine heat out at the roof, right above the sources, before it spreads to the work area (${(ids.length * flow).toFixed(1)} m³/s in total).`,
      cost: `≈ ${k(lo)}–${k(hi)} installed`, costK: [lo, hi], fans: ids, openings: [], at,
    });
    // make-up air: a fan needs somewhere for replacement air to come in
    if (!outdoorRooms.has(ri)) {
      let best: [number, number] | null = null, bd = Infinity;
      const [fx, fz] = at ? [at[0] - ox, at[1] - oz] : [NX / 2, NZ / 2];
      for (let kk = 0; kk < NZ; kk++) for (let i = 0; i < NX; i++) {
        if (roomOf[col(i, kk)] !== ri || ct[c(i, 0, kk)] !== AIR) continue;
        const nb: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        if (!nb.some(([di, dk]) => outside(i + di, kk + dk) && outside(i + 2 * di, kk + 2 * dk))) continue;
        const dd = -Math.hypot(i - fx, kk - fz); // farthest from the extract
        if (dd < bd) { bd = dd; best = [i, kk]; }
      }
      if (best) {
        const lid = `louvre-${room.id}`;
        const o = openTo(lid, `Proposed make-up louvre · ${room.name}`, "louvre", best[0] + 0.5, best[1] + 0.5, 1, 0, Math.min(3, NY - 1));
        if (o) {
          proposedOpenings.push(lid);
          recs.push({ id: `rec-l-${room.id}`, kind: "louvre", room: room.id, title: `Low-level make-up louvre · ${room.name}`,
            why: "This room has no door to outside; cool replacement air has to come in low, where the workers are, for the roof extract to work.",
            cost: `≈ ${k(15)}–${k(35)}`, costK: [15, 35], fans: [], openings: [lid], at: [best[0] + 0.5 + ox, best[1] + 0.5 + oz] });
        }
      }
    }
  }
  const shieldable = sources.filter((s) => s.kind === "furnace" && s.radW > 0);
  if (shieldable.length) {
    const lo = 15 * shieldable.length, hi = 30 * shieldable.length;
    const s0 = shieldable[0];
    recs.push({ id: "rec-shields", kind: "shield", room: null, title: `Radiant heat shields at ${shieldable.length} hot source${shieldable.length > 1 ? "s" : ""}`,
      why: `Boilers, dryers and ovens radiate heat straight onto people nearby — moving air cannot stop that, a reflective shield can (${shieldable.map((s) => s.label).slice(0, 3).join(", ")}${shieldable.length > 3 ? "…" : ""}).`,
      cost: `≈ ${k(lo)}–${k(hi)}`, costK: [lo, hi], fans: [], openings: [], at: [(s0.box.x0 + s0.box.x1) / 2 + ox, (s0.box.z0 + s0.box.z1) / 2 + oz] });
  }
  const existing = fans.filter((f) => !f.proposed);
  if (existing.length) {
    recs.push({ id: "rec-vfd", kind: "vfd", room: null, title: `Temperature-triggered speed control on ${existing.length} existing fan${existing.length > 1 ? "s" : ""}`,
      why: "With heat taken out at the source, the existing fans can run slower; fan power falls with the cube of speed (60% speed ≈ 22% power).",
      cost: `≈ ${k(12 * existing.length)}–${k(20 * existing.length)} (VFDs)`, costK: [12 * existing.length, 20 * existing.length], fans: existing.map((f) => f.id), openings: [], at: null });
  }

  // 7. workstations next to the hottest equipment, plus one per occupied room without one
  const isAir1 = (x: number, z: number) => {
    const i = Math.floor(x), kk = Math.floor(z);
    return i >= 0 && kk >= 0 && i < NX && kk < NZ && ct[c(i, 1, kk)] === AIR &&
      !obstacles.some((o) => i >= o.box.x0 && i < o.box.x1 && kk >= o.box.z0 && kk < o.box.z1);
  };
  const nearAir = (x: number, z: number): P2 | null => {
    for (let r = 0; r < 6; r += 0.5) for (let a = 0; a < 16; a++) {
      const qx = x + r * Math.cos((a * Math.PI) / 8), qz = z + r * Math.sin((a * Math.PI) / 8);
      if (isAir1(qx, qz)) return [Math.floor(qx) + 0.5, Math.floor(qz) + 0.5];
    }
    return null;
  };
  const stations: Station[] = [];
  const stationRoom: number[] = [];
  for (const s of [...sources].sort((a, b) => b.convW + b.radW - (a.convW + a.radW)).slice(0, 10)) {
    const ri = srcRoom.get(s.id);
    const sx = (s.box.x0 + s.box.x1) / 2, sz = (s.box.z0 + s.box.z1) / 2;
    const reach = Math.max(s.box.x1 - s.box.x0, s.box.z1 - s.box.z0) / 2 + 1.5;
    const p = nearAir(sx, sz + reach) ?? nearAir(sx + reach, sz) ?? nearAir(sx, sz);
    if (!p || stations.some((t) => Math.hypot(t.x - p[0], t.z - p[1]) < 2.5)) continue;
    stations.push({ id: `st-${s.id}`, label: s.label, x: p[0], z: p[1], work: s.kind === "furnace" || s.convW + s.radW > 10000 ? "heavy" : "moderate" });
    stationRoom.push(ri ?? roomOf[col(Math.floor(p[0]), Math.floor(p[1]))]);
  }
  rooms.forEach((r, ri) => {
    if (stations.length >= 14 || stationRoom.includes(ri) || !OCCUPIED_KINDS.has(r.kind) || airCols[ri] < 40) return;
    let cx = 0, cz = 0, n = 0;
    for (let kk = 0; kk < NZ; kk++) for (let i = 0; i < NX; i++) if (roomOf[col(i, kk)] === ri && ct[c(i, 1, kk)] === AIR) { cx += i + 0.5; cz += kk + 0.5; n++; }
    const p = n ? nearAir(cx / n, cz / n) : null;
    if (!p || roomOf[col(Math.floor(p[0]), Math.floor(p[1]))] !== ri) return;
    stations.push({ id: `st-${r.id}`, label: r.name, x: p[0], z: p[1], work: "moderate" });
    stationRoom.push(ri);
  });
  const sensors: SensorNode[] = stations.map((st, n) => ({ id: `W${n + 1}`, label: st.label, role: "worker", x: st.x, y: 1.5, z: st.z, co2: n < 3 }));
  sensors.push({ id: "OUT", label: "Outdoor reference", role: "outdoor", x: -3, y: 1.8, z: NZ / 2 });

  notes.push("Heat loads are typical values for each equipment type (the drawing does not give watts). Fan ratings are sized by the advisor.");
  notes.push("Partitions are one 1 m cell thick; thin walls on the drawing become 1 m in the model.");

  const w = inp.weather;
  return {
    name: inp.name,
    subtitle: "Whole plant · from the uploaded drawing",
    L: NX, W: NZ, H: NY, ridge: NY + 0.8, bay: 6,
    sources, obstacles, openings, fans, stations, sensors,
    climate: { tMin: Math.min(...w.T), tMax: Math.max(...w.T), wGkg: w.wGkg, roofPeakWm2: 35, hourly: { label: w.label, T: w.T, SW: w.SW } },
    grid: { cellType: ct, spaceExcess: ex },
    plant: {
      origin: { x: ox, z: oz }, roomOf: (() => { const ro = new Int16Array(roomOf); for (let q = 0; q < ro.length; q++) if (wall[q]) ro[q] = -1; return ro; })(),
      rooms: rooms.map((r, i) => ({ id: r.id, name: r.name, kind: r.kind, area: roomArea[i], airCols: airCols[i] })),
      recs, proposedOpenings, sensorRoom: stationRoom, notes,
    },
  };
}

/** Per-room air temperature at worker height (1–2 m layer) from a snapshot, as excess over outdoor. */
export function roomHeat(spec: PlantSpec, T: Float32Array, tOut: number, hotK = 2) {
  const { L: NX, H: NY, W: NZ } = spec;
  const { roomOf, rooms } = spec.plant;
  const sum = new Float64Array(rooms.length), max = new Float64Array(rooms.length).fill(-Infinity), n = new Int32Array(rooms.length), hot = new Int32Array(rooms.length);
  const ct = spec.grid!.cellType;
  for (let kk = 0; kk < NZ; kk++) for (let i = 0; i < NX; i++) {
    const r = roomOf[i + NX * kk];
    if (r < 0) continue;
    const q = i + NX * (1 + NY * kk);
    if (ct[q] !== AIR) continue;
    const e = T[q] - tOut;
    sum[r] += e; n[r]++; if (e > max[r]) max[r] = e; if (e >= hotK) hot[r]++;
  }
  return rooms.map((r, i) => ({ ...r, excess: n[i] ? sum[i] / n[i] : NaN, peak: n[i] ? max[i] : NaN, hotPct: n[i] ? (100 * hot[i]) / n[i] : 0, cells: n[i] }));
}
