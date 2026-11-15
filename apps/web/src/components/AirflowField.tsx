"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useProjectStore } from "@/lib/store";
import { isBlocked, sampleSolved, type SolvedFlow } from "@/lib/flow";

const COUNT = 1200;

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

/** Tracer particles: they keep moving in both line and dot mode, so the field never looks frozen. */
export default function AirflowField({ flow }: { flow: SolvedFlow }) {
  const show = useProjectStore((s) => s.showFlow);
  const attrRef = useRef<THREE.BufferAttribute>(null);
  const positions = useMemo(() => {
    const arr = new Float32Array(COUNT * 3);
    for (let i = 0; i < COUNT; i++) seed(flow, arr, i);
    return arr;
  }, [flow]);
  const age = useRef(new Float32Array(COUNT).map(() => Math.random() * 6));
  // Soft round sprite: square points read as rendering glitches from above.
  const sprite = useMemo(() => {
    if (typeof document === "undefined") return null;
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const g = c.getContext("2d");
    if (!g) return null;
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, "rgba(255,255,255,1)");
    grd.addColorStop(0.35, "rgba(255,255,255,0.55)");
    grd.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  }, []);

  useFrame((_, rawDt) => {
    if (!show || !attrRef.current) return;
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

  if (!show) return null;
  return (
    <points frustumCulled={false}>
      <bufferGeometry>
        <bufferAttribute ref={attrRef} attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        map={sprite ?? undefined}
        alphaTest={0.01}
        size={0.1}
        color="#7fe3ff"
        transparent
        opacity={0.6}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        sizeAttenuation
      />
    </points>
  );
}
