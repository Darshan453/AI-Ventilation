import type { SceneGraph, TwinDoor, Vec2 } from "./types";

/**
 * Doorway exchange is the classic buoyancy counterflow, not a decorative
 * animation. A door of width W and height H between air at T1 and T2 passes
 *
 *     q = (1/3) · Cd · W · H^1.5 · sqrt(g · ΔT / T)
 *
 * in each direction (warm out along the top, cool in along the bottom), with
 * Cd ≈ 0.62. Close the door and q is zero; open it and the flow resumes with
 * the field bent through the aperture. Everything else in the room has to
 * re-route around that change, which is what the solver shows.
 */

const AMBIENT_C = 26.0;
const HEAT_K = { high: 3.6, medium: 1.8, low: 0.6 } as const;
const CD = 0.62;
const G = 9.81;
const MAX_DT = 15;
const MAX_HEAT = 16;

export interface DoorFlow {
  id: string;
  mid: Vec2;
  n: Vec2;
  width: number;
  height: number;
  open: boolean;
  tempA: number;
  tempB: number;
  dt: number;
  /** Which face is warmer: -1 is the -n side, +1 the +n side. */
  warmSign: 1 | -1;
  /** Exchange rate through the doorway, m3/h each way. */
  q_m3h: number;
  /** Mean speed through the half-height lanes, m/s. */
  speed: number;
  /** Two-way exchange is real; net drift comes from the room pressure balance. */
  net_m3h: number;
}

function sourcesOf(scene: SceneGraph) {
  const items = [...(scene.objects ?? []), ...(scene.existing_ventilation ?? [])];
  return items.map((o) => ({
    x: o.position[0],
    z: o.position[2],
    k: HEAT_K[(o.heat ?? "low") as keyof typeof HEAT_K] ?? 0.6,
  }));
}

function airTempAt(sources: Array<{ x: number; z: number; k: number }>, x: number, z: number): number {
  let rise = 0;
  for (const s of sources) {
    const d = Math.hypot(x - s.x, z - s.z);
    rise += s.k * Math.exp(-d / 6.0);
  }
  return AMBIENT_C + Math.min(MAX_HEAT, rise);
}

export function solveDoors(
  scene: SceneGraph,
  closed: Record<string, boolean> = {},
): DoorFlow[] {
  const doors = scene.doors ?? [];
  if (!doors.length) return [];
  const sources = sourcesOf(scene);

  return doors.map((door: TwinDoor) => {
    const [mx, mz] = door.mid;
    const [nx, nz] = door.n;
    const open = !closed[door.id];
    const aOutside = !door.zone_a;
    const bOutside = !door.zone_b;
    const tempA = aOutside ? AMBIENT_C : airTempAt(sources, mx - nx * 1.3, mz - nz * 1.3);
    const tempB = bOutside ? AMBIENT_C : airTempAt(sources, mx + nx * 1.3, mz + nz * 1.3);
    const dt = Math.min(MAX_DT, Math.abs(tempA - tempB));
    const warmSign: 1 | -1 = tempB >= tempA ? 1 : -1;
    const tMean = (tempA + tempB) / 2 + 273.15;
    const q = open ? (CD / 3) * door.width * Math.pow(door.height, 1.5) * Math.sqrt((G * dt) / tMean) : 0;
    const speed = open ? q / Math.max(0.2, door.width * door.height * 0.5) : 0;
    return {
      id: door.id,
      mid: door.mid,
      n: door.n,
      width: door.width,
      height: door.height,
      open,
      tempA,
      tempB,
      dt,
      warmSign,
      q_m3h: Math.round(q * 3600),
      speed,
      net_m3h: 0,
    };
  });
}

/** Unit vector along the wall (the door's clear opening). */
export function doorAxis(door: { n: Vec2 }): Vec2 {
  return [-door.n[1], door.n[0]];
}

/** Endpoints of the clear opening, used for barrier colliders. */
export function doorSpan(door: TwinDoor): [Vec2, Vec2] {
  const [dx, dz] = doorAxis(door);
  const half = door.width / 2;
  return [
    [door.mid[0] - dx * half, door.mid[1] - dz * half],
    [door.mid[0] + dx * half, door.mid[1] + dz * half],
  ];
}
