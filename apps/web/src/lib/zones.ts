import type { Vec2, Vec3, WalkBounds, ZoneAlign, ZonePortal, ZoneTwin } from "./types";

/** plan = scale * R(rot_y) * local + (x, z), matching three.js Euler Y rotation. */
export function applyAlign(align: ZoneAlign, x: number, z: number): Vec2 {
  const c = Math.cos(align.rot_y);
  const s = Math.sin(align.rot_y);
  return [
    align.scale * (c * x + s * z) + align.x,
    align.scale * (-s * x + c * z) + align.z,
  ];
}

export function alignedTrack(zone: ZoneTwin): Vec2[] | null {
  if (!zone.track || zone.track.length < 2 || !zone.align) return null;
  return zone.track.map(([x, z]) => applyAlign(zone.align!, x, z));
}

export function defaultSpawn(
  zone: ZoneTwin,
): { position: Vec3; yaw: number } | null {
  if (!zone.spawn) return null;
  const [x, z] = applyAlign(
    zone.align ?? { x: 0, z: 0, rot_y: 0, scale: 1 },
    zone.spawn.position[0],
    zone.spawn.position[2],
  );
  return {
    position: [x, 1.65, z],
    yaw: zone.spawn.yaw + (zone.align?.rot_y ?? 0),
  };
}

export function boundsFromTrack(track: Vec2[], pad = 2.5): WalkBounds {
  const xs = track.map((p) => p[0]);
  const zs = track.map((p) => p[1]);
  return {
    minX: Math.min(...xs) - pad,
    maxX: Math.max(...xs) + pad,
    minZ: Math.min(...zs) - pad,
    maxZ: Math.max(...zs) + pad,
  };
}

export function nearestOnTrack(
  track: Vec2[],
  x: number,
  z: number,
): { point: Vec2; index: number } {
  let best = { point: track[0], index: 0, dist: Infinity };
  for (let i = 0; i < track.length; i++) {
    const dist = Math.hypot(track[i][0] - x, track[i][1] - z);
    if (dist < best.dist) best = { point: track[i], index: i, dist };
  }
  return { point: best.point, index: best.index };
}

export function pointInPolygon(polygon: Vec2[], x: number, z: number): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, zi] = polygon[i];
    const [xj, zj] = polygon[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi || 1e-9) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

export function polygonCentroid(polygon: Vec2[]): Vec2 {
  if (!polygon.length) return [0, 0];
  return [
    polygon.reduce((sum, p) => sum + p[0], 0) / polygon.length,
    polygon.reduce((sum, p) => sum + p[1], 0) / polygon.length,
  ];
}

export function polygonBBox(polygon: Vec2[]): WalkBounds {
  const xs = polygon.map((p) => p[0]);
  const zs = polygon.map((p) => p[1]);
  return {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minZ: Math.min(...zs),
    maxZ: Math.max(...zs),
  };
}

/**
 * Two-click pinning: local walk start/end (splat meters) mapped onto the two
 * points the operator clicked on the plan. Four degrees of freedom (uniform
 * scale, yaw, x, z) — enough to seat a metric splat on its room.
 */
export function alignFromPoints(
  localStart: Vec2,
  localEnd: Vec2,
  planStart: Vec2,
  planEnd: Vec2,
): ZoneAlign | null {
  const slx = localEnd[0] - localStart[0];
  const slz = localEnd[1] - localStart[1];
  const plx = planEnd[0] - planStart[0];
  const plz = planEnd[1] - planStart[1];
  const localLen = Math.hypot(slx, slz);
  const planLen = Math.hypot(plx, plz);
  if (localLen < 0.2 || planLen < 0.2) return null;
  const scale = Math.min(20, Math.max(0.05, planLen / localLen));
  // applyAlign rotates by -rot in the (x, z) plane (three.js Y-rotation), so
  // the yaw that carries the local walk onto the plan segment is local - plan.
  const rot = Math.atan2(slz, slx) - Math.atan2(plz, plx);
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  return {
    x: planStart[0] - scale * (c * localStart[0] + s * localStart[1]),
    z: planStart[1] - scale * (-s * localStart[0] + c * localStart[1]),
    rot_y: rot,
    scale,
  };
}

/** Where the walker appears inside a zone after stepping through a doorway. */
export function portalEntry(
  zone: ZoneTwin,
  portal: ZonePortal,
  zonePolygon: Vec2[] | undefined,
): { position: Vec3; yaw: number } | null {
  const track = alignedTrack(zone);
  const centroid = zonePolygon ? polygonCentroid(zonePolygon) : null;
  if (!track) {
    if (!centroid) return null;
    const dx = centroid[0] - portal.x;
    const dz = centroid[1] - portal.z;
    const len = Math.hypot(dx, dz) || 1;
    return {
      position: [portal.x + (dx / len) * 1.5, 1.65, portal.z + (dz / len) * 1.5],
      yaw: Math.atan2(-dx, -dz),
    };
  }
  const { point } = nearestOnTrack(track, portal.x, portal.z);
  const target = centroid ?? track[track.length - 1];
  let dx = target[0] - point[0];
  let dz = target[1] - point[1];
  if (Math.hypot(dx, dz) < 0.3) {
    const [ax, az] = track[track.length > 1 ? track.length - 1 : 0];
    const [bx, bz] = track[0];
    dx = ax - bx;
    dz = az - bz;
  }
  return {
    position: [point[0], 1.65, point[1]],
    yaw: Math.atan2(-dx, -dz),
  };
}

function closestOnSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz;
  let t = len2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  return [ax + dx * t, az + dz * t] as Vec2;
}

/**
 * Doorways between video zones, derived from the aligned camera tracks. Two
 * consecutive clip zones meet where their walks come closest, so the seam of
 * the clip becomes the transition point.
 */
export function derivedPortals(twins: ZoneTwin[], maxGap = 3.5): ZonePortal[] {
  const tracks = twins
    .map((z) => ({ id: z.id, track: alignedTrack(z) }))
    .filter((t): t is { id: string; track: Vec2[] } => Boolean(t.track));
  const out: ZonePortal[] = [];
  for (let i = 0; i < tracks.length; i++) {
    for (let j = i + 1; j < tracks.length; j++) {
      const a = tracks[i];
      const b = tracks[j];
      let best = { dist: Infinity, pa: [0, 0] as Vec2, pb: [0, 0] as Vec2 };
      const consider = (p: Vec2, q: Vec2) => {
        const dist = Math.hypot(p[0] - q[0], p[1] - q[1]);
        if (dist < best.dist) best = { dist, pa: p, pb: q };
      };
      for (let k = 0; k < a.track.length; k++) {
        const p = a.track[k];
        for (let m = 0; m < b.track.length - 1; m++) {
          consider(p, closestOnSegment(p[0], p[1], b.track[m][0], b.track[m][1], b.track[m + 1][0], b.track[m + 1][1]));
        }
      }
      for (let m = 0; m < b.track.length; m++) {
        const p = b.track[m];
        for (let k = 0; k < a.track.length - 1; k++) {
          consider(closestOnSegment(p[0], p[1], a.track[k][0], a.track[k][1], a.track[k + 1][0], a.track[k + 1][1]), p);
        }
      }
      if (best.dist <= maxGap) {
        out.push({
          a_zone: a.id,
          b_zone: b.id,
          x: (best.pa[0] + best.pb[0]) / 2,
          z: (best.pa[1] + best.pb[1]) / 2,
          yaw: 0,
        });
      }
    }
  }
  return out;
}
