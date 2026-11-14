"use client";

import { useMemo } from "react";
import * as THREE from "three";
import type { SceneGraph, Vec2 } from "@/lib/types";
import { ZONE_COLORS, type DerivedGeometry } from "@/lib/sceneMath";
import { useProjectStore } from "@/lib/store";
import { pointInPolygon } from "@/lib/zones";

function shapeFromPolygon(polygon: Vec2[]): THREE.Shape {
  const shape = new THREE.Shape();
  polygon.forEach(([x, z], i) => {
    if (i === 0) shape.moveTo(x, z);
    else shape.lineTo(x, z);
  });
  shape.closePath();
  return shape;
}

function flatGeometry(polygon: Vec2[]): THREE.BufferGeometry {
  const geo = new THREE.ShapeGeometry(shapeFromPolygon(polygon));
  geo.rotateX(Math.PI / 2);
  return geo;
}

function ObjectMesh({ obj }: { obj: SceneGraph["objects"][number] }) {
  const [w, h, d] = obj.size;
  const isCylinder = obj.category === "tank" || obj.category === "fan";
  return (
    <group position={[obj.position[0], obj.position[1], obj.position[2]]} rotation={[0, obj.rotation_y, 0]}>
      <mesh castShadow receiveShadow>
        {isCylinder ? (
          <cylinderGeometry args={[Math.min(w, d) / 2, Math.min(w, d) / 2, h, 24]} />
        ) : (
          <boxGeometry args={[w, h, d]} />
        )}
        <meshStandardMaterial
          color={obj.color}
          roughness={obj.category === "machine" ? 0.55 : 0.85}
          metalness={obj.category === "machine" || obj.category === "tank" ? 0.25 : 0.05}
        />
      </mesh>
      {obj.heat === "high" && (
        <mesh position={[0, h / 2 + 0.04, 0]}>
          <boxGeometry args={[Math.min(w, 1.2), 0.05, Math.min(d, 1.2)]} />
          <meshStandardMaterial color="#f07167" emissive="#f07167" emissiveIntensity={0.6} />
        </mesh>
      )}
    </group>
  );
}

export default function SceneBuilder({
  scene,
  geometry,
  hideObjectsIn,
}: {
  scene: SceneGraph;
  geometry: DerivedGeometry;
  hideObjectsIn?: Vec2[] | null;
}) {
  const showCeiling = useProjectStore((s) => s.showCeiling);
  const ceiling = scene.ceiling_height;

  const floorGeo = useMemo(() => flatGeometry(scene.footprint), [scene.footprint]);
  const ceilingGeo = useMemo(() => flatGeometry(scene.footprint), [scene.footprint]);

  const zoneGeos = useMemo(
    () => scene.zones.map((z) => flatGeometry(z.polygon)),
    [scene.zones],
  );

  // Inside a photoreal zone the splat already shows the real equipment, so the
  // procedural stand-ins there would double up.
  const allObjects = useMemo(() => {
    const all = [...scene.objects, ...scene.existing_ventilation];
    if (!hideObjectsIn || hideObjectsIn.length < 3) return all;
    return all.filter((obj) => !pointInPolygon(hideObjectsIn, obj.position[0], obj.position[2]));
  }, [scene.objects, scene.existing_ventilation, hideObjectsIn]);

  return (
    <group>
      {/* floor */}
      <mesh geometry={floorGeo} receiveShadow position={[0, -0.02, 0]}>
        <meshStandardMaterial color="#242c35" roughness={0.95} metalness={0.05} side={THREE.DoubleSide} />
      </mesh>

      {/* zone tints */}
      {scene.zones.map((zone, i) => (
        <mesh key={zone.id} geometry={zoneGeos[i]} position={[0, 0.02, 0]} renderOrder={1}>
          <meshBasicMaterial
            color={ZONE_COLORS[i % ZONE_COLORS.length]}
            transparent
            opacity={0.07}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      ))}

      {/* walls */}
      {geometry.wallParts.map((part, i) =>
        part.kind === "glass" ? (
          <mesh key={`g-${i}`} position={part.position} rotation={[0, part.rotationY, 0]}>
            <boxGeometry args={part.size} />
            <meshStandardMaterial
              color="#8fd8ef"
              transparent
              opacity={0.22}
              roughness={0.1}
              metalness={0.4}
              side={THREE.DoubleSide}
            />
          </mesh>
        ) : (
          <mesh key={`w-${i}`} position={part.position} rotation={[0, part.rotationY, 0]} castShadow receiveShadow>
            <boxGeometry args={part.size} />
            <meshStandardMaterial color="#b7c0c9" roughness={0.92} metalness={0.04} />
          </mesh>
        ),
      )}

      {/* ceiling */}
      {showCeiling && (
        <mesh geometry={ceilingGeo} position={[0, ceiling, 0]} receiveShadow>
          <meshStandardMaterial color="#0c1218" roughness={1} side={THREE.DoubleSide} />
        </mesh>
      )}

      {/* equipment */}
      {allObjects.map((obj) => (
        <ObjectMesh key={obj.id} obj={obj} />
      ))}

      {/* ventilation candidate markers (Phase 2 entry points) */}
      {scene.vent_candidates.map((vc) => (
        <mesh key={vc.id} position={[vc.position[0], vc.position[1], vc.position[2]]}>
          <cylinderGeometry args={[0.42, 0.42, 0.16, 20]} />
          <meshStandardMaterial
            color="#f5a524"
            emissive="#f5a524"
            emissiveIntensity={0.5}
            transparent
            opacity={0.55}
          />
        </mesh>
      ))}

      {/* spawn marker */}
      <mesh
        position={[scene.spawn.position[0], 0.04, scene.spawn.position[2]]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <ringGeometry args={[0.45, 0.62, 32]} />
        <meshBasicMaterial color="#f5a524" transparent opacity={0.5} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}
