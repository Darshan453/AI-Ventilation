import type { VentFlow, WorldWall, WorldZone, Vec2 } from "./types";
import { distanceToObstacle, solveFlow, type FlowDevice, type FlowObstacle, type SolvedFlow } from "./flow";

/** Below this the air reads as still: fumes and heat stay where they are. */
export const STAGNANT_MS = 0.25;
export const THRESHOLDS = [0.15, 0.25, 0.4];

export interface ZoneStat {
  id: string;
  name: string;
  areaM2: number;
  deadM2: number;
  deadShare: number;
  worst: { x: number; z: number; speed: number };
  deadCentre: { x: number; z: number } | null;
}

function inside(poly: Vec2[], x: number, z: number): boolean {
  let ok = false;
  let j = poly.length - 1;
  for (let i = 0; i < poly.length; i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi || 1e-9) + xi) {
      ok = !ok;
    }
    j = i;
  }
  return ok;
}

/** Each grid cell's room index, computed once per solve instead of per candidate. */
function zoneIndex(solved: SolvedFlow, zones: WorldZone[]): Int16Array {
  const dx = (solved.max_x - solved.min_x) / (solved.nx - 1);
  const dz = (solved.max_z - solved.min_z) / (solved.nz - 1);
  const idx = new Int16Array(solved.nx * solved.nz).fill(-1);
  for (let z = 0; z < zones.length; z++) {
    const poly = zones[z].polygon ?? [];
    if (poly.length < 3) continue;
    for (let iz = 0; iz < solved.nz; iz++) {
      const pz = solved.min_z + iz * dz;
      for (let ix = 0; ix < solved.nx; ix++) {
        if (solved.solid[iz][ix]) continue;
        const px = solved.min_x + ix * dx;
        if (inside(poly, px, pz)) idx[iz * solved.nx + ix] = z;
      }
    }
  }
  return idx;
}

interface Tally {
  cells: number[];
  dead: number[];
  deadX: number[];
  deadZ: number[];
  worst: number[];
  worstX: number[];
  worstZ: number[];
  floorCells: number;
  floorDead: number;
}

function tally(solved: SolvedFlow, idx: Int16Array, zones: WorldZone[], threshold: number): Tally {
  const n = zones.length;
  const t: Tally = {
    cells: new Array(n).fill(0),
    dead: new Array(n).fill(0),
    deadX: new Array(n).fill(0),
    deadZ: new Array(n).fill(0),
    worst: new Array(n).fill(Infinity),
    worstX: new Array(n).fill(0),
    worstZ: new Array(n).fill(0),
    floorCells: 0,
    floorDead: 0,
  };
  const dx = (solved.max_x - solved.min_x) / (solved.nx - 1);
  const dz = (solved.max_z - solved.min_z) / (solved.nz - 1);
  for (let iz = 0; iz < solved.nz; iz++) {
    const z = solved.min_z + iz * dz;
    for (let ix = 0; ix < solved.nx; ix++) {
      if (solved.solid[iz][ix]) continue;
      const x = solved.min_x + ix * dx;
      const speed = solved.speed[iz][ix];
      // A dropped rack's shadow counts as still air: nothing flows in it.
      const dead = speed < threshold || solved.blocked[iz][ix];
      t.floorCells++;
      if (dead) t.floorDead++;
      const zi = idx[iz * solved.nx + ix];
      if (zi < 0) continue;
      t.cells[zi]++;
      if (speed < t.worst[zi]) {
        t.worst[zi] = speed;
        t.worstX[zi] = x;
        t.worstZ[zi] = z;
      }
      if (dead) {
        t.dead[zi]++;
        t.deadX[zi] += x;
        t.deadZ[zi] += z;
      }
    }
  }
  return t;
}

function statFrom(t: Tally, zones: WorldZone[], i: number, cellArea: number): ZoneStat | null {
  if (!t.cells[i]) return null;
  const zone = zones[i];
  return {
    id: zone.id,
    name: zone.name,
    areaM2: t.cells[i] * cellArea,
    deadM2: t.dead[i] * cellArea,
    deadShare: t.dead[i] / t.cells[i],
    worst: {
      x: t.worstX[i],
      z: t.worstZ[i],
      speed: Number.isFinite(t.worst[i]) ? t.worst[i] : 0,
    },
    deadCentre: t.dead[i] ? { x: t.deadX[i] / t.dead[i], z: t.deadZ[i] / t.dead[i] } : null,
  };
}

export function zoneStats(
  solved: SolvedFlow,
  zones: WorldZone[],
  threshold: number = STAGNANT_MS,
): ZoneStat[] {
  const dx = (solved.max_x - solved.min_x) / (solved.nx - 1);
  const dz = (solved.max_z - solved.min_z) / (solved.nz - 1);
  const t = tally(solved, zoneIndex(solved, zones), zones, threshold);
  const stats: ZoneStat[] = [];
  for (let i = 0; i < zones.length; i++) {
    const stat = statFrom(t, zones, i, dx * dz);
    if (stat) stats.push(stat);
  }
  return stats;
}

/** Room under a point, for readings taken where the walker stands. */
export function zoneAtPoint(zones: WorldZone[], x: number, z: number): WorldZone | null {
  for (const zone of zones) {
    if (zone.polygon?.length >= 3 && inside(zone.polygon, x, z)) return zone;
  }
  return null;
}

export function floorShare(stats: ZoneStat[]): number {
  const area = stats.reduce((sum, s) => sum + s.areaM2, 0);
  const dead = stats.reduce((sum, s) => sum + s.deadM2, 0);
  return area ? dead / area : 0;
}

export interface Fix {
  device: FlowDevice;
  before: ZoneStat;
  after: ZoneStat;
  floorBefore: number;
  floorAfter: number;
  evaluated: number;
}

const RINGS = [1.5, 2.4, 3.4, 4.6];
const ANGLES = 8;
const MIN_GAIN = 0.02;

/**
 * Try a fan or an extract on a ring around the still air, re-solve each time,
 * and keep the placement that clears the most of it. Deterministic: same field
 * in, same suggestion out.
 */
export function suggestFix(input: {
  flow: VentFlow;
  obstacles: FlowObstacle[];
  walls: WorldWall[];
  devices: FlowDevice[];
  zones: WorldZone[];
  focusId: string;
  threshold?: number;
}): Fix | null {
  const { flow, obstacles, walls, devices, zones, focusId } = input;
  const threshold = input.threshold ?? STAGNANT_MS;
  const base = solveFlow(flow, obstacles, walls, devices);
  const idx = zoneIndex(base, zones);
  const cellArea =
    ((base.max_x - base.min_x) / (base.nx - 1)) * ((base.max_z - base.min_z) / (base.nz - 1));
  const focusSlot = zones.findIndex((z) => z.id === focusId);
  if (focusSlot < 0) return null;
  const baseTally = tally(base, idx, zones, threshold);
  const before = statFrom(baseTally, zones, focusSlot, cellArea);
  if (!before) return null;
  const zone = zones[focusSlot];
  const target = before.deadCentre ?? before.worst;
  const floorBefore = baseTally.floorCells ? baseTally.floorDead / baseTally.floorCells : 0;

  const spots: Array<{ x: number; z: number; yaw: number; kind: FlowDevice["kind"] }> = [];
  for (const r of RINGS) {
    for (let i = 0; i < ANGLES; i++) {
      const a = (i / ANGLES) * Math.PI * 2;
      const x = target.x + Math.cos(a) * r;
      const z = target.z + Math.sin(a) * r;
      if (!inside(zone.polygon, x, z)) continue;
      if (obstacles.some((o) => distanceToObstacle(x, z, o) < 0.5)) continue;
      if (devices.some((d) => Math.hypot(d.x - x, d.z - z) < 1.5)) continue;
      const dx = target.x - x;
      const dz = target.z - z;
      spots.push({ x, z, yaw: 0, kind: "extract" });
      spots.push({ x, z, yaw: Math.atan2(-dx, -dz), kind: "supply" });
    }
  }
  if (!spots.length) return null;

  let best: { spot: (typeof spots)[number]; stat: ZoneStat; floor: number } | null = null;
  for (const spot of spots) {
    const device: FlowDevice = { id: "probe", kind: spot.kind, x: spot.x, z: spot.z, yaw: spot.yaw };
    const solved = solveFlow(flow, obstacles, walls, [...devices, device]);
    const t = tally(solved, idx, zones, threshold);
    const stat = statFrom(t, zones, focusSlot, cellArea);
    if (!stat) continue;
    const floor = t.floorCells ? t.floorDead / t.floorCells : 0;
    const score = stat.deadShare + floor * 0.5;
    const bestScore = best ? best.stat.deadShare + best.floor * 0.5 : Infinity;
    if (score < bestScore) best = { spot, stat, floor };
  }
  if (!best) return null;
  if (before.deadShare - best.stat.deadShare < MIN_GAIN) return null;

  return {
    device: {
      id: `dev-${Math.round(best.spot.x * 10)}-${Math.round(best.spot.z * 10)}-${best.spot.kind[0]}`,
      kind: best.spot.kind,
      x: Math.round(best.spot.x * 10) / 10,
      z: Math.round(best.spot.z * 10) / 10,
      yaw: best.spot.yaw,
    },
    before,
    after: best.stat,
    floorBefore,
    floorAfter: best.floor,
    evaluated: spots.length,
  };
}
