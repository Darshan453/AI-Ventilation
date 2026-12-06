"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { FlowDevice } from "@/lib/flow";

const LABEL_KWH = "0.75 kW";
const LABEL_CMH = "3,000 m³/h";

function useLabelTexture(text: string, sub: string, accent: string) {
  return useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 160;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "rgba(8,12,17,0.86)";
    ctx.beginPath();
    ctx.roundRect(8, 8, 496, 144, 18);
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.fillStyle = accent;
    ctx.font = "700 30px ui-monospace, Menlo, monospace";
    ctx.fillText(text, 256, 66);
    ctx.fillStyle = "#9fb3c8";
    ctx.font = "400 25px ui-monospace, Menlo, monospace";
    ctx.fillText(sub, 256, 112);
    const texture = new THREE.CanvasTexture(canvas);
    texture.anisotropy = 4;
    return texture;
  }, [text, sub, accent]);
}

function MarkerLabel({
  text,
  sub,
  y,
  accent,
}: {
  text: string;
  sub: string;
  y: number;
  accent: string;
}) {
  const texture = useLabelTexture(text, sub, accent);
  useEffect(() => () => texture?.dispose(), [texture]);
  if (!texture) return null;
  return (
    <sprite position={[0, y, 0]} scale={[2.8, 0.88, 1]}>
      <spriteMaterial map={texture} transparent depthWrite={false} toneMapped={false} />
    </sprite>
  );
}

function Marker({
  device,
  ghost,
  note,
}: {
  device: FlowDevice;
  ghost?: boolean;
  note?: string;
}) {
  const ring = useRef<THREE.MeshBasicMaterial>(null);
  const phase = useMemo(() => Math.random() * Math.PI * 2, []);
  const extract = device.kind === "extract";
  // Un-applied suggestions read amber and see-through; placed hardware is cyan.
  const color = ghost ? "#f5a524" : "#7fe3ff";
  const opacity = ghost ? 0.5 : 1;

  useFrame(({ clock }) => {
    if (ring.current) {
      ring.current.opacity = (ghost ? 0.55 : 0.4) + 0.35 * (0.5 + 0.5 * Math.sin(clock.elapsedTime * 1.8 + phase));
    }
  });

  return (
    <group position={[device.x, 0, device.z]}>
      {extract ? (
        <>
          <mesh position={[0, 4.5, 0]}>
            <cylinderGeometry args={[0.3, 0.3, 3.6, 14, 1, true]} />
            <meshStandardMaterial
              color="#4a5a6b"
              metalness={0.5}
              roughness={0.5}
              side={THREE.DoubleSide}
              transparent={ghost}
              opacity={opacity}
            />
          </mesh>
          <mesh position={[0, 2.55, 0]}>
            <coneGeometry args={[0.62, 0.5, 20, 1, true]} />
            <meshStandardMaterial
              color={color}
              emissive={color}
              emissiveIntensity={0.35}
              roughness={0.4}
              side={THREE.DoubleSide}
              transparent={ghost}
              opacity={opacity}
            />
          </mesh>
          <MarkerLabel
            text={ghost ? "SUGGESTED EXTRACT" : "PROPOSED EXTRACT"}
            sub={note ?? `${LABEL_CMH} · local capture`}
            y={1.95}
            accent={color}
          />
        </>
      ) : (
        <>
          <mesh position={[0, 1.5, 0]}>
            <cylinderGeometry args={[0.06, 0.06, 1.5, 6]} />
            <meshStandardMaterial color="#5b6b7c" roughness={0.6} metalness={0.4} transparent={ghost} opacity={opacity} />
          </mesh>
          <mesh position={[0, 2.05, 0]} rotation={[0, -device.yaw, 0]}>
            <boxGeometry args={[0.9, 0.8, 0.5]} />
            <meshStandardMaterial
              color={color}
              emissive={color}
              emissiveIntensity={ghost ? 0.6 : 0.28}
              roughness={0.45}
              transparent={ghost}
              opacity={opacity}
            />
          </mesh>
          <MarkerLabel
            text={ghost ? "SUGGESTED SUPPLY FAN" : "PROPOSED SUPPLY FAN"}
            sub={note ?? `${LABEL_KWH} · ${LABEL_CMH}`}
            y={3.1}
            accent={color}
          />
        </>
      )}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.06, 0]}>
        <ringGeometry args={[0.6, 0.76, 40]} />
        <meshBasicMaterial ref={ring} color={color} transparent opacity={0.6} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
    </group>
  );
}

/** Advisor suggestions (ghost, not installed) and vents already on the floor. */
export default function ProposedDevices({
  devices,
  proposed,
}: {
  devices: FlowDevice[];
  proposed?: { device: FlowDevice; note: string } | null;
}) {
  if (!devices.length && !proposed) return null;
  return (
    <group>
      {devices.map((d) => (
        <Marker key={d.id} device={d} />
      ))}
      {proposed && <Marker key={proposed.device.id} device={proposed.device} ghost note={proposed.note} />}
    </group>
  );
}
