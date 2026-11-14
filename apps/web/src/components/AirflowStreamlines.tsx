"use client";

import { useMemo } from "react";
import * as THREE from "three";
import { useProjectStore } from "@/lib/store";
import { isBlocked, sampleSolved, speedColor, SPEED_LEGEND_CSS, type SolvedFlow } from "@/lib/flow";

const STEP = 0.35;
const MAX_STEPS = 70;
const Y = 1.0;

function trace(field: SolvedFlow, x0: number, z0: number, sign: number): number[] {
  const pts: number[] = [];
  let x = x0;
  let z = z0;
  for (let i = 0; i < MAX_STEPS; i++) {
    const [u, w] = sampleSolved(field, x, z);
    const mag = Math.hypot(u, w);
    if (mag < 1e-4) break;
    const mx = x + (u / mag) * STEP * sign;
    const mz = z + (w / mag) * STEP * sign;
    const [u2, w2] = sampleSolved(field, mx, mz);
    const m2 = Math.hypot(u2, w2) || 1;
    const nx = x + (u2 / m2) * STEP * sign;
    const nz = z + (w2 / m2) * STEP * sign;
    if (
      isBlocked(field, nx, nz) ||
      nx < field.min_x || nx > field.max_x ||
      nz < field.min_z || nz > field.max_z
    ) {
      break;
    }
    pts.push(x, z, nx, nz);
    x = nx;
    z = nz;
  }
  return pts;
}

export default function AirflowStreamlines({ field }: { field: SolvedFlow }) {
  const show = useProjectStore((s) => s.showFlow);
  const mode = useProjectStore((s) => s.flowMode);

  const geometry = useMemo(() => {
    const positions: number[] = [];
    const colors: number[] = [];
    const cols = Math.max(8, Math.floor(field.nx / 3));
    const rows = Math.max(6, Math.floor(field.nz / 3));
    const scale = field.maxSpeed || 1;

    for (let iz = 0; iz < rows; iz++) {
      for (let ix = 0; ix < cols; ix++) {
        const x = field.min_x + ((ix + 0.5) / cols) * (field.max_x - field.min_x);
        const z = field.min_z + ((iz + 0.5) / rows) * (field.max_z - field.min_z);
        if (isBlocked(field, x, z)) continue;
        const backward = trace(field, x, z, -1);
        const forward = trace(field, x, z, 1);
        for (const seg of [backward, forward]) {
          for (let i = 0; i < seg.length; i += 4) {
            const ax = seg[i];
            const az = seg[i + 1];
            const bx = seg[i + 2];
            const bz = seg[i + 3];
            const [u, w] = sampleSolved(field, (ax + bx) / 2, (az + bz) / 2);
            const [r, g, b] = speedColor(Math.hypot(u, w) / scale);
            positions.push(ax, Y, az, bx, Y, bz);
            colors.push(r, g, b, r, g, b);
          }
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    return geo;
  }, [field]);

  if (!show || mode !== "streamlines") return null;
  return (
    <lineSegments geometry={geometry} frustumCulled={false}>
      <lineBasicMaterial vertexColors transparent opacity={0.85} depthWrite={false} />
    </lineSegments>
  );
}

export function FlowLegend({ maxSpeed }: { maxSpeed: number }) {
  const show = useProjectStore((s) => s.showFlow);
  const mode = useProjectStore((s) => s.flowMode);
  if (!show || mode !== "streamlines") return null;
  return (
    <div className="pointer-events-none absolute bottom-28 right-4 z-20 w-44">
      <div className="panel px-3 py-2">
        <div className="mono text-[9px] uppercase tracking-[0.16em] text-[var(--faint)]">
          air speed · m/s
        </div>
        <div className="mt-1.5 h-2 w-full rounded" style={{ background: SPEED_LEGEND_CSS }} />
        <div className="mono mt-1 flex justify-between text-[9px] text-[var(--faint)]">
          <span>0.0</span>
          <span>{(maxSpeed / 2).toFixed(1)}</span>
          <span>{maxSpeed.toFixed(1)}</span>
        </div>
      </div>
    </div>
  );
}
