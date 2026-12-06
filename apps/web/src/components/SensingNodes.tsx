"use client";

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { SceneGraph } from "@/lib/types";
import { useSensingStore, type SensingNode } from "@/lib/sensing";

const clamp = THREE.MathUtils.clamp;

/** One node pin: stem to the sensor height, bead, beacon and floor ring.
 *  The pin scales with camera distance so it stays readable from the overview
 *  without turning into a billboard inside the room. */
function NodePin({ node, limit }: { node: SensingNode; limit: number }) {
  const group = useRef<THREE.Group>(null);
  const halo = useRef<THREE.Mesh>(null);
  const t = node.temp_c;
  const color =
    t == null ? "#5b6b7c" : t > limit ? "#f07167" : t > limit - 1.5 ? "#f5a524" : "#35c9d8";
  const hot = node.hotspot_after;

  useFrame(({ camera, clock }) => {
    const g = group.current;
    if (!g) return;
    const d = camera.position.distanceTo(g.position);
    g.scale.setScalar(clamp(d / 42, 0.75, 3.2));
    if (halo.current) halo.current.scale.setScalar(1 + Math.sin(clock.elapsedTime * 3) * 0.18);
  });

  return (
    <group position={[node.x, 0, node.z]}>
      <mesh position={[0, node.height_m / 2, 0]}>
        <cylinderGeometry args={[0.022, 0.022, node.height_m, 8]} />
        <meshStandardMaterial color="#4b5a69" roughness={0.7} metalness={0.3} />
      </mesh>
      <group ref={group} position={[0, node.height_m, 0]}>
        <mesh>
          <sphereGeometry args={[0.22, 18, 14]} />
          <meshStandardMaterial color={color} emissive={color} emissiveIntensity={2.2} />
        </mesh>
        <mesh position={[0, 0.95, 0]}>
          <cylinderGeometry args={[0.045, 0.045, 1.9, 8]} />
          <meshBasicMaterial color={color} transparent opacity={0.3} depthWrite={false} />
        </mesh>
        {hot && (
          <mesh ref={halo}>
            <sphereGeometry args={[0.5, 16, 12]} />
            <meshBasicMaterial color={color} transparent opacity={0.22} depthWrite={false} />
          </mesh>
        )}
      </group>
      <mesh position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.5, 0.66, 28]} />
        <meshBasicMaterial color={color} transparent opacity={hot ? 0.95 : 0.5} />
      </mesh>
    </group>
  );
}

/** Pilot zone markers: ten nodes in the CAD twin frame plus the extract fan. */
export default function SensingNodes({ scene }: { scene: SceneGraph }) {
  const state = useSensingStore((s) => s.state);
  const ring = useRef<THREE.Mesh>(null);
  const fanGroup = useRef<THREE.Group>(null);

  useFrame(({ camera }, dt) => {
    if (ring.current) ring.current.rotation.z += dt * 2.2;
    if (fanGroup.current) {
      const d = camera.position.distanceTo(fanGroup.current.position);
      fanGroup.current.scale.setScalar(clamp(d / 42, 0.8, 2.6));
    }
  });

  // Coordinates come from the traced twin frame, so only draw on that twin.
  if (!state || !scene.zones.some((z) => z.id === "zone-019")) return null;
  const limit = state.pilot.threshold_c;

  return (
    <group>
      {state.nodes.map((n) => (
        <NodePin key={n.id} node={n} limit={limit} />
      ))}
      <group ref={fanGroup} position={[state.fan.x, 0, state.fan.z]}>
        <mesh position={[0, 0.6, 0]}>
          <cylinderGeometry args={[0.35, 0.35, 0.9, 16]} />
          <meshStandardMaterial color="#2a3946" roughness={0.5} metalness={0.6} />
        </mesh>
        <mesh ref={ring} position={[0, 1.15, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.3, 0.42, 28, 1, 0, Math.PI * 1.2]} />
          <meshBasicMaterial
            color={state.fan.on ? "#4ade80" : "#6b7c8c"}
            transparent
            opacity={state.fan.on ? 0.95 : 0.35}
            side={THREE.DoubleSide}
          />
        </mesh>
      </group>
    </group>
  );
}