"use client";

import { useMemo } from "react";
import * as THREE from "three";
import { useProjectStore } from "@/lib/store";
import type { SolvedFlow } from "@/lib/flow";

/** Red wash over floor cells below the still line, so dead air reads as an area
 *  instead of a number. Deepens as the speed approaches zero. */
export default function StillAirWash({
  field,
  threshold,
}: {
  field: SolvedFlow;
  threshold: number;
}) {
  const show = useProjectStore((s) => s.showFlow);

  const geometry = useMemo(() => {
    const dx = (field.max_x - field.min_x) / (field.nx - 1);
    const dz = (field.max_z - field.min_z) / (field.nz - 1);
    const pos: number[] = [];
    const col: number[] = [];
    for (let iz = 0; iz < field.nz - 1; iz++) {
      for (let ix = 0; ix < field.nx - 1; ix++) {
        if (field.solid[iz][ix]) continue;
        const speed = field.speed[iz][ix];
        if (speed >= threshold) continue;
        // 0 at the still line, 1 in dead calm.
        const t = 1 - Math.min(1, speed / Math.max(threshold, 1e-3));
        const alpha = field.blocked[iz][ix] ? 0.42 : 0.16 + 0.24 * t;
        const x0 = field.min_x + ix * dx;
        const z0 = field.min_z + iz * dz;
        const x1 = x0 + dx;
        const z1 = z0 + dz;
        pos.push(x0, 0.06, z0, x1, 0.06, z0, x1, 0.06, z1);
        pos.push(x0, 0.06, z0, x1, 0.06, z1, x0, 0.06, z1);
        for (let k = 0; k < 6; k++) col.push(0.94, 0.42, 0.38, alpha);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 4));
    return g;
  }, [field, threshold]);

  if (!show) return null;
  return (
    <mesh geometry={geometry} frustumCulled={false}>
      <meshBasicMaterial vertexColors transparent depthWrite={false} side={THREE.DoubleSide} />
    </mesh>
  );
}
