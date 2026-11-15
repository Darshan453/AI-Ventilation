"use client";

import { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { SceneGraph, WalkBounds, WorldModelInfo, ZonePortal, ZoneTwin } from "@/lib/types";
import { buildGeometry } from "@/lib/sceneMath";
import { solveFlow, obstaclesFromScene, type FlowObstacle } from "@/lib/flow";
import { doorSpan, solveDoors } from "@/lib/doorflow";
import { zoneStats } from "@/lib/advisor";
import { cameraFocus } from "@/lib/cameraFocus";
import { orbit, orbitBy, orbitZoom } from "@/lib/orbit";
import { useProjectStore } from "@/lib/store";
import { alignedTrack, boundsFromTrack, defaultSpawn, derivedPortals, portalEntry } from "@/lib/zones";
import AirflowField from "./AirflowField";
import AirflowStreamlines, { FlowLegend } from "./AirflowStreamlines";
import FlowWakes from "./FlowWakes";
import Hotspots from "./Hotspots";
import ProposedDevices from "./ProposedDevices";
import StillAirWash from "./StillAirWash";
import TwinProbe, { WalkerCard } from "./TwinProbe";
import SceneBuilder from "./SceneBuilder";
import FirstPersonController from "./FirstPersonController";
import SensorPods from "./SensorPods";
import SensingNodes from "./SensingNodes";
import SplatWorld from "./SplatWorld";
import Doors from "./Doors";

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
      addObstacle({ x, z, halfW: 1.2, halfD: 0.5, rot: 0, placed: true });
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

type PausedFrame = { pos: [number, number, number]; look: [number, number, number] };

/** While the walkthrough is off the camera belongs to the overview: it eases
 *  to the whole-floor shot, or to whatever spot the advisor asked for. */
function usePausedCamera(frameFor: (point: { x: number; z: number } | null) => PausedFrame) {
  const camera = useThree((s) => s.camera);
  const pos = useRef<THREE.Vector3 | null>(null);
  const look = useRef<THREE.Vector3 | null>(null);
  const seeded = useRef(false);
  const afterWalk = useRef(false);
  const frameRef = useRef(frameFor);
  frameRef.current = frameFor;

  useFrame((_, rawDt) => {
    if (useProjectStore.getState().locked) {
      afterWalk.current = true;
      return;
    }
    const target = frameRef.current(cameraFocus.point);
    const toPos = new THREE.Vector3(...target.pos);
    const toLook = new THREE.Vector3(...target.look);
    if (!seeded.current) {
      // First overview frame: jump straight to the shot. Coming back from a
      // walk instead starts where the walker stood, so the move reads as travel.
      seeded.current = true;
      if (afterWalk.current) {
        pos.current = camera.position.clone();
        look.current = camera.position
          .clone()
          .add(new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion));
      } else {
        pos.current = toPos.clone();
        look.current = toLook.clone();
      }
      afterWalk.current = false;
    }
    const dt = Math.min(rawDt, 0.05);
    const k = 1 - Math.exp(-6 * dt);
    pos.current!.lerp(toPos, k);
    look.current!.lerp(toLook, k);
    camera.position.copy(pos.current!);
    camera.lookAt(look.current!);
  });
}

/** Drag to turn the paused view, wheel to zoom. A drag must not read as the
 *  click that enters the walkthrough, so the click after a drag is swallowed. */
function OrbitRig() {
  const { gl } = useThree();
  useEffect(() => {
    const el = gl.domElement;
    let dragging = false;
    let moved = 0;
    let lastX = 0;
    let lastY = 0;
    const down = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const { locked, placing } = useProjectStore.getState();
      if (locked || placing) return;
      dragging = true;
      moved = 0;
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const move = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      moved += Math.abs(dx) + Math.abs(dy);
      if (moved > 4) orbitBy(dx, dy);
    };
    const up = () => {
      dragging = false;
    };
    const click = (e: MouseEvent) => {
      if (moved < 6) return;
      moved = 0;
      e.stopPropagation();
      e.preventDefault();
    };
    const wheel = (e: WheelEvent) => {
      if (useProjectStore.getState().locked) return;
      e.preventDefault();
      orbitZoom(Math.exp(-e.deltaY * 0.0012));
    };
    el.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    el.addEventListener("click", click, true);
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      el.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      el.removeEventListener("click", click, true);
      el.removeEventListener("wheel", wheel);
    };
  }, [gl]);
  return null;
}

/** Before you enter the walkthrough the camera sits above the floor, so the
 *  whole airflow map — plumes, jets, shadows — is readable at a glance. */
function OverviewCamera({ bounds }: { bounds: WalkBounds }) {
  usePausedCamera(
    (focus) => {
      const cx = (bounds.minX + bounds.maxX) / 2;
      const cz = (bounds.minZ + bounds.maxZ) / 2;
      const w = bounds.maxX - bounds.minX;
      const d = bounds.maxZ - bounds.minZ;
      // A proposal is small on the whole-floor shot; drop in closer when asked.
      if (focus) {
        // Close enough to read the marker, still tilted so the fan body shows.
        return { pos: [focus.x, 7.2, focus.z + 4.4], look: [focus.x, 0.5, focus.z] };
      }
      // Dollhouse orbit around the floor centre: drag turns, wheel zooms.
      const r = Math.max(w, d) * 1.02 * orbit.zoom;
      const flat = Math.cos(orbit.elev) * r;
      return {
        pos: [cx + Math.sin(orbit.yaw) * flat, Math.sin(orbit.elev) * r + 1.5, cz + Math.cos(orbit.yaw) * flat],
        look: [cx, 0, cz],
      };
    },
  );
  return null;
}

/** In a splat-only world the plan camera would sit above the captured roof and
 *  stare at its dark underside. Stand inside the capture instead, at one end of
 *  the walk track, looking down its longest axis. */
function SplatAisleCamera({ bounds, track }: { bounds: WalkBounds; track?: Array<[number, number]> }) {
  usePausedCamera(
    (focus) => {
      if (focus) {
        // Stand back along the captured walk and look at the proposal, so the
        // fan sits inside the aisle the user already recognises.
        let dx = 1;
        let dz = 0;
        if (track && track.length > 2) {
          const a = track[0];
          const b = track[track.length - 1];
          const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (len > 0.5) {
            dx = (b[0] - a[0]) / len;
            dz = (b[1] - a[1]) / len;
          }
        }
        const margin = (x: number, z: number) =>
          Math.min(x - bounds.minX, bounds.maxX - x, z - bounds.minZ, bounds.maxZ - z);
        const ahead = margin(focus.x - dx * 5.6, focus.z - dz * 5.6);
        const behind = margin(focus.x + dx * 5.6, focus.z + dz * 5.6);
        const sign = ahead >= behind ? -1 : 1;
        return {
          pos: [focus.x + sign * dx * 5.6, 1.95, focus.z + sign * dz * 5.6],
          look: [focus.x, 2.6, focus.z],
        };
      }
      if (track && track.length > 2) {
        // Stand a quarter of the way along the captured path at eye height and
        // look down the rest of it: the same shot the walkthrough opens on.
        const at = (t: number) => track[Math.floor(t * (track.length - 1))];
        const start = at(0.25);
        const end = at(0.85);
        return { pos: [start[0], 2.1, start[1]], look: [end[0], 1.1, end[1]] };
      }
      const cx = (bounds.minX + bounds.maxX) / 2;
      const cz = (bounds.minZ + bounds.maxZ) / 2;
      return { pos: [cx, 6, cz + 0.01], look: [cx, 0.5, cz] };
    },
  );
  return null;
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
  const devices = useProjectStore((s) => s.devices);
  const proposed = useProjectStore((s) => s.proposed);
  const setSolved = useProjectStore((s) => s.setSolved);
  const thresholdMs = useProjectStore((s) => s.thresholdMs);
  const ventObstacles = useMemo(() => obstaclesFromScene(scene), [scene]);
  const flowObstacles = useMemo(() => [...ventObstacles, ...placed], [ventObstacles, placed]);
  const closedDoors = useProjectStore((s) => s.closedDoors);
  const doorFlows = useMemo(() => solveDoors(scene, closedDoors), [scene, closedDoors]);
  const solved = useMemo(
    () =>
      vent
        ? solveFlow(vent.flow, flowObstacles, scene.walls, devices, doorFlows)
        : null,
    [vent, flowObstacles, scene.walls, devices, doorFlows],
  );
  // A shut door is a wall you can see and walk into; an open one is passable.
  const closedDoorColliders = useMemo(
    () =>
      (scene.doors ?? [])
        .filter((d) => closedDoors[d.id])
        .map((d) => {
          const [a, b] = doorSpan(d);
          return { ax: a[0], az: a[1], bx: b[0], bz: b[1] };
        }),
    [scene.doors, closedDoors],
  );
  const hotspotStats = useMemo(
    () => (solved && scene.zones.length ? zoneStats(solved, scene.zones, thresholdMs) : []),
    [solved, scene.zones, thresholdMs],
  );

  useEffect(() => {
    setSolved(solved);
  }, [solved, setSolved]);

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
          {/* Splats are unlit; these only light the markers and obstacles we add. */}
          <hemisphereLight args={["#c4d2df", "#141b22", 1.2]} />
          <ambientLight intensity={0.5} />
          <directionalLight position={[20, 30, 10]} intensity={1.1} />
          <SplatWorld url={splatUrl} />
          {solved && (
            <>
              <StillAirWash field={solved} threshold={thresholdMs} />
              <AirflowField flow={solved} />
              <AirflowStreamlines field={solved} />
              <FlowWakes field={solved} obstacles={flowObstacles} walls={scene.walls} />
              <Hotspots stats={hotspotStats} />
              <SensorPods sensors={ventSensors} />
              <PlacedObstacles obstacles={placed} />
              <ProposedDevices devices={devices} proposed={proposed} />
              <ObstaclePlacer footprint={scene.footprint} />
              <TwinProbe field={solved} zones={scene.zones} stats={hotspotStats} devices={devices} />
            </>
          )}
          <SplatAisleCamera bounds={walkBounds} track={walkTrack} />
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
        <WalkerCard />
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
        <color attach="background" args={["#e8edf2"]} />
        {!activeSplat && <fog attach="fog" args={["#e8edf2", 110, 320]} />}

        <hemisphereLight args={["#ffffff", "#b9c4cf", 1.25]} />
        <directionalLight
          castShadow={!activeSplat}
          position={[45, 70, 30]}
          intensity={2.1}
          color="#fff2e0"
          shadow-mapSize={[2048, 2048]}
          shadow-camera-left={-90}
          shadow-camera-right={90}
          shadow-camera-top={90}
          shadow-camera-bottom={-90}
          shadow-camera-near={1}
          shadow-camera-far={250}
          shadow-bias={-0.0004}
        />
        <directionalLight position={[-40, 35, -25]} intensity={0.55} color="#cfe0ff" />
        <ambientLight intensity={0.75} />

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
        <SensingNodes scene={scene} />

        {!!scene.doors?.length && <Doors doors={scene.doors} flows={doorFlows} />}

        {solved && (
          <>
            <StillAirWash field={solved} threshold={thresholdMs} />
            <AirflowField flow={solved} />
            <AirflowStreamlines field={solved} />
            <FlowWakes field={solved} obstacles={flowObstacles} walls={scene.walls} />
            <Hotspots stats={hotspotStats} />
            <SensorPods sensors={ventSensors} />
            <PlacedObstacles obstacles={placed} />
            <ProposedDevices devices={devices} proposed={proposed} />
            <ObstaclePlacer footprint={scene.footprint} />
            <TwinProbe field={solved} zones={scene.zones} stats={hotspotStats} devices={devices} />
          </>
        )}

        <PortalWalker
          twins={zoneTwins}
          portals={portals}
          activeZone={activeZoneId}
          zonePolygons={zonePolygons}
        />

        <OrbitRig />
        <OverviewCamera bounds={walkBounds} />

        <FirstPersonController
          spawn={spawn}
          colliders={activeSplat ? NO_COLLIDERS : [...geometry.colliders, ...closedDoorColliders]}
          bounds={zoneBounds}
          track={track}
          trackRadius={active?.walk_radius ?? 1}
          walkSpeed={2.2}
          sprintSpeed={4.5}
        />
      </Canvas>
      <SplatStatusBadge />
      {solved && <FlowLegend maxSpeed={solved.maxSpeed} />}
      <WalkerCard />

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
