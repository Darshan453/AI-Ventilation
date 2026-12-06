"use client";

import { useMemo } from "react";
import * as THREE from "three";
import { useProjectStore } from "@/lib/store";
import { isBlocked, sampleSolved, speedColor, SPEED_LEGEND_CSS, type SolvedFlow } from "@/lib/flow";

const STEP = 0.35;
const MAX_STEPS = 70;
const Y = 1.0;

/** Rotate a unit direction in the (x,z) plane. */
function turn(dx: number, dz: number, deg: number): [number, number] {
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [dx * c - dz * s, dx * s + dz * c];
}

function trace(field: SolvedFlow, x0: number, z0: number, sign: number): number[] {
  const pts: number[] = [];
  let x = x0;
  let z = z0;
  // Last accepted heading, so a deflected line keeps hugging the face instead
  // of snapping back into it.
  let hx = 0;
  let hz = 0;
  let slides = 0;
  for (let i = 0; i < MAX_STEPS; i++) {
    const [u, w] = sampleSolved(field, x, z);
    const mag = Math.hypot(u, w);
    // Stall inside a rack's shadow: the line ends where the air truly stops.
    if (mag < 0.05) break;
    let sx = u / mag;
    let sz = w / mag;
    if (slides > 0 && (hx !== 0 || hz !== 0)) {
      const bl = 0.6;
      const bx = sx * (1 - bl) + hx * bl;
      const bz = sz * (1 - bl) + hz * bl;
      const bm = Math.hypot(bx, bz) || 1;
      sx = bx / bm;
      sz = bz / bm;
    }
    let nx = x + sx * STEP * sign;
    let nz = z + sz * STEP * sign;
    if (isBlocked(field, nx, nz)) {
      // Air does not vanish at a machine: it slows at the face and goes round.
      let best: { nx: number; nz: number; sx: number; sz: number; score: number } | null = null;
      for (const deg of [25, -25, 50, -50, 75, -75, 100, -100]) {
        const [rx, rz] = turn(sx, sz, deg);
        const tx = x + rx * STEP * sign;
        const tz = z + rz * STEP * sign;
        if (isBlocked(field, tx, tz)) continue;
        const [su, sw] = sampleSolved(field, tx, tz);
        const sm = Math.hypot(su, sw);
        if (sm < 0.03) continue;
        const score = sm - Math.abs(deg) * 0.003;
        if (!best || score > best.score) best = { nx: tx, nz: tz, sx: rx, sz: rz, score };
      }
      if (!best) break;
      nx = best.nx;
      nz = best.nz;
      sx = best.sx;
      sz = best.sz;
      slides++;
      // A long slide means an eddy; stop rather than orbit the machine.
      if (slides > 5) break;
    } else {
      slides = 0;
    }
    if (
      nx < field.min_x || nx > field.max_x ||
      nz < field.min_z || nz > field.max_z
    ) {
      break;
    }
    pts.push(x, z, nx, nz);
    x = nx;
    z = nz;
    hx = sx;
    hz = sz;
  }
  return pts;
}

export default function AirflowStreamlines({ field }: { field: SolvedFlow }) {
  const show = useProjectStore((s) => s.showFlow);
  const mode = useProjectStore((s) => s.flowMode);

  const { geometry, arrows } = useMemo(() => {
    const positions: number[] = [];
    const colors: number[] = [];
    const arrowPositions: number[] = [];
    const arrowColors: number[] = [];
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
            // Arrowheads every few segments: from above, a static map needs a
            // readable heading, not just a moving dot.
            if ((i / 4) % 13 === 5) {
              const dx = bx - ax;
              const dz = bz - az;
              const len = Math.hypot(dx, dz) || 1;
              const tx = (dx / len) * 0.3;
              const tz = (dz / len) * 0.3;
              const px = (-dz / len) * 0.13;
              const pz = (dx / len) * 0.13;
              arrowPositions.push(
                bx, Y + 0.01, bz,
                bx - tx + px, Y + 0.01, bz - tz + pz,
                bx - tx - px, Y + 0.01, bz - tz - pz,
              );
              arrowColors.push(r, g, b, r, g, b, r, g, b);
            }
          }
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));

    const arrowGeo = new THREE.BufferGeometry();
    arrowGeo.setAttribute("position", new THREE.Float32BufferAttribute(arrowPositions, 3));
    arrowGeo.setAttribute("color", new THREE.Float32BufferAttribute(arrowColors, 3));

    return { geometry: geo, arrows: arrowGeo };
  }, [field]);

  if (!show || mode !== "streamlines") return null;
  return (
    <>
      <lineSegments geometry={geometry} frustumCulled={false}>
        <lineBasicMaterial vertexColors transparent opacity={0.85} depthWrite={false} />
      </lineSegments>
      <mesh geometry={arrows} frustumCulled={false}>
        <meshBasicMaterial vertexColors transparent opacity={0.7} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
    </>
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
