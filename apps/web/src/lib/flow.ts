import type { SceneGraph, VentFlow, WorldWall } from "./types";
import { doorAxis, type DoorFlow } from "./doorflow";

/** A box the airflow has to go around, in plan meters. */
export interface FlowObstacle {
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  rot: number;
  /** Racks the user dropped: near-total shadow behind them, like a real blocker. */
  placed?: boolean;
}

/** A proposed fan or extract the advisor can place and test. */
export interface FlowDevice {
  id: string;
  kind: "supply" | "extract";
  x: number;
  z: number;
  yaw: number;
}

export interface SolvedFlow extends VentFlow {
  blocked: boolean[][];
  /** Walls and obstacle footprints only — no rack shadow. */
  solid: boolean[][];
  /** Depth of a dropped rack's shadow, 0..1. */
  shadow: number[][];
  speed: number[][];
  maxSpeed: number;
}

const SUPPLY_MS = 1.7;
const SUPPLY_RADIUS = 2.6;
const EXTRACT_MS = 0.9;
const EXTRACT_RADIUS = 3.0;
const EXTRACT_WAKE_RELIEF = 0.85;
const EXTRACT_RELIEF_RADIUS = 2.8;

const DEFLECT_RADIUS = 2.2;
const DEFLECT_STRENGTH = 0.95;
const WAKE_LENGTH = 4.5;
const WAKE_DEPTH = 0.7;
// A dropped rack is the demo's proof: a long, near-total shadow, sharper at the edges.
const PLACED_WAKE_LENGTH = 9;
const PLACED_WAKE_DEPTH = 0.97;
const PLACED_SPAN_BONUS = 1.0;
// Shadow deeper than this is a no-flow zone: streamlines and tracers stay out.
const PLACED_DEAD_SHADOW = 0.55;

const OBSTACLE_CATEGORIES = new Set([
  "machine", "workbench", "rack", "tank", "column", "vehicle", "electrical", "waste",
  "reactor", "boiler", "furnace", "cooling_tower", "clarifier", "scrubber",
  "bag_filter", "cyclone", "dryer", "centrifuge", "filter_press", "pump", "fan",
  "chiller", "transformer", "generator", "panel",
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
  devices: FlowDevice[] = [],
  doors: DoorFlow[] = [],
): SolvedFlow {
  const { nx, nz, min_x, max_x, min_z, max_z } = flow;
  const dx = (max_x - min_x) / (nx - 1);
  const dz = (max_z - min_z) / (nz - 1);
  const u: number[][] = [];
  const w: number[][] = [];
  const blocked: boolean[][] = [];
  const solid: boolean[][] = [];
  // Depth of each dropped rack's shadow, applied after smoothing so it stays crisp.
  const shadow: number[][] = Array.from({ length: nz }, () => new Array<number>(nx).fill(0));

  // A closed door is a solid in the field; the same opening is passable when
  // its leaf is open. Doors with no wall line under them get their own barrier.
  const closedIds = new Set(doors.filter((d) => !d.open).map((d) => d.id));
  const barriers = doors
    .filter((d) => !d.open)
    .map((d) => {
      const [ax, az] = doorAxis(d);
      const h = d.width / 2;
      return {
        ax: d.mid[0] - ax * h, az: d.mid[1] - az * h,
        bx: d.mid[0] + ax * h, bz: d.mid[1] + az * h,
        thickness: 0.16,
      };
    });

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
          s < o.start + o.width + 0.15 &&
          (!o.door_id || !closedIds.has(o.door_id)),
      );
      if (!inDoor) return true;
    }
    for (const b of barriers) {
      const len = Math.hypot(b.bx - b.ax, b.bz - b.az);
      if (len < 0.2) continue;
      const ux = (b.bx - b.ax) / len;
      const uz = (b.bz - b.az) / len;
      const s = (x - b.ax) * ux + (z - b.az) * uz;
      if (s < -0.3 || s > len + 0.3) continue;
      const lateral = Math.abs(-ux * (z - b.az) + uz * (x - b.ax));
      if (lateral < b.thickness / 2 + Math.max(dx, dz) * 0.75) return true;
    }
    return false;
  };

  for (let iz = 0; iz < nz; iz++) {
    u[iz] = [];
    w[iz] = [];
    blocked[iz] = [];
    solid[iz] = [];
    const z = min_z + iz * dz;
    for (let ix = 0; ix < nx; ix++) {
      const x = min_x + ix * dx;
      const inside =
        wallBlocked(x, z) || obstacles.some((o) => distanceToObstacle(x, z, o) <= 0);
      blocked[iz][ix] = inside;
      solid[iz][ix] = inside;
      if (inside) {
        u[iz][ix] = 0;
        w[iz][ix] = 0;
        continue;
      }
      let cu = flow.u[iz][ix];
      let cw = flow.w[iz][ix];
      // Proposed supply fans blow in, proposed extracts pull — same shape as the
      // survey's own HVAC, so a suggestion is tested on the field it will drive.
      for (const d of devices) {
        const dist = Math.hypot(x - d.x, z - d.z);
        if (d.kind === "supply") {
          const g = SUPPLY_MS * Math.exp(-(dist * dist) / (2 * SUPPLY_RADIUS * SUPPLY_RADIUS));
          cu += -Math.sin(d.yaw) * g;
          cw += -Math.cos(d.yaw) * g;
        } else {
          const dd = Math.max(dist, 0.35);
          const g = EXTRACT_MS * Math.exp(-(dist * dist) / (2 * EXTRACT_RADIUS * EXTRACT_RADIUS));
          cu += (-(x - d.x) / dd * 0.75 + -Math.sin(d.yaw) * 0.25) * g;
          cw += (-(z - d.z) / dd * 0.75 + -Math.cos(d.yaw) * 0.25) * g;
        }
      }
      // Open doorways carry a two-way buoyancy exchange: warm air leaves on one
      // lane, cool air enters on the other. The lanes offset across the wall so
      // the pair does not cancel to zero on the grid.
      for (const d of doors) {
        if (!d.open || d.q_m3h <= 0 || d.speed <= 0.02) continue;
        const dirx = d.n[0] * d.warmSign;
        const dirz = d.n[1] * d.warmSign;
        const px = -dirz;
        const pz = dirx;
        for (const sgn of [1, -1] as const) {
          const cx = d.mid[0] - dirx * 0.55 * sgn + px * 0.2 * sgn;
          const cz = d.mid[1] - dirz * 0.55 * sgn + pz * 0.2 * sgn;
          const dist = Math.hypot(x - cx, z - cz);
          const g = d.speed * Math.exp(-(dist * dist) / (2 * 1.0 * 1.0));
          cu += dirx * g * sgn;
          cw += dirz * g * sgn;
        }
      }
      u[iz][ix] = cu;
      w[iz][ix] = cw;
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
    const wakeLen = o.placed ? PLACED_WAKE_LENGTH : WAKE_LENGTH;
    const wakeDepth = o.placed ? PLACED_WAKE_DEPTH : WAKE_DEPTH;
    const spanBonus = o.placed ? PLACED_SPAN_BONUS : 0.9;

    for (let iz = 0; iz < nz; iz++) {
      const z = min_z + iz * dz;
      for (let ix = 0; ix < nx; ix++) {
        if (blocked[iz][ix]) continue;
        const x = min_x + ix * dx;
        if (Math.abs(x - o.x) > reach + wakeLen || Math.abs(z - o.z) > reach + wakeLen) continue;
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
        if (along > 0 && along < wakeLen && lateral < halfSpan + spanBonus) {
          const edge = 1 - lateral / (halfSpan + spanBonus);
          if (o.placed) {
            const flat = Math.pow(Math.max(0, edge), 0.4);
            shadow[iz][ix] = Math.max(shadow[iz][ix], wakeDepth * Math.pow(1 - along / wakeLen, 0.55) * flat);
            continue;
          }
          const depth = wakeDepth * Math.exp(-along / 2.2) * edge;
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

  const extracts = devices.filter((d) => d.kind === "extract");
  for (let iz = 0; iz < nz; iz++) {
    const z = min_z + iz * dz;
    for (let ix = 0; ix < nx; ix++) {
      let s = shadow[iz][ix];
      if (s <= 0) continue;
      // An extract standing in a rack's wake pulls air through it, so the
      // shadow thins out where the duct is — the effect the advisor sells.
      if (extracts.length) {
        const x = min_x + ix * dx;
        let relief = 0;
        for (const d of extracts) {
          const dist = Math.hypot(x - d.x, z - d.z);
          relief = Math.max(
            relief,
            Math.exp(-(dist * dist) / (2 * EXTRACT_RELIEF_RADIUS * EXTRACT_RELIEF_RADIUS)),
          );
        }
        s *= 1 - EXTRACT_WAKE_RELIEF * relief;
      }
      shadow[iz][ix] = s;
      u[iz][ix] *= 1 - s;
      w[iz][ix] *= 1 - s;
      if (s >= PLACED_DEAD_SHADOW) blocked[iz][ix] = true;
    }
  }

  const speed: number[][] = u.map((row, iz) => row.map((cu, ix) => Math.hypot(cu, w[iz][ix])));
  const flat = speed.flat().sort((a, b) => a - b);
  // Legend top = 95th percentile, so a single fan jet doesn't flatten the scale.
  const maxSpeed = flat[Math.floor(flat.length * 0.95)] ?? 0;

  return {
    nx, nz, min_x, max_x, min_z, max_z, u, w, blocked, solid, shadow, speed,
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
