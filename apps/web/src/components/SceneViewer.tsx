"use client";

import { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { SceneGraph, WalkBounds, WorldModelInfo, ZonePortal, ZoneTwin } from "@/lib/types";
import { buildGeometry } from "@/lib/sceneMath";
import { solveFlow, obstaclesFromScene, type FlowObstacle } from "@/lib/flow";
import { useProjectStore } from "@/lib/store";
import { alignedTrack, boundsFromTrack, defaultSpawn, derivedPortals, portalEntry } from "@/lib/zones";
import AirflowField from "./AirflowField";
import AirflowStreamlines, { FlowLegend } from "./AirflowStreamlines";
import SceneBuilder from "./SceneBuilder";
import FirstPersonController from "./FirstPersonController";
import SensorPods from "./SensorPods";
import SplatWorld from "./SplatWorld";

const NO_COLLIDERS: [] = [];

/** Click-to-place racks: raycasts the floor plane and adds an obstacle there. */
function ObstaclePlacer({ footprint }: { footprint: Array<[number, number]> }) {
  const placing = useProjectStore((s) => s.placing);
  const addObstacle = useProjectStore((s) => s.addObstacle);
  const { gl, camera } = useThree();
  const bbox = useMemo(() => {
    const xs = footprint.map((p) => p[0]);
    const zs = footprint.map((p) => p[1]);
    return {
      minX: Math.min(...xs), maxX: Math.max(...xs),
      minZ: Math.min(...zs), maxZ: Math.max(...zs),
    };
  }, [footprint]);

  useEffect(() => {
    if (!placing) return;
    const el = gl.domElement;
    const raycaster = new THREE.Raycaster();
    const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const hit = new THREE.Vector3();
    const down = (ev: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      raycaster.setFromCamera(
        new THREE.Vector2(
          ((ev.clientX - rect.left) / rect.width) * 2 - 1,
          -((ev.clientY - rect.top) / rect.height) * 2 + 1,
        ),
        camera,
      );
      if (!raycaster.ray.intersectPlane(floor, hit)) return;
      const x = Math.max(bbox.minX + 1.5, Math.min(bbox.maxX - 1.5, hit.x));
      const z = Math.max(bbox.minZ + 1.5, Math.min(bbox.maxZ - 1.5, hit.z));
      addObstacle({ x, z, halfW: 1.2, halfD: 0.5, rot: 0 });
    };
    el.addEventListener("pointerdown", down);
    return () => el.removeEventListener("pointerdown", down);
  }, [placing, gl, camera, bbox, addObstacle]);

  return null;
}

function PlacedObstacles({ obstacles }: { obstacles: FlowObstacle[] }) {
  return (
    <>
      {obstacles.map((o, i) => (
        <mesh
          key={`${o.x}-${o.z}-${i}`}
          position={[o.x, 1.1, o.z]}
          rotation={[0, -o.rot, 0]}
          castShadow
          onPointerDown={(e) => e.stopPropagation()}
        >
          <boxGeometry args={[o.halfW * 2, 2.2, o.halfD * 2]} />
          <meshStandardMaterial color="#f5a524" transparent opacity={0.8} roughness={0.55} />
        </mesh>
      ))}
    </>
  );
}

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

/** Fades through a doorway when the walker reaches a portal between two zones. */
function PortalWalker({
  twins,
  portals,
  activeZone,
  zonePolygons,
}: {
  twins: ZoneTwin[];
  portals: ZonePortal[];
  activeZone: string | null;
  zonePolygons: Record<string, SceneGraph["zones"][number]["polygon"]>;
}) {
  const camera = useThree((s) => s.camera);
  const requestTransit = useProjectStore((s) => s.requestTransit);
  const transit = useProjectStore((s) => s.transit);
  const previous = useRef<THREE.Vector3 | null>(null);
  const cooldown = useRef(0);

  useFrame(() => {
    const now = performance.now();
    const pos = camera.position;
    const prev = previous.current;
    previous.current = pos.clone();
    if (!prev) return;
    const vx = pos.x - prev.x;
    const vz = pos.z - prev.z;
    const speed = Math.hypot(vx, vz);
    // Ignore teleports (respawn / zone switch) and frames right after a fade.
    if (!activeZone || transit || speed > 2 || speed < 1e-4 || now < cooldown.current) return;

    for (const portal of portals) {
      if (portal.a_zone !== activeZone && portal.b_zone !== activeZone) continue;
      const targetId = portal.a_zone === activeZone ? portal.b_zone : portal.a_zone;
      const target = twins.find((t) => t.id === targetId);
      if (!target || !target.track) continue;
      const dist = Math.hypot(portal.x - pos.x, portal.z - pos.z);
      if (dist > 2.5) continue;
      // Fade only when the doorway plane is actually crossed: it was ahead of
      // the walker on the previous frame and is behind them now.
      const before = (prev.x - portal.x) * vx + (prev.z - portal.z) * vz;
      const after = (pos.x - portal.x) * vx + (pos.z - portal.z) * vz;
      if (!(before < 0 && after >= 0)) continue;
      const entry = portalEntry(target, portal, zonePolygons[targetId]);
      if (!entry) continue;
      cooldown.current = now + 2500;
      requestTransit(targetId, entry);
      return;
    }
  });

  return null;
}

export default function SceneViewer({ scene }: { scene: SceneGraph }) {
  const geometry = useMemo(
    () => buildGeometry(scene.walls, scene.footprint),
    [scene.walls, scene.footprint],
  );

  const worldModel = scene.meta?.world_model as WorldModelInfo | undefined;
  const zoneTwins = useMemo(() => worldModel?.zones ?? [], [worldModel]);
  const zoneMode = zoneTwins.length > 0;
  // Video zones are not survey zones, so doorways come from the aligned walks.
  const portals = useMemo(() => derivedPortals(zoneTwins), [zoneTwins]);

  const activeZoneId = useProjectStore((s) => s.activeZone);
  const zoneEntry = useProjectStore((s) => s.zoneEntry);
  const setActiveZone = useProjectStore((s) => s.setActiveZone);
  const vent = useProjectStore((s) => s.vent);
  const ventSensors = useMemo(() => vent?.sensors ?? [], [vent]);
  const placed = useProjectStore((s) => s.placedObstacles);
  const ventObstacles = useMemo(() => obstaclesFromScene(scene), [scene]);
  const solved = useMemo(
    () => (vent ? solveFlow(vent.flow, [...ventObstacles, ...placed], scene.walls) : null),
    [vent, ventObstacles, placed, scene.walls],
  );

  useEffect(() => {
    if (!zoneMode) return;
    if (activeZoneId && zoneTwins.some((z) => z.id === activeZoneId)) return;
    const preferred =
      zoneTwins.find((z) => z.splat_url && z.align) ??
      zoneTwins.find((z) => z.align) ??
      zoneTwins.find((z) => z.track) ??
      zoneTwins[0];
    setActiveZone(preferred.id);
  }, [zoneMode, zoneTwins, activeZoneId, setActiveZone]);

  const splatUrl =
    typeof worldModel?.splat_url === "string" ? worldModel.splat_url : undefined;
  const walkBounds =
    (scene.meta?.walk_bounds as WalkBounds | undefined) ?? geometry.bounds;
  const walkTrack = scene.meta?.walk_track as Array<[number, number]> | undefined;
  const walkRadius = (scene.meta?.walk_radius as number | undefined) ?? 1;

  if (!zoneMode && splatUrl) {
    return (
      <div className="canvas-wrap absolute inset-0">
        <Canvas
          dpr={[1, 1.75]}
          gl={{ antialias: false }}
          camera={{ fov: 68, near: 0.08, far: 500 }}
        >
          <color attach="background" args={["#080c11"]} />
          <SplatWorld url={splatUrl} />
          {solved && (
            <>
              <AirflowField flow={solved} />
              <AirflowStreamlines field={solved} />
              <SensorPods sensors={ventSensors} />
              <PlacedObstacles obstacles={placed} />
              <ObstaclePlacer footprint={scene.footprint} />
            </>
          )}
          <FirstPersonController
            spawn={scene.spawn}
            colliders={NO_COLLIDERS}
            bounds={walkBounds}
            track={walkTrack}
            trackRadius={walkRadius}
            walkSpeed={2.2}
            sprintSpeed={4.5}
          />
        </Canvas>
        <SplatStatusBadge />
        {solved && <FlowLegend maxSpeed={solved.maxSpeed} />}
      </div>
    );
  }

  // ---- zone mode: one plan, one splat per aligned zone ----
  const active = zoneTwins.find((z) => z.id === activeZoneId) ?? null;
  const activePolygon = active
    ? scene.zones.find((z) => z.id === active.id)?.polygon ?? null
    : null;
  const track = active ? alignedTrack(active) ?? undefined : undefined;
  const zoneBounds = track ? boundsFromTrack(track) : walkBounds;
  // The controller resets the camera whenever this object changes identity.
  const spawn = useMemo(
    () => zoneEntry ?? (active?.align ? defaultSpawn(active) : null) ?? scene.spawn,
    [zoneEntry, active, scene.spawn],
  );
  const activeSplat = active?.splat_url && active.align ? active.splat_url : undefined;
  const zonePolygons = Object.fromEntries(scene.zones.map((z) => [z.id, z.polygon]));

  return (
    <div className="canvas-wrap absolute inset-0">
      <Canvas
        shadows={!activeSplat}
        dpr={[1, 1.75]}
        gl={{ antialias: true }}
        camera={{ fov: 70, near: 0.08, far: 500 }}
      >
        <color attach="background" args={["#080c11"]} />
        {!activeSplat && <fog attach="fog" args={["#080c11", 55, 190]} />}

        <hemisphereLight args={["#c4d2df", "#141b22", 1.15]} />
        <directionalLight
          castShadow={!activeSplat}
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

        {activeSplat && active?.align && (
          <SplatWorld
            key={active.id}
            url={activeSplat}
            x={active.align.x}
            y={active.align.y ?? 0}
            z={active.align.z}
            rotationY={active.align.rot_y}
            scale={active.align.scale}
          />
        )}

        <SceneBuilder
          scene={scene}
          geometry={geometry}
          hideObjectsIn={activeSplat ? activePolygon : null}
        />

        {solved && (
          <>
            <AirflowField flow={solved} />
            <AirflowStreamlines field={solved} />
            <SensorPods sensors={ventSensors} />
            <PlacedObstacles obstacles={placed} />
            <ObstaclePlacer footprint={scene.footprint} />
          </>
        )}

        <PortalWalker
          twins={zoneTwins}
          portals={portals}
          activeZone={activeZoneId}
          zonePolygons={zonePolygons}
        />

        <FirstPersonController
          spawn={spawn}
          colliders={activeSplat ? NO_COLLIDERS : geometry.colliders}
          bounds={zoneBounds}
          track={track}
          trackRadius={active?.walk_radius ?? 1}
          walkSpeed={2.2}
          sprintSpeed={4.5}
        />
      </Canvas>
      <SplatStatusBadge />
      {solved && <FlowLegend maxSpeed={solved.maxSpeed} />}

      {active && active.splat_url && !active.align && (
        <div className="pointer-events-none absolute left-1/2 top-16 z-20 -translate-x-1/2">
          <div className="panel border-[rgba(245,165,36,0.4)] px-4 py-2 text-center">
            <div className="mono text-[9px] uppercase tracking-[0.16em] text-[var(--amber)]">
              {active.name} · not pinned to the plan
            </div>
            <div className="mono mt-1 text-[10px] text-[var(--muted)]">
              Open PLAN ALIGN and click the walk start and end on the floor plan.
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
