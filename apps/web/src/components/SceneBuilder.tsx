"use client";

import { useMemo, type ReactNode } from "react";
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

/** Concrete slab with a 6 m tile grid, so the floor reads as a real surface at
 *  a glance instead of one flat colour. */
function useSlabTexture() {
  return useMemo(() => {
    const size = 256;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#d8dee4";
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 2400; i++) {
      const a = Math.random() * 0.05;
      ctx.fillStyle = `rgba(120,132,145,${a.toFixed(3)})`;
      ctx.fillRect(Math.random() * size, Math.random() * size, 2, 2);
    }
    ctx.strokeStyle = "rgba(90,105,120,0.22)";
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, size - 2, size - 2);
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    // ShapeGeometry UVs are world metres, so a 1/6 repeat lays a 6 m slab grid.
    tex.repeat.set(1 / 6, 1 / 6);
    tex.anisotropy = 8;
    return tex;
  }, []);
}

function useZoneLabel(text: string) {
  return useMemo(() => {
    const w = 512;
    const h = 96;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "rgba(38,48,60,0.82)";
    ctx.font = "600 44px Inter, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const label = text.length > 22 ? `${text.slice(0, 21)}…` : text;
    ctx.fillText(label.toUpperCase(), w / 2, h / 2);
    const tex = new THREE.CanvasTexture(canvas);
    tex.anisotropy = 8;
    return tex;
  }, [text]);
}

function ZoneLabel({ polygon, name }: { polygon: Vec2[]; name: string }) {
  const tex = useZoneLabel(name);
  const [cx, cz] = useMemo(() => {
    let x = 0;
    let z = 0;
    for (const [px, pz] of polygon) {
      x += px;
      z += pz;
    }
    return [x / polygon.length, z / polygon.length];
  }, [polygon]);
  if (!tex) return null;
  const width = Math.min(14, Math.max(5, name.length * 0.62));
  return (
    <mesh position={[cx, 0.08, cz]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
      <planeGeometry args={[width, width * (96 / 512)]} />
      <meshBasicMaterial map={tex} transparent depthWrite={false} opacity={0.9} />
    </mesh>
  );
}

const CATEGORY_LOOK: Record<string, { body: string; accent: string; metal: number; rough: number }> = {
  machine: { body: "#5aa9e6", accent: "#2b3f4f", metal: 0.25, rough: 0.55 },
  tank: { body: "#f2b84b", accent: "#8a6420", metal: 0.35, rough: 0.45 },
  rack: { body: "#9fb3c8", accent: "#5b6b7d", metal: 0.4, rough: 0.6 },
  pallet: { body: "#d8a06a", accent: "#8a6035", metal: 0.0, rough: 0.9 },
  conveyor: { body: "#8b9aad", accent: "#4d5a6a", metal: 0.45, rough: 0.5 },
  duct: { body: "#c3ccd6", accent: "#7c8896", metal: 0.55, rough: 0.35 },
  fan: { body: "#79d0d8", accent: "#2f6d73", metal: 0.4, rough: 0.45 },
  hvac: { body: "#c9d6e2", accent: "#6f8093", metal: 0.45, rough: 0.4 },
  vent: { body: "#b9d7e8", accent: "#5f83a0", metal: 0.4, rough: 0.5 },
  workbench: { body: "#c58a5a", accent: "#6f4a2c", metal: 0.1, rough: 0.8 },
  electrical: { body: "#b49ce0", accent: "#5d4a85", metal: 0.2, rough: 0.6 },
  vehicle: { body: "#e08b7a", accent: "#7c4136", metal: 0.3, rough: 0.5 },
  column: { body: "#dde2e8", accent: "#8a949f", metal: 0.15, rough: 0.75 },
  reactor: { body: "#9ab7c9", accent: "#3f5d70", metal: 0.55, rough: 0.35 },
  boiler: { body: "#e6d3b3", accent: "#6b5a3e", metal: 0.35, rough: 0.5 },
  furnace: { body: "#d98880", accent: "#6e2f28", metal: 0.25, rough: 0.6 },
  chimney: { body: "#cfc7bb", accent: "#8d857a", metal: 0.15, rough: 0.8 },
  cooling_tower: { body: "#a8c4d4", accent: "#4d6b7d", metal: 0.35, rough: 0.5 },
  clarifier: { body: "#8fc0a9", accent: "#476b58", metal: 0.3, rough: 0.5 },
  scrubber: { body: "#b6a4d4", accent: "#5a4a7a", metal: 0.4, rough: 0.45 },
  bag_filter: { body: "#c2c9a8", accent: "#6a7250", metal: 0.3, rough: 0.55 },
  pump: { body: "#7fa6c9", accent: "#33506b", metal: 0.55, rough: 0.4 },
  dryer: { body: "#d7b98e", accent: "#7a5c34", metal: 0.45, rough: 0.45 },
  centrifuge: { body: "#9fb0c2", accent: "#4d5e70", metal: 0.5, rough: 0.4 },
  filter_press: { body: "#8e9aa8", accent: "#434d59", metal: 0.45, rough: 0.5 },
  transformer: { body: "#7f9a87", accent: "#3d5245", metal: 0.35, rough: 0.5 },
  generator: { body: "#c48c66", accent: "#5f3d28", metal: 0.4, rough: 0.5 },
  panel: { body: "#b49ce0", accent: "#5d4a85", metal: 0.2, rough: 0.6 },
  platform: { body: "#b9b2a4", accent: "#6f695d", metal: 0.15, rough: 0.85 },
  cold_room: { body: "#9fd3e6", accent: "#3f7488", metal: 0.2, rough: 0.45 },
  chiller: { body: "#a9d6d0", accent: "#417a74", metal: 0.4, rough: 0.45 },
  other: { body: "#a9b6c4", accent: "#5f6d7c", metal: 0.2, rough: 0.7 },
};

function ObjectMesh({ obj }: { obj: SceneGraph["objects"][number] }) {
  const [w, h, d] = obj.size;
  const look = CATEGORY_LOOK[obj.category] ?? CATEGORY_LOOK.other;
  const material = (color: string, metal = look.metal, rough = look.rough) => (
    <meshStandardMaterial color={color} metalness={metal} roughness={rough} />
  );

  let solid: ReactNode;
  switch (obj.category) {
    case "tank":
      solid = (
        <>
          <mesh castShadow receiveShadow>
            <cylinderGeometry args={[Math.min(w, d) / 2, Math.min(w, d) / 2, h, 28]} />
            {material(look.body, 0.4, 0.4)}
          </mesh>
          <mesh position={[0, h / 2 + 0.03, 0]} castShadow>
            <cylinderGeometry args={[Math.min(w, d) * 0.22, Math.min(w, d) * 0.22, 0.1, 20]} />
            {material(look.accent, 0.6, 0.35)}
          </mesh>
          <mesh position={[0, 0, 0]} castShadow>
            <torusGeometry args={[Math.min(w, d) / 2 + 0.02, 0.05, 8, 28]} />
            {material(look.accent, 0.6, 0.35)}
          </mesh>
        </>
      );
      break;
    case "fan":
      solid = (
        <>
          <mesh castShadow receiveShadow>
            <cylinderGeometry args={[Math.min(w, d) / 2, Math.min(w, d) / 2, 0.22, 24]} />
            {material(look.body, 0.4, 0.4)}
          </mesh>
          <mesh position={[0, 0.14, 0]} castShadow>
            <cylinderGeometry args={[Math.min(w, d) * 0.14, Math.min(w, d) * 0.14, 0.16, 16]} />
            {material(look.accent, 0.6, 0.3)}
          </mesh>
        </>
      );
      break;
    case "rack":
      solid = (
        <>
          {[0.35, 0.62, 0.9].map((f) => (
            <mesh key={f} position={[0, h * (f - 0.5), 0]} castShadow receiveShadow>
              <boxGeometry args={[w, 0.08, d]} />
              {material(look.body, 0.45, 0.55)}
            </mesh>
          ))}
          {[-1, 1].map((sx) =>
            [-1, 1].map((sz) => (
              <mesh key={`${sx}${sz}`} position={[(sx * w) / 2 - sx * 0.04, 0, (sz * d) / 2 - sz * 0.04]} castShadow>
                <boxGeometry args={[0.08, h, 0.08]} />
                {material(look.accent, 0.5, 0.5)}
              </mesh>
            )),
          )}
        </>
      );
      break;
    case "conveyor":
      solid = (
        <>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[w, Math.min(0.18, h), d]} />
            {material(look.accent, 0.5, 0.5)}
          </mesh>
          <mesh position={[0, Math.min(0.18, h) / 2 + 0.03, 0]} castShadow>
            <boxGeometry args={[w * 0.96, 0.06, d * 0.8]} />
            {material(look.body, 0.2, 0.7)}
          </mesh>
          {[-1, 1].map((s) => (
            <mesh key={s} position={[(s * w) / 2 - s * 0.4, -h / 2 + 0.04, 0]}>
              <boxGeometry args={[0.1, h, d * 0.7]} />
              {material(look.accent, 0.3, 0.6)}
            </mesh>
          ))}
        </>
      );
      break;
    case "pallet":
      solid = (
        <mesh castShadow receiveShadow>
          <boxGeometry args={[w, Math.min(0.16, h), d]} />
          {material(look.body, 0, 0.9)}
        </mesh>
      );
      break;
    case "workbench":
      solid = (
        <>
          <mesh position={[0, h / 2 - 0.05, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, 0.1, d]} />
            {material(look.body, 0.1, 0.8)}
          </mesh>
          {[-1, 1].map((sx) =>
            [-1, 1].map((sz) => (
              <mesh key={`${sx}${sz}`} position={[(sx * w) / 2 - sx * 0.08, -0.1, (sz * d) / 2 - sz * 0.08]} castShadow>
                <boxGeometry args={[0.08, h - 0.1, 0.08]} />
                {material(look.accent, 0.3, 0.6)}
              </mesh>
            )),
          )}
        </>
      );
      break;
    case "reactor": {
      const r = Math.min(w, d) * 0.44;
      solid = (
        <>
          <mesh position={[0, h * 0.05, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[r, r, h * 0.7, 28]} />
            {material(look.body, 0.6, 0.3)}
          </mesh>
          <mesh position={[0, h * 0.4, 0]} castShadow>
            <sphereGeometry args={[r, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
            {material(look.body, 0.6, 0.3)}
          </mesh>
          <mesh position={[0, -h * 0.32, 0]} castShadow>
            <cylinderGeometry args={[r * 1.06, r * 1.06, h * 0.08, 24]} />
            {material(look.accent, 0.5, 0.5)}
          </mesh>
          <mesh position={[0, h * 0.52, 0]} castShadow>
            <cylinderGeometry args={[r * 0.2, r * 0.2, h * 0.12, 16]} />
            {material(look.accent, 0.7, 0.35)}
          </mesh>
        </>
      );
      break;
    }
    case "boiler":
      solid = (
        <>
          <mesh position={[0, -h * 0.15, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, h * 0.55, d]} />
            {material(look.body, 0.35, 0.55)}
          </mesh>
          <mesh position={[0, h * 0.22, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[Math.min(d, h * 0.24) * 0.42, Math.min(d, h * 0.24) * 0.42, w * 0.92, 22]} />
            {material(look.accent, 0.55, 0.4)}
          </mesh>
          <mesh position={[w * 0.34, h * 0.55, d * 0.2]} castShadow>
            <cylinderGeometry args={[Math.min(w, d) * 0.09, Math.min(w, d) * 0.09, h * 0.9, 16]} />
            {material("#8d857a", 0.2, 0.8)}
          </mesh>
        </>
      );
      break;
    case "furnace":
      solid = (
        <>
          <mesh position={[0, -h * 0.1, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, h * 0.7, d]} />
            {material(look.body, 0.3, 0.6)}
          </mesh>
          <mesh position={[0, -h * 0.12, d * 0.51]} castShadow>
            <boxGeometry args={[w * 0.3, h * 0.3, 0.08]} />
            {material(look.accent, 0.4, 0.5)}
          </mesh>
          <mesh position={[w * 0.36, h * 0.62, d * 0.24]} castShadow>
            <cylinderGeometry args={[Math.min(w, d) * 0.08, Math.min(w, d) * 0.11, h * 1.25, 18]} />
            {material("#cfc7bb", 0.15, 0.8)}
          </mesh>
        </>
      );
      break;
    case "chimney":
      solid = (
        <>
          <mesh castShadow receiveShadow>
            <cylinderGeometry args={[Math.min(w, d) * 0.24, Math.min(w, d) * 0.46, h, 22]} />
            {material(look.body, 0.15, 0.85)}
          </mesh>
          {[0.2, 0.5, 0.8].map((f) => (
            <mesh key={f} position={[0, (f - 0.5) * h, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[Math.min(w, d) * (0.46 - f * 0.2) + 0.04, 0.05, 8, 24]} />
              {material(look.accent, 0.3, 0.6)}
            </mesh>
          ))}
        </>
      );
      break;
    case "cooling_tower":
      solid = (
        <>
          <mesh position={[0, -h * 0.2, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, h * 0.6, d]} />
            {material(look.body, 0.35, 0.55)}
          </mesh>
          <mesh position={[0, h * 0.12, 0]} castShadow>
            <boxGeometry args={[w * 1.02, h * 0.06, d * 1.02]} />
            {material(look.accent, 0.4, 0.5)}
          </mesh>
          <mesh position={[0, h * 0.19, 0]} castShadow>
            <cylinderGeometry args={[Math.min(w, d) * 0.34, Math.min(w, d) * 0.34, h * 0.14, 22]} />
            {material(look.accent, 0.1, 0.7)}
          </mesh>
          {[-0.25, 0, 0.25].map((f) => (
            <mesh key={f} position={[0, -h * 0.28 + f * h * 0.2, 0]}>
              <boxGeometry args={[w * 0.98, h * 0.05, d * 0.98]} />
              {material(look.accent, 0.2, 0.8)}
            </mesh>
          ))}
        </>
      );
      break;
    case "clarifier": {
      const r = Math.min(w, d) / 2;
      solid = (
        <>
          <mesh position={[0, -h * 0.15, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[r, r, h * 0.7, 32]} />
            {material(look.body, 0.3, 0.5)}
          </mesh>
          <mesh position={[0, h * 0.22, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[r, 0.08, 8, 36]} />
            {material(look.accent, 0.4, 0.5)}
          </mesh>
          <mesh position={[0, h * 0.26, 0]} castShadow>
            <boxGeometry args={[w, 0.12, 0.6]} />
            {material(look.accent, 0.5, 0.4)}
          </mesh>
          <mesh position={[0, h * 0.05, 0]} castShadow>
            <cylinderGeometry args={[0.25, 0.25, h * 0.4, 14]} />
            {material(look.accent, 0.6, 0.4)}
          </mesh>
        </>
      );
      break;
    }
    case "scrubber":
    case "bag_filter":
    case "cyclone": {
      const r = Math.min(w, d) / 2;
      const tall = obj.category === "scrubber" || obj.category === "cyclone";
      solid = tall ? (
        <>
          <mesh position={[0, h * 0.08, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[r * 0.82, r * 0.82, h * 0.68, 24]} />
            {material(look.body, 0.45, 0.4)}
          </mesh>
          <mesh position={[0, -h * 0.33, 0]} rotation={[Math.PI, 0, 0]} castShadow>
            <coneGeometry args={[r * 0.82, h * 0.24, 24]} />
            {material(look.body, 0.45, 0.4)}
          </mesh>
          <mesh position={[0, h * 0.44, 0]} castShadow>
            <cylinderGeometry args={[r * 0.4, r * 0.82, h * 0.1, 24]} />
            {material(look.accent, 0.5, 0.4)}
          </mesh>
          <mesh position={[r * 0.9, h * 0.15, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[r * 0.18, r * 0.18, h * 0.4, 14]} />
            {material(look.accent, 0.5, 0.4)}
          </mesh>
        </>
      ) : (
        <>
          <mesh position={[0, -h * 0.05, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, h * 0.55, d]} />
            {material(look.body, 0.3, 0.55)}
          </mesh>
          <mesh position={[0, -h * 0.4, 0]} rotation={[Math.PI, 0, 0]} castShadow>
            <coneGeometry args={[w * 0.42, h * 0.2, 4]} />
            {material(look.accent, 0.4, 0.5)}
          </mesh>
          {[-0.3, 0, 0.3].map((fx) =>
            [-0.25, 0.25].map((fz) => (
              <mesh key={`${fx}${fz}`} position={[fx * w, h * 0.34, fz * d]} castShadow>
                <cylinderGeometry args={[w * 0.06, w * 0.06, h * 0.26, 12]} />
                {material(look.accent, 0.4, 0.5)}
              </mesh>
            )),
          )}
        </>
      );
      break;
    }
    case "pump":
      solid = (
        <>
          <mesh position={[0, -h * 0.42, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, h * 0.14, d]} />
            {material(look.accent, 0.3, 0.6)}
          </mesh>
          <mesh position={[-w * 0.1, -h * 0.12, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[Math.min(d, h) * 0.3, Math.min(d, h) * 0.3, w * 0.55, 18]} />
            {material(look.body, 0.6, 0.35)}
          </mesh>
          <mesh position={[w * 0.28, -h * 0.05, 0]} castShadow>
            <boxGeometry args={[w * 0.34, h * 0.34, d * 0.55]} />
            {material(look.accent, 0.4, 0.5)}
          </mesh>
          <mesh position={[-w * 0.4, h * 0.18, 0]} castShadow>
            <cylinderGeometry args={[0.07, 0.07, h * 0.5, 12]} />
            {material(look.accent, 0.6, 0.4)}
          </mesh>
        </>
      );
      break;
    case "dryer":
      solid = (
        <>
          <mesh position={[0, h * 0.06, 0]} rotation={[0, 0, Math.PI / 2]} castShadow receiveShadow>
            <cylinderGeometry args={[Math.min(d, h) * 0.36, Math.min(d, h) * 0.36, w * 0.94, 24]} />
            {material(look.body, 0.5, 0.4)}
          </mesh>
          {[-0.3, 0.3].map((f) => (
            <mesh key={f} position={[f * w, -h * 0.3, 0]} castShadow>
              <boxGeometry args={[w * 0.1, h * 0.3, d * 0.9]} />
              {material(look.accent, 0.4, 0.55)}
            </mesh>
          ))}
          <mesh position={[w * 0.52, h * 0.06, 0]} castShadow>
            <boxGeometry args={[w * 0.12, h * 0.3, d * 0.6]} />
            {material(look.accent, 0.5, 0.45)}
          </mesh>
        </>
      );
      break;
    case "centrifuge":
      solid = (
        <>
          <mesh position={[0, -h * 0.12, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[Math.min(w, d) / 2, Math.min(w, d) / 2, h * 0.6, 26]} />
            {material(look.body, 0.55, 0.35)}
          </mesh>
          <mesh position={[0, h * 0.2, 0]} castShadow>
            <cylinderGeometry args={[Math.min(w, d) * 0.42, Math.min(w, d) * 0.42, h * 0.05, 24]} />
            {material(look.accent, 0.6, 0.35)}
          </mesh>
          {[0, 2.09, 4.19].map((a0) => (
            <mesh key={a0} position={[Math.cos(a0) * w * 0.38, -h * 0.42, Math.sin(a0) * d * 0.38]} castShadow>
              <boxGeometry args={[0.1, h * 0.22, 0.1]} />
              {material(look.accent, 0.4, 0.6)}
            </mesh>
          ))}
        </>
      );
      break;
    case "filter_press":
      solid = (
        <>
          <mesh position={[0, -h * 0.02, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, h * 0.62, d]} />
            {material(look.body, 0.45, 0.5)}
          </mesh>
          {[0, 1, 2, 3, 4].map((i) => (
            <mesh key={i} position={[(i - 2) * w * 0.16, -h * 0.02, d * 0.51]} castShadow>
              <boxGeometry args={[0.05, h * 0.58, 0.05]} />
              {material(look.accent, 0.5, 0.4)}
            </mesh>
          ))}
          {[-1, 1].map((s) => (
            <mesh key={s} position={[s * w * 0.42, -h * 0.4, 0]} castShadow>
              <boxGeometry args={[0.14, h * 0.28, d * 0.9]} />
              {material(look.accent, 0.4, 0.55)}
            </mesh>
          ))}
        </>
      );
      break;
    case "transformer":
      solid = (
        <>
          <mesh position={[0, -h * 0.08, 0]} castShadow receiveShadow>
            <boxGeometry args={[w * 0.72, h * 0.62, d * 0.78]} />
            {material(look.body, 0.3, 0.55)}
          </mesh>
          {[-1, 1].map((s) =>
            [0, 1, 2, 3].map((i) => (
              <mesh key={`${s}${i}`} position={[s * w * 0.4, -h * 0.08 + (i - 1.5) * h * 0.14, 0]} castShadow>
                <boxGeometry args={[w * 0.08, h * 0.1, d * 0.72]} />
                {material(look.accent, 0.5, 0.45)}
              </mesh>
            )),
          )}
          {[-0.3, 0, 0.3].map((f) => (
            <mesh key={f} position={[f * w * 0.6, h * 0.3, 0]} castShadow>
              <cylinderGeometry args={[w * 0.05, w * 0.05, h * 0.2, 12]} />
              {material("#e8e2d6", 0.2, 0.5)}
            </mesh>
          ))}
        </>
      );
      break;
    case "generator":
      solid = (
        <>
          <mesh position={[0, -h * 0.28, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, h * 0.16, d]} />
            {material(look.accent, 0.3, 0.6)}
          </mesh>
          <mesh position={[0, -h * 0.02, 0]} castShadow>
            <boxGeometry args={[w * 0.82, h * 0.4, d * 0.78]} />
            {material(look.body, 0.4, 0.5)}
          </mesh>
          <mesh position={[-w * 0.42, -h * 0.05, 0]} castShadow>
            <boxGeometry args={[w * 0.1, h * 0.34, d * 0.7]} />
            {material(look.accent, 0.2, 0.8)}
          </mesh>
          <mesh position={[w * 0.25, h * 0.3, -d * 0.25]} castShadow>
            <cylinderGeometry args={[0.12, 0.12, h * 0.36, 12]} />
            {material("#8d857a", 0.2, 0.8)}
          </mesh>
        </>
      );
      break;
    case "panel":
      solid = (
        <>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[w, h, d]} />
            {material(look.body, 0.2, 0.6)}
          </mesh>
          <mesh position={[0, 0, d * 0.51]}>
            <boxGeometry args={[w * 0.82, h * 0.9, 0.03]} />
            {material(look.accent, 0.5, 0.4)}
          </mesh>
          <mesh position={[0, h * 0.42, 0]} castShadow>
            <boxGeometry args={[w * 0.9, h * 0.06, d * 1.1]} />
            {material(look.accent, 0.4, 0.5)}
          </mesh>
        </>
      );
      break;
    case "platform":
      solid = (
        <>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[w, h, d]} />
            {material(look.body, 0.15, 0.85)}
          </mesh>
          <mesh position={[0, h * 0.52, -d / 2 + 0.06]} castShadow>
            <boxGeometry args={[w, 0.9, 0.06]} />
            {material(look.accent, 0.3, 0.6)}
          </mesh>
        </>
      );
      break;
    case "cold_room":
      solid = (
        <>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[w, h * 0.92, d]} />
            {material(look.body, 0.1, 0.5)}
          </mesh>
          <mesh position={[0, h * 0.5, 0]} castShadow>
            <boxGeometry args={[w * 1.04, h * 0.06, d * 1.04]} />
            {material(look.accent, 0.2, 0.6)}
          </mesh>
          <mesh position={[0, -h * 0.1, d * 0.505]}>
            <boxGeometry args={[w * 0.3, h * 0.55, 0.05]} />
            {material(look.accent, 0.3, 0.5)}
          </mesh>
        </>
      );
      break;
    case "chiller":
      solid = (
        <>
          <mesh position={[0, -h * 0.12, 0]} castShadow receiveShadow>
            <boxGeometry args={[w, h * 0.62, d]} />
            {material(look.body, 0.4, 0.5)}
          </mesh>
          {[-0.25, 0.25].map((f) => (
            <mesh key={f} position={[f * w, h * 0.24, 0]} castShadow>
              <cylinderGeometry args={[Math.min(w, d) * 0.2, Math.min(w, d) * 0.2, h * 0.1, 20]} />
              {material(look.accent, 0.2, 0.6)}
            </mesh>
          ))}
          <mesh position={[0, -h * 0.22, d * 0.51]}>
            <boxGeometry args={[w * 0.9, h * 0.36, 0.05]} />
            {material(look.accent, 0.3, 0.6)}
          </mesh>
        </>
      );
      break;
    case "machine":
      solid = (
        <>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[w, h * 0.72, d]} />
            {material(look.body)}
          </mesh>
          <mesh position={[0, h * 0.42, 0]} castShadow>
            <boxGeometry args={[w * 0.78, h * 0.18, d * 0.78]} />
            {material(look.accent, 0.35, 0.5)}
          </mesh>
          <mesh position={[w / 2 + 0.12, h * 0.05, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[Math.min(0.22, h * 0.2), Math.min(0.22, h * 0.2), 0.4, 16]} />
            {material(look.accent, 0.6, 0.35)}
          </mesh>
        </>
      );
      break;
    default:
      solid = (
        <mesh castShadow receiveShadow>
          {obj.category === "tank" || obj.category === "fan" ? (
            <cylinderGeometry args={[Math.min(w, d) / 2, Math.min(w, d) / 2, h, 24]} />
          ) : (
            <boxGeometry args={[w, h, d]} />
          )}
          {material(look.body)}
        </mesh>
      );
  }

  return (
    <group position={[obj.position[0], obj.position[1], obj.position[2]]} rotation={[0, obj.rotation_y, 0]}>
      {solid}
      {obj.heat === "high" && (
        <mesh position={[0, h / 2 + 0.06, 0]}>
          <boxGeometry args={[Math.min(w, 1.2), 0.06, Math.min(d, 1.2)]} />
          <meshStandardMaterial color="#f07167" emissive="#f07167" emissiveIntensity={0.9} />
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
  const locked = useProjectStore((s) => s.locked);
  const ceiling = scene.ceiling_height;

  const floorGeo = useMemo(() => flatGeometry(scene.footprint), [scene.footprint]);
  const slab = useSlabTexture();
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
        <meshStandardMaterial
          map={slab ?? undefined}
          color="#ffffff"
          roughness={0.92}
          metalness={0.04}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* zone tints */}
      {scene.zones.map((zone, i) => (
        <mesh key={zone.id} geometry={zoneGeos[i]} position={[0, 0.02, 0]} renderOrder={1}>
          <meshBasicMaterial
            color={ZONE_COLORS[i % ZONE_COLORS.length]}
            transparent
            opacity={0.16}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      ))}

      {/* room names painted on the floor */}
      {scene.zones.map((zone) => (
        <ZoneLabel key={`lbl-${zone.id}`} polygon={zone.polygon} name={zone.name} />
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
            <meshStandardMaterial color="#efe9e1" roughness={0.9} metalness={0.03} />
          </mesh>
        ),
      )}

      {/* ceiling — hidden in the overhead view so the airflow map stays visible */}
      {showCeiling && locked && (
        <mesh geometry={ceilingGeo} position={[0, ceiling, 0]} receiveShadow>
          <meshStandardMaterial color="#e7e3da" roughness={0.95} side={THREE.DoubleSide} />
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
