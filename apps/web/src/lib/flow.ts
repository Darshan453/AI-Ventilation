import type { SceneGraph, VentFlow, WorldWall } from "./types";

/** A box the airflow has to go around, in plan meters. */
export interface FlowObstacle {
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  rot: number;
}

export interface SolvedFlow extends VentFlow {
  blocked: boolean[][];
  speed: number[][];
  maxSpeed: number;
}

const DEFLECT_RADIUS = 2.2;
const DEFLECT_STRENGTH = 0.95;
const WAKE_LENGTH = 4.5;
const WAKE_DEPTH = 0.7;

const OBSTACLE_CATEGORIES = new Set([
  "machine", "workbench", "rack", "tank", "column", "vehicle", "electrical", "waste",
]);

export function obstaclesFromScene(scene: SceneGraph): FlowObstacle[] {
  const items = [...(scene.objects ?? []), ...(scene.existing_ventilation ?? [])];
  return items
    .filter((o) => OBSTACLE_CATEGORIES.has(o.category))
    .map((o) => ({
      x: o.position[0],
      z: o.position[2],
      halfW: Math.max(0.25, o.size[0] / 2),
      halfD: Math.max(0.25, o.size[2] / 2),
      rot: o.rotation_y ?? 0,
    }));
}

function local(x: number, z: number, o: FlowObstacle): [number, number] {
  const c = Math.cos(o.rot);
  const s = Math.sin(o.rot);
  const dx = x - o.x;
  const dz = z - o.z;
  return [c * dx - s * dz, s * dx + c * dz];
}

export function distanceToObstacle(x: number, z: number, o: FlowObstacle): number {
  const [lx, lz] = local(x, z, o);
  const nx = Math.max(-o.halfW, Math.min(o.halfW, lx));
  const nz = Math.max(-o.halfD, Math.min(o.halfD, lz));
  return Math.hypot(lx - nx, lz - nz);
}

/**
 * Fast steady-flow approximation: the modelled field (plumes + jets) is bent
 * around obstacle footprints, with a wake deficit downstream. Not CFD — the
 * numbers stay model-derived, but streamlines visibly re-route when a rack
 * is placed.
 */
export function solveFlow(
  flow: VentFlow,
  obstacles: FlowObstacle[],
  walls: WorldWall[] = [],
): SolvedFlow {
  const { nx, nz, min_x, max_x, min_z, max_z } = flow;
  const dx = (max_x - min_x) / (nx - 1);
  const dz = (max_z - min_z) / (nz - 1);
  const u: number[][] = [];
  const w: number[][] = [];
  const blocked: boolean[][] = [];

  const wallBlocked = (x: number, z: number): boolean => {
    for (const wall of walls) {
      const ax = wall.a[0];
      const az = wall.a[1];
      const bx = wall.b[0];
      const bz = wall.b[1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 0.5) continue;
      const ux = (bx - ax) / len;
      const uz = (bz - az) / len;
      const s = (x - ax) * ux + (z - az) * uz;
      if (s < -0.4 || s > len + 0.4) continue;
      const lateral = Math.abs(-ux * (z - az) + uz * (x - ax));
      if (lateral > wall.thickness / 2 + Math.max(dx, dz) * 0.75) continue;
      const inDoor = wall.openings.some(
        (o) =>
          (o.type === "door" || o.type === "opening") &&
          o.sill < 1.0 &&
          s > o.start - 0.15 &&
          s < o.start + o.width + 0.15,
      );
      if (!inDoor) return true;
    }
    return false;
  };

  for (let iz = 0; iz < nz; iz++) {
    u[iz] = [];
    w[iz] = [];
    blocked[iz] = [];
    const z = min_z + iz * dz;
    for (let ix = 0; ix < nx; ix++) {
      const x = min_x + ix * dx;
      const inside =
        wallBlocked(x, z) || obstacles.some((o) => distanceToObstacle(x, z, o) <= 0);
      blocked[iz][ix] = inside;
      u[iz][ix] = inside ? 0 : flow.u[iz][ix];
      w[iz][ix] = inside ? 0 : flow.w[iz][ix];
    }
  }

  for (const o of obstacles) {
    const ci = Math.round((o.z - min_z) / dz);
    const cj = Math.round((o.x - min_x) / dx);
    const bu = flow.u[Math.max(0, Math.min(nz - 1, ci))]?.[Math.max(0, Math.min(nx - 1, cj))] ?? 0.2;
    const bw = flow.w[Math.max(0, Math.min(nz - 1, ci))]?.[Math.max(0, Math.min(nx - 1, cj))] ?? 0;
    const mag = Math.hypot(bu, bw) || 1;
    const fd = [bu / mag, bw / mag];
    const reach = Math.max(o.halfW, o.halfD) + DEFLECT_RADIUS;

    for (let iz = 0; iz < nz; iz++) {
      const z = min_z + iz * dz;
      for (let ix = 0; ix < nx; ix++) {
        if (blocked[iz][ix]) continue;
        const x = min_x + ix * dx;
        if (Math.abs(x - o.x) > reach + WAKE_LENGTH || Math.abs(z - o.z) > reach + WAKE_LENGTH) continue;
        const d = distanceToObstacle(x, z, o);
        if (d < 1e-3) continue;

        // Lateral push around the obstacle surface.
        const [lx, lz] = local(x, z, o);
        const nxo = lx - Math.max(-o.halfW, Math.min(o.halfW, lx));
        const nzo = lz - Math.max(-o.halfD, Math.min(o.halfD, lz));
        const len = Math.hypot(nxo, nzo) || 1;
        const ox = nxo / len;
        const oz = nzo / len;
        if (d < DEFLECT_RADIUS) {
          const push = DEFLECT_STRENGTH * Math.exp(-d / 1.1);
          let tx = -oz;
          let tz = ox;
          if (tx * fd[0] + tz * fd[1] < 0) {
            tx = -tx;
            tz = -tz;
          }
          u[iz][ix] += push * (tx * 0.55 + ox * 0.45);
          w[iz][ix] += push * (tz * 0.55 + oz * 0.45);
        }

        // Wake: slow, slightly recirculating air behind the box.
        const along = (x - o.x) * fd[0] + (z - o.z) * fd[1];
        const lateral = Math.abs(-fd[0] * (z - o.z) + fd[1] * (x - o.x));
        const halfSpan = o.halfW * Math.abs(fd[1]) + o.halfD * Math.abs(fd[0]);
        if (along > 0 && along < WAKE_LENGTH && lateral < halfSpan + 0.9) {
          const depth = WAKE_DEPTH * Math.exp(-along / 2.2) * (1 - lateral / (halfSpan + 0.9));
          const swirl = Math.sign(-fd[0] * (z - o.z) + fd[1] * (x - o.x)) * 0.12 * depth;
          u[iz][ix] = u[iz][ix] * (1 - depth) - fd[1] * swirl;
          w[iz][ix] = w[iz][ix] * (1 - depth) + fd[0] * swirl;
        }
      }
    }
  }

  // Light smoothing so streamlines curve instead of kinking at cell edges.
  for (let pass = 0; pass < 2; pass++) {
    for (let iz = 0; iz < nz; iz++) {
      for (let ix = 0; ix < nx; ix++) {
        if (blocked[iz][ix]) continue;
        let su = 0;
        let sw = 0;
        let n = 0;
        for (const [ax, az] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const jx = ix + ax;
          const jz = iz + az;
          if (jx < 0 || jx >= nx || jz < 0 || jz >= nz || blocked[jz][jx]) continue;
          su += u[jz][jx];
          sw += w[jz][jx];
          n++;
        }
        if (!n) continue;
        u[iz][ix] = u[iz][ix] * 0.72 + (su / n) * 0.28;
        w[iz][ix] = w[iz][ix] * 0.72 + (sw / n) * 0.28;
      }
    }
  }

  const speed: number[][] = u.map((row, iz) => row.map((cu, ix) => Math.hypot(cu, w[iz][ix])));
  const flat = speed.flat().sort((a, b) => a - b);
  // Legend top = 95th percentile, so a single fan jet doesn't flatten the scale.
  const maxSpeed = flat[Math.floor(flat.length * 0.95)] ?? 0;

  return {
    nx, nz, min_x, max_x, min_z, max_z, u, w, blocked, speed,
    maxSpeed: Math.max(0.4, maxSpeed),
  };
}

export function sampleSolved(field: SolvedFlow, x: number, z: number): [number, number] {
  const fx = ((x - field.min_x) / (field.max_x - field.min_x)) * (field.nx - 1);
  const fz = ((z - field.min_z) / (field.max_z - field.min_z)) * (field.nz - 1);
  const ix = Math.max(0, Math.min(field.nx - 2, Math.floor(fx)));
  const iz = Math.max(0, Math.min(field.nz - 2, Math.floor(fz)));
  const tx = Math.max(0, Math.min(1, fx - ix));
  const tz = Math.max(0, Math.min(1, fz - iz));
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const u = lerp(
    lerp(field.u[iz][ix], field.u[iz][ix + 1], tx),
    lerp(field.u[iz + 1][ix], field.u[iz + 1][ix + 1], tx),
    tz,
  );
  const w = lerp(
    lerp(field.w[iz][ix], field.w[iz][ix + 1], tx),
    lerp(field.w[iz + 1][ix], field.w[iz + 1][ix + 1], tx),
    tz,
  );
  return [u, w];
}

export function isBlocked(field: SolvedFlow, x: number, z: number): boolean {
  const ix = Math.round(((x - field.min_x) / (field.max_x - field.min_x)) * (field.nx - 1));
  const iz = Math.round(((z - field.min_z) / (field.max_z - field.min_z)) * (field.nz - 1));
  if (ix < 0 || iz < 0 || ix >= field.nx || iz >= field.nz) return true;
  return field.blocked[iz][ix];
}

const STOPS: Array<[number, [number, number, number]]> = [
  [0.0, [0.18, 0.42, 1.0]],
  [0.35, [0.21, 0.78, 1.0]],
  [0.65, [1.0, 0.82, 0.4]],
  [1.0, [1.0, 0.3, 0.24]],
];

/** Blue → cyan → amber → red, matching the speed legend. */
export function speedColor(t: number): [number, number, number] {
  const v = Math.max(0, Math.min(1, t));
  for (let i = 1; i < STOPS.length; i++) {
    const [t1, c1] = STOPS[i];
    if (v <= t1) {
      const [t0, c0] = STOPS[i - 1];
      const k = (v - t0) / (t1 - t0 || 1);
      return [
        c0[0] + (c1[0] - c0[0]) * k,
        c0[1] + (c1[1] - c0[1]) * k,
        c0[2] + (c1[2] - c0[2]) * k,
      ];
    }
  }
  return STOPS[STOPS.length - 1][1];
}

export const SPEED_LEGEND_CSS =
  "linear-gradient(90deg, #2e6bff 0%, #35c7ff 35%, #ffd166 65%, #ff4d3d 100%)";
