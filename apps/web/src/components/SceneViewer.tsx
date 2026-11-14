"use client";

import { useMemo } from "react";
import { Canvas } from "@react-three/fiber";
import type { SceneGraph, WalkBounds, WorldModelInfo } from "@/lib/types";
import { buildGeometry } from "@/lib/sceneMath";
import { useProjectStore } from "@/lib/store";
import SceneBuilder from "./SceneBuilder";
import FirstPersonController from "./FirstPersonController";
import SplatWorld from "./SplatWorld";

const NO_COLLIDERS: [] = [];

function SplatStatusBadge() {
  const status = useProjectStore((s) => s.splatStatus);
  const message = useProjectStore((s) => s.splatMessage);
  if (status === "idle" || status === "ready") return null;
  return (
    <div className="pointer-events-none absolute bottom-24 left-4 z-20">
      <div className="panel max-w-xs px-3 py-2">
        <div
          className={`mono text-[9px] uppercase tracking-[0.16em] ${
            status === "error" ? "text-[var(--bad)]" : "text-[var(--amber)]"
          }`}
        >
          {status === "error" ? "splat unavailable" : "photoreal world"}
        </div>
        <div className="mono mt-1 text-[10px] text-[var(--muted)]">
          {message ?? "Preparing spark renderer…"}
        </div>
      </div>
    </div>
  );
}

export default function SceneViewer({ scene }: { scene: SceneGraph }) {
  const geometry = useMemo(
    () => buildGeometry(scene.walls, scene.footprint),
    [scene.walls, scene.footprint],
  );

  const worldModel = scene.meta?.world_model as WorldModelInfo | undefined;
  const splatUrl = typeof worldModel?.splat_url === "string" ? worldModel.splat_url : undefined;
  const walkBounds =
    (scene.meta?.walk_bounds as WalkBounds | undefined) ?? geometry.bounds;
  const walkTrack = scene.meta?.walk_track as Array<[number, number]> | undefined;
  const walkRadius = (scene.meta?.walk_radius as number | undefined) ?? 1;

  if (splatUrl) {
    return (
      <div className="canvas-wrap absolute inset-0">
        <Canvas
          dpr={[1, 1.75]}
          gl={{ antialias: false }}
          camera={{ fov: 68, near: 0.08, far: 500 }}
        >
          <color attach="background" args={["#080c11"]} />
          <SplatWorld url={splatUrl} />
          <FirstPersonController
            spawn={scene.spawn}
            colliders={NO_COLLIDERS}
            bounds={walkBounds}
            track={walkTrack}
            trackRadius={walkRadius}
          />
        </Canvas>
        <SplatStatusBadge />
      </div>
    );
  }

  return (
    <div className="canvas-wrap absolute inset-0">
      <Canvas
        shadows
        dpr={[1, 1.75]}
        gl={{ antialias: true }}
        camera={{ fov: 72, near: 0.1, far: 500 }}
      >
        <color attach="background" args={["#080c11"]} />
        <fog attach="fog" args={["#080c11", 55, 190]} />

        <hemisphereLight args={["#c4d2df", "#141b22", 1.15]} />
        <directionalLight
          castShadow
          position={[45, 70, 30]}
          intensity={1.7}
          shadow-mapSize={[2048, 2048]}
          shadow-camera-left={-90}
          shadow-camera-right={90}
          shadow-camera-top={90}
          shadow-camera-bottom={-90}
          shadow-camera-near={1}
          shadow-camera-far={250}
          shadow-bias={-0.0004}
        />
        <ambientLight intensity={0.28} />

        <SceneBuilder scene={scene} geometry={geometry} />
        <FirstPersonController
          spawn={scene.spawn}
          colliders={geometry.colliders}
          bounds={geometry.bounds}
        />
      </Canvas>
    </div>
  );
}
