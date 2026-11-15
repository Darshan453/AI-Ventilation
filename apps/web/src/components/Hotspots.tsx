"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useProjectStore } from "@/lib/store";
import type { ZoneStat } from "@/lib/advisor";

function Halo({ x, z, radius, hot }: { x: number; z: number; radius: number; hot: boolean }) {
  const ring = useRef<THREE.MeshBasicMaterial>(null);
  const disc = useRef<THREE.MeshBasicMaterial>(null);
  const phase = useMemo(() => Math.random() * Math.PI * 2, []);
  const color = hot ? "#f07167" : "#f5a524";

  useFrame(({ clock }) => {
    const pulse = 0.5 + 0.5 * Math.sin(clock.elapsedTime * 1.6 + phase);
    if (ring.current) ring.current.opacity = 0.45 + pulse * 0.35;
    if (disc.current) disc.current.opacity = 0.06 + pulse * 0.06;
  });

  return (
    <group position={[x, 0, z]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]}>
        <ringGeometry args={[radius * 0.9, radius, 56]} />
        <meshBasicMaterial
          ref={ring}
          color={color}
          transparent
          opacity={0.6}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]}>
        <circleGeometry args={[radius * 0.9, 48]} />
        <meshBasicMaterial ref={disc} color={color} transparent opacity={0.1} depthWrite={false} />
      </mesh>
    </group>
  );
}

/** Still-air halos on the floor, sized by the modelled dead area they mark. */
export default function Hotspots({ stats }: { stats: ZoneStat[] }) {
  const show = useProjectStore((s) => s.showFlow);
  const focus = useProjectStore((s) => s.focusZone);

  const marks = useMemo(() => {
    const ranked = stats
      .filter((s) => s.deadShare >= 0.08 && s.deadCentre)
      .sort((a, b) => b.deadShare - a.deadShare)
      .slice(0, 4);
    const focused = focus ? stats.find((s) => s.id === focus) : null;
    if (focused && focused.deadCentre && !ranked.includes(focused)) ranked.push(focused);
    return ranked.map((s) => ({
      id: s.id,
      x: s.deadCentre!.x,
      z: s.deadCentre!.z,
      radius: Math.min(4.2, Math.max(1.3, Math.sqrt(s.deadM2 / Math.PI))),
      hot: s.deadShare >= 0.25,
    }));
  }, [stats, focus]);

  if (!show || !marks.length) return null;
  return (
    <group>
      {marks.map((m) => (
        <Halo key={m.id} x={m.x} z={m.z} radius={m.radius} hot={m.hot} />
      ))}
    </group>
  );
}
