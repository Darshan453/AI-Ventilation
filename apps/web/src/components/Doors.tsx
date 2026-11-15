"use client";

import { useMemo, useState } from "react";
import * as THREE from "three";
import { doorAxis, type DoorFlow } from "@/lib/doorflow";
import { useProjectStore } from "@/lib/store";
import type { TwinDoor } from "@/lib/types";

const LEAF_H = 2.1;
const LEAF_T = 0.07;

function leafBox(
  door: TwinDoor,
  open: boolean,
): { position: [number, number, number]; rotationY: number; length: number } {
  const [ux, uz] = doorAxis(door);
  const hingeX = door.mid[0] - (ux * door.width) / 2;
  const hingeZ = door.mid[1] - (uz * door.width) / 2;
  // Closed: the leaf sits in the wall. Open: it swings 90° into the -n room,
  // the way a real door leaf leaves the doorway.
  const endX = open ? door.mid[0] - (ux * door.width) / 2 - door.n[0] * door.width : door.mid[0] + (ux * door.width) / 2;
  const endZ = open ? door.mid[1] - (uz * door.width) / 2 - door.n[1] * door.width : door.mid[1] + (uz * door.width) / 2;
  const dx = endX - hingeX;
  const dz = endZ - hingeZ;
  const length = Math.hypot(dx, dz) || 0.1;
  return {
    position: [hingeX + dx / 2, LEAF_H / 2, hingeZ + dz / 2],
    rotationY: -Math.atan2(dz, dx),
    length,
  };
}

function Arrow({
  x,
  z,
  dir,
  color,
  len = 0.55,
}: {
  x: number;
  z: number;
  dir: [number, number];
  color: string;
  len?: number;
}) {
  const quat = useMemo(
    () =>
      new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        new THREE.Vector3(dir[0], 0, dir[1]).normalize(),
      ),
    [dir],
  );
  return (
    <group position={[x, 1.15, z]} quaternion={quat}>
      <mesh position={[0, len / 2, 0]}>
        <coneGeometry args={[0.075, len, 8]} />
        <meshBasicMaterial color={color} transparent opacity={0.9} />
      </mesh>
    </group>
  );
}

export default function Doors({ doors, flows }: { doors: TwinDoor[]; flows: DoorFlow[] }) {
  const closed = useProjectStore((s) => s.closedDoors);
  const toggleDoor = useProjectStore((s) => s.toggleDoor);
  const showFlow = useProjectStore((s) => s.showFlow);
  const [hover, setHover] = useState<string | null>(null);
  const byId = useMemo(() => new Map(flows.map((f) => [f.id, f])), [flows]);

  return (
    <group>
      {doors.map((door) => {
        const open = !closed[door.id];
        const leaf = leafBox(door, open);
        const hot = hover === door.id;
        const flow = byId.get(door.id);
        const [ux, uz] = doorAxis(door);
        const dir: [number, number] = [door.n[0] * (flow?.warmSign ?? 1), door.n[1] * (flow?.warmSign ?? 1)];
        return (
          <group key={door.id}>
            <mesh
              position={leaf.position}
              rotation={[0, leaf.rotationY, 0]}
              onClick={(e) => {
                e.stopPropagation();
                toggleDoor(door.id);
              }}
              onPointerOver={(e) => {
                e.stopPropagation();
                setHover(door.id);
                document.body.style.cursor = "pointer";
              }}
              onPointerOut={() => {
                setHover(null);
                document.body.style.cursor = "";
              }}
            >
              <boxGeometry args={[leaf.length, LEAF_H, LEAF_T]} />
              <meshStandardMaterial
                color={open ? "#f5a524" : "#334155"}
                emissive={hot ? "#f5a524" : "#000000"}
                emissiveIntensity={hot ? 0.45 : 0}
                transparent
                opacity={open ? 0.55 : 0.95}
                roughness={0.6}
              />
            </mesh>
            {/* Hinge post reads as a doorway from across the hall. */}
            <mesh position={[door.mid[0] - ux * (door.width / 2), 1.15, door.mid[1] - uz * (door.width / 2)]}>
              <boxGeometry args={[0.12, 2.3, 0.12]} />
              <meshStandardMaterial color="#a1660f" />
            </mesh>
            {showFlow && flow?.open && flow.q_m3h > 0 &&
              [1, -1].map((sgn) => {
                const cx = door.mid[0] - dir[0] * 0.15 * sgn + ux * 0.22 * sgn;
                const cz = door.mid[1] - dir[1] * 0.15 * sgn + uz * 0.22 * sgn;
                return (
                  <Arrow
                    key={sgn}
                    x={cx}
                    z={cz}
                    dir={[dir[0] * sgn, dir[1] * sgn]}
                    color={sgn > 0 ? "#f5a524" : "#35c9d8"}
                    len={0.45 + 0.5 * Math.min(1, flow.speed)}
                  />
                );
              })}
          </group>
        );
      })}
    </group>
  );
}
