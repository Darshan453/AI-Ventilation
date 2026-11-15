"use client";

import { useMemo } from "react";
import * as THREE from "three";
import { useProjectStore } from "@/lib/store";
import { isBlocked, sampleSolved, type FlowObstacle, type SolvedFlow } from "@/lib/flow";
import type { WorldWall } from "@/lib/types";

const Y_WAKE = 0.045;
const Y_MARK = 0.06;
const WAKE_START = new THREE.Color("#1f4fd8");
const WAKE_END = new THREE.Color("#a9c3ef");
const DOT = new THREE.Color("#08172c");

interface Wake {
  x: number;
  z: number;
  dx: number;
  dz: number;
  start: number;
  len: number;
  span: number;
  face: number;
}

/** Direction the air is coming from around this footprint, or null in dead calm. */
function approach(field: SolvedFlow, o: FlowObstacle): [number, number] | null {
  let ux = 0;
  let uz = 0;
  let n = 0;
  const r = Math.max(o.halfW, o.halfD) + 1.15;
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    const sx = o.x + Math.cos(a) * r;
    const sz = o.z + Math.sin(a) * r;
    if (isBlocked(field, sx, sz)) continue;
    const [u, w] = sampleSolved(field, sx, sz);
    if (Math.hypot(u, w) < 0.02) continue;
    ux += u;
    uz += w;
    n++;
  }
  const m = Math.hypot(ux, uz);
  if (!n || m < 0.035) return null;
  return [ux / m, uz / m];
}

/** Distance from the footprint centre to its edge along a unit direction. */
function reach(o: FlowObstacle, dx: number, dz: number): number {
  const c = Math.cos(o.rot);
  const s = Math.sin(o.rot);
  const lx = c * dx - s * dz;
  const lz = s * dx + c * dz;
  const tx = Math.abs(lx) > 1e-6 ? o.halfW / Math.abs(lx) : Infinity;
  const tz = Math.abs(lz) > 1e-6 ? o.halfD / Math.abs(lz) : Infinity;
  return Math.max(0.3, Math.min(tx, tz));
}

/** How far a ray runs before it meets a wall, capped at maxLen. */
function wallReach(walls: WorldWall[], x: number, z: number, dx: number, dz: number, maxLen: number): number {
  let best = maxLen;
  for (const w of walls) {
    const ax = w.a[0];
    const az = w.a[1];
    const ex = w.b[0] - ax;
    const ez = w.b[1] - az;
    if (Math.hypot(ex, ez) < 0.5) continue;
    const den = dx * ez - dz * ex;
    if (Math.abs(den) < 1e-9) continue;
    const qx = ax - x;
    const qz = az - z;
    const t = (qx * ez - qz * ex) / den;
    const s = (qx * dz - qz * dx) / -den;
    if (t <= 0.2 || t >= best || s < 0 || s > 1) continue;
    best = t;
  }
  return best;
}

function buildWakes(field: SolvedFlow, obstacles: FlowObstacle[], walls: WorldWall[]): Wake[] {
  const out: Wake[] = [];
  const sorted = [...obstacles].sort(
    (a, b) => b.halfW * b.halfD - a.halfW * a.halfD,
  );
  const hasWalls = walls.length > 0;
  for (const o of sorted) {
    if (out.length >= 70) break;
    if (o.halfW * o.halfD < 0.35) continue;
    if (o.x < field.min_x || o.x > field.max_x || o.z < field.min_z || o.z > field.max_z) continue;
    const dir = approach(field, o);
    if (!dir) continue;
    const [dx, dz] = dir;
    const face = reach(o, dx, dz);
    const side = reach(o, -dz, dx);
    let len = Math.min(7.5, Math.max(2.2, side * 1.55 + 1.3));
    if (hasWalls) {
      const fx = o.x + dx * (face + 0.08);
      const fz = o.z + dz * (face + 0.08);
      len = Math.min(len, wallReach(walls, fx, fz, dx, dz, len) - 0.12);
      // A wake pinched against a wall is not worth drawing.
      if (len < 0.8) continue;
    }
    const span = side * 0.9 + 0.3;
    out.push({ x: o.x, z: o.z, dx, dz, start: face + 0.08, len, span, face });
  }
  return out;
}

export default function FlowWakes({
  field,
  obstacles,
  walls,
}: {
  field: SolvedFlow;
  obstacles: FlowObstacle[];
  walls: WorldWall[];
}) {
  const show = useProjectStore((s) => s.showFlow);
  const mode = useProjectStore((s) => s.flowMode);

  const wakes = useMemo(() => buildWakes(field, obstacles, walls), [field, obstacles, walls]);

  const { wakeGeo, chevronGeo, dotGeo } = useMemo(() => {
    const wp: number[] = [];
    const wc: number[] = [];
    const cp: number[] = [];
    const dp: number[] = [];
    const dc: number[] = [];

    const quad = (ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx2: number, dz2: number) => {
      wp.push(ax, Y_WAKE, az, bx, Y_WAKE, bz, cx, Y_WAKE, cz);
      wp.push(ax, Y_WAKE, az, cx, Y_WAKE, cz, dx2, Y_WAKE, dz2);
    };
    const col = (c: THREE.Color) => wc.push(c.r, c.g, c.b);

    for (const w of wakes) {
      const px = -w.dz;
      const pz = w.dx;
      const sx = w.x + w.dx * w.start;
      const sz = w.z + w.dz * w.start;
      const ex = sx + w.dx * w.len;
      const ez = sz + w.dz * w.len;
      const s0 = w.span;
      const s1 = w.span * 1.25;
      quad(
        sx + px * s0, sz + pz * s0,
        sx - px * s0, sz - pz * s0,
        ex - px * s1, ez - pz * s1,
        ex + px * s1, ez + pz * s1,
      );
      col(WAKE_START); col(WAKE_START);
      col(WAKE_END); col(WAKE_END);
      col(WAKE_START); col(WAKE_END);

      // Recirculation: short arrows inside the wake pointing back at the face.
      for (const t of [0.36, 0.68]) {
        const bx = sx + w.dx * w.len * t;
        const bz = sz + w.dz * w.len * t;
        const tipX = bx - w.dx * 0.75;
        const tipZ = bz - w.dz * 0.75;
        const backX = tipX + w.dx * 0.55;
        const backZ = tipZ + w.dz * 0.55;
        const wing = 0.28;
        cp.push(tipX, Y_MARK, tipZ, backX + px * wing, Y_MARK, backZ + pz * wing);
        cp.push(tipX, Y_MARK, tipZ, backX - px * wing, Y_MARK, backZ - pz * wing);
      }

      // Stagnation dot: the dead spot where the stream piles up on the windward face.
      const fx = w.x - w.dx * (w.face + 0.16);
      const fz = w.z - w.dz * (w.face + 0.16);
      const r = 0.34;
      const segs = 12;
      for (let k = 0; k < segs; k++) {
        const a1 = (k / segs) * Math.PI * 2;
        const a2 = ((k + 1) / segs) * Math.PI * 2;
        dp.push(
          fx, Y_MARK, fz,
          fx + Math.cos(a1) * r, Y_MARK, fz + Math.sin(a1) * r,
          fx + Math.cos(a2) * r, Y_MARK, fz + Math.sin(a2) * r,
        );
        dc.push(DOT.r, DOT.g, DOT.b, DOT.r, DOT.g, DOT.b, DOT.r, DOT.g, DOT.b);
      }
    }

    const mk = (pos: number[], colors?: number[]) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      if (colors) g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
      return g;
    };
    return { wakeGeo: mk(wp, wc), chevronGeo: mk(cp), dotGeo: mk(dp, dc) };
  }, [wakes]);

  if (!show || mode !== "streamlines" || !wakes.length) return null;
  return (
    <>
      <mesh geometry={wakeGeo} frustumCulled={false} renderOrder={1}>
        <meshBasicMaterial
          vertexColors
          transparent
          opacity={0.66}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
      <lineSegments geometry={chevronGeo} frustumCulled={false} renderOrder={2}>
        <lineBasicMaterial color="#ffffff" transparent opacity={0.95} depthWrite={false} />
      </lineSegments>
      <mesh geometry={dotGeo} frustumCulled={false} renderOrder={2}>
        <meshBasicMaterial vertexColors transparent opacity={0.95} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
    </>
  );
}
