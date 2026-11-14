"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useProjectStore } from "@/lib/store";
import { isBlocked, sampleSolved, type SolvedFlow } from "@/lib/flow";

const COUNT = 520;

/** Seeds a steady stream of particles through the modelled flow field. */
function seed(flow: SolvedFlow, arr: Float32Array, i: number) {
  for (let tries = 0; tries < 12; tries++) {
    const x = flow.min_x + Math.random() * (flow.max_x - flow.min_x);
    const z = flow.min_z + Math.random() * (flow.max_z - flow.min_z);
    if (isBlocked(flow, x, z)) continue;
    arr[i * 3] = x;
    arr[i * 3 + 1] = 0.7 + Math.random() * 1.4;
    arr[i * 3 + 2] = z;
    return;
  }
}

export default function AirflowField({ flow }: { flow: SolvedFlow }) {
  const show = useProjectStore((s) => s.showFlow);
  const mode = useProjectStore((s) => s.flowMode);
  const attrRef = useRef<THREE.BufferAttribute>(null);
  const positions = useMemo(() => {
    const arr = new Float32Array(COUNT * 3);
    for (let i = 0; i < COUNT; i++) seed(flow, arr, i);
    return arr;
  }, [flow]);
  const age = useRef(new Float32Array(COUNT).map(() => Math.random() * 6));

  useFrame((_, rawDt) => {
    if (!show || mode !== "particles" || !attrRef.current) return;
    const dt = Math.min(rawDt, 0.05);
    const arr = attrRef.current.array as Float32Array;
    for (let i = 0; i < COUNT; i++) {
      const x = arr[i * 3];
      const z = arr[i * 3 + 2];
      const [u, w] = sampleSolved(flow, x, z);
      const k = 1.9;
      arr[i * 3] = x + u * k * dt;
      arr[i * 3 + 2] = z + w * k * dt;
      age.current[i] += dt;
      const out =
        arr[i * 3] < flow.min_x ||
        arr[i * 3] > flow.max_x ||
        arr[i * 3 + 2] < flow.min_z ||
        arr[i * 3 + 2] > flow.max_z ||
        isBlocked(flow, arr[i * 3], arr[i * 3 + 2]) ||
        age.current[i] > 7;
      if (out) {
        seed(flow, arr, i);
        age.current[i] = 0;
      }
    }
    attrRef.current.needsUpdate = true;
  });

  if (!show || mode !== "particles") return null;
  return (
    <points frustumCulled={false}>
      <bufferGeometry>
        <bufferAttribute ref={attrRef} attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        size={0.14}
        color="#7fe3ff"
        transparent
        opacity={0.5}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        sizeAttenuation
      />
    </points>
  );
}
