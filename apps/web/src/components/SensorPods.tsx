"use client";

import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { useProjectStore } from "@/lib/store";
import type { VentSensor } from "@/lib/types";

const NEAR_RADIUS = 3.2;

function bandColor(exposure: number) {
  if (exposure >= 0.7) return "#f07167";
  if (exposure >= 0.55) return "#f5a524";
  return "#4ade80";
}

/**
 * Sensor pods on the equipment. Walking within a few metres opens the live
 * card for that machine; clicking a pod opens it from anywhere.
 */
export default function SensorPods({ sensors }: { sensors: VentSensor[] }) {
  const camera = useThree((s) => s.camera);
  const setNearSensor = useProjectStore((s) => s.setNearSensor);
  const nearRef = useRef<string | null>(null);

  useEffect(() => {
    nearRef.current = null;
    setNearSensor(null);
  }, [sensors, setNearSensor]);

  useFrame(() => {
    // Only walking near a machine opens its card; the overhead view stays clear.
    if (!useProjectStore.getState().locked) {
      if (nearRef.current !== null) {
        nearRef.current = null;
        setNearSensor(null);
      }
      return;
    }
    let best: string | null = null;
    let bestDist = NEAR_RADIUS;
    for (const s of sensors) {
      const d = Math.hypot(camera.position.x - s.position[0], camera.position.z - s.position[2]);
      if (d < bestDist) {
        bestDist = d;
        best = s.id;
      }
    }
    if (best !== nearRef.current) {
      nearRef.current = best;
      setNearSensor(best);
    }
  });

  return (
    <group>
      {sensors.map((s) => {
        const [x, y, z] = s.position;
        const color = bandColor(s.baseline.exposure);
        return (
          <group
            key={s.id}
            position={[x, 0, z]}
            onClick={(e) => {
              e.stopPropagation();
              setNearSensor(s.id);
            }}
          >
            <mesh position={[0, 0.55, 0]}>
              <cylinderGeometry args={[0.025, 0.025, 1.1, 6]} />
              <meshStandardMaterial color="#5b6b7c" roughness={0.6} metalness={0.4} />
            </mesh>
            <mesh position={[0, y, 0]}>
              <sphereGeometry args={[0.085, 12, 10]} />
              <meshStandardMaterial color={color} emissive={color} emissiveIntensity={1.1} />
            </mesh>
            <mesh position={[0, 1.31, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry args={[0.18, 0.24, 24]} />
              <meshBasicMaterial color={color} transparent opacity={0.45} side={THREE.DoubleSide} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}
