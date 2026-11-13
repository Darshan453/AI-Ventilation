import type { Vec2, Vec3, WorldWall } from "./types";

export interface WallPart {
  kind: "solid" | "glass";
  position: Vec3;
  size: Vec3;
  rotationY: number;
}

export interface Segment {
  ax: number;
  az: number;
  bx: number;
  bz: number;
}

export interface DerivedGeometry {
  wallParts: WallPart[];
  colliders: Segment[];
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}

export const ZONE_COLORS = [
  "#f5a524",
  "#35c9d8",
  "#a78bfa",
  "#3ddc97",
  "#f472b6",
  "#60a5fa",
];

export function buildGeometry(walls: WorldWall[], footprint: Vec2[]): DerivedGeometry {
  const parts: WallPart[] = [];
  const colliders: Segment[] = [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (const [x, z] of footprint) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  }

  for (const wall of walls) {
    const [ax, az] = wall.a;
    const [bx, bz] = wall.b;
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    if (len < 0.05) continue;

    const ux = dx / len;
    const uz = dz / len;
    const rot = -Math.atan2(dz, dx);
    const thickness = Math.max(0.08, wall.thickness || 0.2);
    const H = Math.max(2, wall.height);

    const pointAt = (t: number): [number, number] => [ax + ux * t, az + uz * t];

    const addPart = (t0: number, t1: number, y0: number, y1: number, kind: "solid" | "glass" = "solid") => {
      if (t1 - t0 < 0.02 || y1 - y0 < 0.02) return;
      const [cx, cz] = pointAt((t0 + t1) / 2);
      parts.push({
        kind,
        position: [cx, (y0 + y1) / 2, cz],
        size: [t1 - t0, y1 - y0, kind === "glass" ? 0.05 : thickness],
        rotationY: rot,
      });
    };

    const addCollider = (t0: number, t1: number) => {
      if (t1 - t0 < 0.02) return;
      const [x0, z0] = pointAt(t0);
      const [x1, z1] = pointAt(t1);
      colliders.push({ ax: x0, az: z0, bx: x1, bz: z1 });
    };

    const openings = [...wall.openings].sort((a, b) => a.start - b.start);
    let cursor = 0;
    for (const op of openings) {
      const start = Math.max(0, Math.min(len, op.start));
      const end = Math.max(start, Math.min(len, op.start + op.width));
      if (start > cursor + 0.02) {
        addPart(cursor, start, 0, H);
        addCollider(cursor, start);
      }
      const sill = Math.max(0, Math.min(op.sill, H));
      const top = Math.min(H, sill + Math.max(0.2, op.height));
      if (sill > 0.03) {
        addPart(start, end, 0, sill);
        addCollider(start, end);
      }
      if (top < H - 0.03) addPart(start, end, top, H);
      if (op.type === "window") addPart(start, end, sill, top, "glass");
      cursor = Math.max(cursor, end);
    }
    if (cursor < len - 0.02) {
      addPart(cursor, len, 0, H);
      addCollider(cursor, len);
    }
  }

  if (!Number.isFinite(minX)) {
    minX = 0;
    maxX = 40;
    minZ = 0;
    maxZ = 40;
  }

  return { wallParts: parts, colliders, bounds: { minX, maxX, minZ, maxZ } };
}
