"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { AIR, SOLID, SPACE } from "@/lib/thermal/solver";
import type { ShedSpec, WallFace } from "@/lib/thermal/types";
import { Worker, type FanSpeedRef } from "./Shed";

/**
 * Renders a plan-derived zone exactly as the solver sees it: wall cells that bound the room,
 * door/window cells (cyan = outdoors, amber = neighbouring room), equipment by heat class,
 * and fans in the wall faces they occupy.
 */
export function ZoneModel({ spec, cellType, cutaway, speeds }: {
  spec: ShedSpec; cellType: Uint8Array; cutaway: boolean; speeds: FanSpeedRef;
}) {
  const { L: NX, H: NY, W: NZ } = spec;
  const plan = spec.plan!;
  const c = (i: number, j: number, k: number) => i + NX * (j + NY * k);

  const { walls, doorsOut, doorsIn } = useMemo(() => {
    const walls: number[] = [], doorsOut: number[] = [], doorsIn: number[] = [];
    const ex = spec.grid?.spaceExcess;
    for (let k = 0; k < NZ; k++)
      for (let j = 0; j < NY; j++)
        for (let i = 0; i < NX; i++) {
          const q = c(i, j, k);
          const t = cellType[q];
          if (t === AIR) continue;
          const touches = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([di, dk]) => {
            const a = i + di, b = k + dk;
            return a >= 0 && b >= 0 && a < NX && b < NZ && cellType[c(a, j, b)] === AIR;
          });
          if (!touches) continue;
          if (t === SOLID) walls.push(q);
          else if (t === SPACE) ((ex?.[q] ?? 0) > 0 ? doorsIn : doorsOut).push(q);
        }
    return { walls, doorsOut, doorsIn };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cellType, NX, NY, NZ]);

  const floorGeo = useMemo(() => {
    const s = new THREE.Shape();
    plan.polygon.forEach(([x, z], n) => (n ? s.lineTo(x, -z) : s.moveTo(x, -z)));
    const g = new THREE.ShapeGeometry(s);
    g.rotateX(-Math.PI / 2);
    return g;
  }, [plan.polygon]);

  return (
    <group>
      <mesh geometry={floorGeo} position={[0, 0.001, 0]} receiveShadow>
        <meshStandardMaterial color="#8d9092" roughness={0.95} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[NX / 2, -0.03, NZ / 2]} receiveShadow>
        <planeGeometry args={[NX + 80, NZ + 80]} />
        <meshStandardMaterial color="#2a2d2f" roughness={1} />
      </mesh>
      <CellBlocks cells={walls} NX={NX} NY={NY} color="#b9b3a8" lowColor="#7a6a5c" opacityHigh={cutaway ? 0.12 : 0.9} cutHeight={cutaway ? 2 : NY} />
      <CellBlocks cells={doorsOut} NX={NX} NY={NY} color="#38d3e2" lowColor="#38d3e2" opacityHigh={0.35} cutHeight={NY} emissive />
      <CellBlocks cells={doorsIn} NX={NX} NY={NY} color="#f5a524" lowColor="#f5a524" opacityHigh={0.3} cutHeight={NY} emissive />
      {plan.equipment.map((e) => {
        const b = e.box;
        const hot = e.convW + e.radW >= 10000;
        const warm = e.convW + e.radW >= 1500;
        return (
          <group key={e.id}>
            <mesh position={[(b.x0 + b.x1) / 2, (b.y1 - b.y0) / 2, (b.z0 + b.z1) / 2]} castShadow receiveShadow>
              <boxGeometry args={[Math.max(0.4, b.x1 - b.x0 - 0.1), Math.max(0.4, b.y1 - b.y0), Math.max(0.4, b.z1 - b.z0 - 0.1)]} />
              <meshStandardMaterial color={hot ? "#4a4f55" : warm ? "#6c7680" : "#8b97a3"} metalness={0.4} roughness={0.6} />
            </mesh>
            {hot && (
              <>
                <mesh position={[(b.x0 + b.x1) / 2, b.y1 - b.y0 + 0.03, (b.z0 + b.z1) / 2]}>
                  <boxGeometry args={[(b.x1 - b.x0) * 0.6, 0.04, (b.z1 - b.z0) * 0.6]} />
                  <meshStandardMaterial color="#ff7a1a" emissive="#ff5a00" emissiveIntensity={2.5} />
                </mesh>
                <pointLight position={[(b.x0 + b.x1) / 2, b.y1 - b.y0 + 1, (b.z0 + b.z1) / 2]} color="#ff7a2a" intensity={6} distance={7} />
              </>
            )}
          </group>
        );
      })}
      {spec.stations.map((st) => <Worker key={st.id} st={st} spec={spec} />)}
      {spec.fans.map((f) => f.wallFaces?.map((wf, n) => <WallFan key={`${f.id}-${n}`} id={f.id} face={wf} proposed={!!f.proposed} speeds={speeds} />))}
    </group>
  );
}

function CellBlocks({ cells, NX, NY, color, lowColor, opacityHigh, cutHeight, emissive = false }: {
  cells: number[]; NX: number; NY: number; color: string; lowColor: string; opacityHigh: number; cutHeight: number; emissive?: boolean;
}) {
  const low = useRef<THREE.InstancedMesh>(null);
  const high = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    const o = new THREE.Object3D();
    let nl = 0, nh = 0;
    for (const q of cells) {
      const i = q % NX, j = Math.floor(q / NX) % NY, k = Math.floor(q / (NX * NY));
      o.position.set(i + 0.5, j + 0.5, k + 0.5);
      o.updateMatrix();
      if (j < 2) low.current?.setMatrixAt(nl++, o.matrix);
      else if (j < cutHeight) high.current?.setMatrixAt(nh++, o.matrix);
    }
    if (low.current) { low.current.count = nl; low.current.instanceMatrix.needsUpdate = true; }
    if (high.current) { high.current.count = nh; high.current.instanceMatrix.needsUpdate = true; }
  }, [cells, NX, NY, cutHeight]);
  return (
    <group>
      <instancedMesh ref={low} args={[undefined, undefined, Math.max(1, cells.length)]} castShadow receiveShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color={lowColor} roughness={0.9} transparent={emissive} opacity={emissive ? opacityHigh : 1}
          emissive={emissive ? color : "#000"} emissiveIntensity={emissive ? 0.6 : 0} depthWrite={!emissive} />
      </instancedMesh>
      <instancedMesh ref={high} args={[undefined, undefined, Math.max(1, cells.length)]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color={color} roughness={0.8} transparent opacity={opacityHigh} depthWrite={opacityHigh > 0.5}
          emissive={emissive ? color : "#000"} emissiveIntensity={emissive ? 0.6 : 0} />
      </instancedMesh>
    </group>
  );
}

function WallFan({ id, face, proposed, speeds }: { id: string; face: WallFace; proposed: boolean; speeds: FanSpeedRef }) {
  const rotor = useRef<THREE.Group>(null);
  useFrame((_, dt) => { if (rotor.current) rotor.current.rotation.z += dt * (speeds.current[id] ?? 0) * 22; });
  const pos: [number, number, number] = face.axis === 0 ? [face.i, face.j + 0.5, face.k + 0.5] : [face.i + 0.5, face.j + 0.5, face.k];
  const yaw = face.axis === 0 ? Math.PI / 2 : 0;
  const col = proposed ? "#38d3e2" : "#9aa6ae";
  return (
    <group position={pos} rotation={[0, yaw, 0]}>
      <mesh><boxGeometry args={[1.0, 1.0, 0.12]} /><meshStandardMaterial color={col} metalness={0.5} roughness={0.4} transparent opacity={0.55} /></mesh>
      <mesh><torusGeometry args={[0.42, 0.05, 8, 28]} /><meshStandardMaterial color="#2a2f35" /></mesh>
      <group ref={rotor}>
        {Array.from({ length: 5 }, (_, n) => (
          <mesh key={n} rotation={[0, 0, (n * 2 * Math.PI) / 5]}><boxGeometry args={[0.14, 0.75, 0.02]} /><meshStandardMaterial color="#d7dde2" metalness={0.7} /></mesh>
        ))}
      </group>
    </group>
  );
}
