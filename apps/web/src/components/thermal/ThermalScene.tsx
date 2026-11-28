"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type MutableRefObject } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { SolverDomain } from "@/lib/thermal/solver";
import type { MinuteRow, ShedSpec } from "@/lib/thermal/types";
import type { LiveScenario } from "@/lib/thermal/useThermalSim";
import { FieldLayers, excessColor, type LayerState } from "./FieldLayers";
import { Shed, type FanSpeedRef } from "./Shed";
import { ZoneModel } from "./ZoneModel";

// ------------------------------------------------------------------ sensors

function labelTexture() {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 96;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return { c, t };
}

function SensorPod({ spec, idx, rowRef, hot }: {
  spec: ShedSpec; idx: number; rowRef: MutableRefObject<MinuteRow | null>; hot: boolean;
}) {
  const s = spec.sensors[idx];
  const { c, t } = useMemo(labelTexture, []);
  const last = useRef("");
  const led = useRef<THREE.MeshStandardMaterial>(null);
  useFrame(() => {
    const row = rowRef.current;
    if (!row) return;
    const T = row.T[idx];
    const txt = `${s.id}|${T.toFixed(1)}|${hot ? 1 : 0}`;
    if (txt === last.current) return;
    last.current = txt;
    const g = c.getContext("2d")!;
    g.clearRect(0, 0, 256, 96);
    const [r, gg, b] = excessColor(T - row.tOut);
    g.fillStyle = "rgba(8,12,18,0.86)";
    g.beginPath(); g.roundRect(4, 4, 248, 88, 14); g.fill();
    g.fillStyle = `rgb(${r},${gg},${b})`;
    g.fillRect(4, 4, 10, 88);
    g.fillStyle = "#93a4b4"; g.font = "600 22px ui-monospace, Consolas, monospace";
    g.fillText(`${s.id} · ${s.role.toUpperCase()}`, 26, 32);
    g.fillStyle = "#eef4f9"; g.font = "700 40px ui-monospace, Consolas, monospace";
    g.fillText(`${T.toFixed(1)}°C`, 26, 78);
    if (hot) { g.fillStyle = "#ff6b5e"; g.font = "700 20px ui-monospace, Consolas, monospace"; g.fillText("HOTSPOT", 168, 78); }
    t.needsUpdate = true;
    if (led.current) led.current.emissive.set(hot ? "#ff3b30" : "#2bff88");
  });
  const pole = s.role !== "ceiling" && s.role !== "exhaust" && s.y < 3;
  return (
    <group position={[s.x, s.y, s.z]}>
      <mesh castShadow><boxGeometry args={[0.16, 0.22, 0.1]} /><meshStandardMaterial color="#eef2f5" roughness={0.4} /></mesh>
      <mesh position={[0, 0.07, 0.055]}><sphereGeometry args={[0.025, 8, 6]} /><meshStandardMaterial ref={led} color="#111" emissive="#2bff88" emissiveIntensity={2} /></mesh>
      {pole && <mesh position={[0, -s.y / 2, 0]}><cylinderGeometry args={[0.02, 0.02, s.y, 6]} /><meshStandardMaterial color="#3a4048" /></mesh>}
      {s.role === "ceiling" && <mesh position={[0, 0.9, 0]}><cylinderGeometry args={[0.01, 0.01, 1.6, 4]} /><meshStandardMaterial color="#3a4048" /></mesh>}
      <sprite position={[0, 0.65, 0]} scale={[1.6, 0.6, 1]} renderOrder={10}>
        <spriteMaterial map={t} transparent depthTest={false} toneMapped={false} />
      </sprite>
    </group>
  );
}

// ------------------------------------------------------------------ markers (guided app)

export interface SceneMarker { id: string; x: number; z: number; color: string; title: string; value: string; note: string; pulse?: boolean; scale?: number; lift?: number }

export function Marker({ m }: { m: SceneMarker }) {
  const k = m.scale ?? 1;
  const { c, t } = useMemo(() => {
    const c = document.createElement("canvas"); c.width = 384; c.height = 150;
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return { c, t };
  }, []);
  const ring = useRef<THREE.Mesh>(null);
  const key = `${m.color}|${m.title}|${m.value}|${m.note}`;
  useEffect(() => {
    const g = c.getContext("2d")!;
    g.clearRect(0, 0, 384, 150);
    g.fillStyle = "rgba(6,10,15,0.9)"; g.beginPath(); g.roundRect(4, 4, 376, 142, 18); g.fill();
    g.strokeStyle = m.color; g.lineWidth = 4; g.beginPath(); g.roundRect(4, 4, 376, 142, 18); g.stroke();
    g.fillStyle = "#9fb0c0"; g.font = "600 24px Inter, system-ui, sans-serif"; g.fillText(m.title, 22, 40);
    g.fillStyle = "#ffffff"; g.font = "800 50px Inter, system-ui, sans-serif"; g.fillText(m.value, 22, 94);
    g.fillStyle = m.color; g.font = "700 24px Inter, system-ui, sans-serif"; g.fillText(m.note, 22, 130);
    t.needsUpdate = true;
  }, [key, c, t, m.color, m.title, m.value, m.note]);
  useFrame(({ clock }) => {
    if (!ring.current) return;
    const k = m.pulse ? 1 + 0.25 * Math.sin(clock.elapsedTime * 4) : 1;
    ring.current.scale.set(k, k, 1);
  });
  return (
    <group position={[m.x, 0, m.z]} scale={[k, k, k]}>
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.06, 0]} renderOrder={5}>
        <ringGeometry args={[0.75, 1.05, 40]} />
        <meshBasicMaterial color={m.color} transparent opacity={0.95} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh position={[0, (3.2 + (m.lift ?? 0)) / 2, 0]}>
        <cylinderGeometry args={[0.03, 0.03, 3.2 + (m.lift ?? 0), 6]} />
        <meshBasicMaterial color={m.color} transparent opacity={0.55} toneMapped={false} />
      </mesh>
      <sprite position={[0, 3.9 + (m.lift ?? 0), 0]} scale={[3.3, 1.29, 1]} renderOrder={12}>
        <spriteMaterial map={t} transparent depthTest={false} toneMapped={false} />
      </sprite>
    </group>
  );
}

// ------------------------------------------------------------------ controls

export interface CamGoal { pos: [number, number, number]; target: [number, number, number]; key: number }

const HOME: CamGoal = { pos: [41, 18.5, -9.5], target: [21, 1.0, 13.5], key: 0 };

function Orbit({ enabled, goal, home, autoRotate = false }: { enabled: boolean; goal: CamGoal | null; home: CamGoal; autoRotate?: boolean }) {
  const { camera, gl } = useThree();
  const ctl = useRef<OrbitControls | null>(null);
  const anim = useRef<{ p0: THREE.Vector3; t0: THREE.Vector3; p1: THREE.Vector3; t1: THREE.Vector3; t: number } | null>(null);
  useEffect(() => {
    if (!enabled) return;
    camera.position.set(...home.pos);
    const c = new OrbitControls(camera, gl.domElement);
    c.target.set(...home.target);
    c.enableDamping = true;
    c.dampingFactor = 0.08;
    c.maxPolarAngle = Math.PI * 0.49;
    c.minDistance = 4;
    c.maxDistance = 120;
    c.update();
    ctl.current = c;
    return () => { c.dispose(); ctl.current = null; };
  }, [enabled, camera, gl, home]);
  useEffect(() => {
    const c = ctl.current;
    if (!c) return;
    c.autoRotate = autoRotate; c.autoRotateSpeed = 0.5;
  }, [autoRotate, enabled]);
  useEffect(() => {
    const c = ctl.current;
    if (!goal || !c) return;
    anim.current = {
      p0: camera.position.clone(), t0: c.target.clone(),
      p1: new THREE.Vector3(...goal.pos), t1: new THREE.Vector3(...goal.target), t: 0,
    };
  }, [goal, camera]);
  useFrame((_, dt) => {
    const c = ctl.current;
    if (!c) return;
    const a = anim.current;
    if (a) {
      a.t = Math.min(1, a.t + dt / 2.2);
      const e = a.t < 0.5 ? 4 * a.t ** 3 : 1 - (-2 * a.t + 2) ** 3 / 2;
      camera.position.lerpVectors(a.p0, a.p1, e);
      c.target.lerpVectors(a.t0, a.t1, e);
      if (a.t >= 1) anim.current = null;
    }
    c.update();
  });
  return null;
}

export interface WalkerProbe { x: number; z: number }

function Walk({ enabled, spec, solid, probe }: {
  enabled: boolean; spec: ShedSpec; solid: Uint8Array; probe: MutableRefObject<WalkerProbe>;
}) {
  const { camera, gl } = useThree();
  const keys = useRef<Record<string, boolean>>({});
  const yaw = useRef(Math.PI * 0.75);
  const pitch = useRef(-0.05);
  useEffect(() => {
    if (!enabled) return;
    const start = spec.stations[0] ?? { x: spec.L / 2, z: spec.W / 2 };
    camera.position.set(start.x - 1.5, 1.7, start.z - 1.5);
    yaw.current = -Math.PI / 2 - 0.35;
    pitch.current = -0.05;
    const el = gl.domElement;
    let drag = false, lx = 0, ly = 0;
    const down = (e: PointerEvent) => { drag = true; lx = e.clientX; ly = e.clientY; el.setPointerCapture(e.pointerId); };
    const up = (e: PointerEvent) => { drag = false; el.releasePointerCapture?.(e.pointerId); };
    const move = (e: PointerEvent) => {
      if (!drag) return;
      yaw.current -= (e.clientX - lx) * 0.004;
      pitch.current = Math.max(-1.3, Math.min(1.3, pitch.current - (e.clientY - ly) * 0.004));
      lx = e.clientX; ly = e.clientY;
    };
    const kd = (e: KeyboardEvent) => { keys.current[e.code] = true; };
    const ku = (e: KeyboardEvent) => { keys.current[e.code] = false; };
    el.addEventListener("pointerdown", down);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointermove", move);
    window.addEventListener("keydown", kd);
    window.addEventListener("keyup", ku);
    return () => {
      el.removeEventListener("pointerdown", down);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keyup", ku);
      keys.current = {};
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, camera, gl]);
  const free = (x: number, z: number) => {
    if (x < 0.4 || z < 0.4 || x > spec.L - 0.4 || z > spec.W - 0.4) return false;
    for (const b of [...spec.obstacles.map((o) => o.box), ...spec.sources.filter((s) => s.box.y0 < 1).map((s) => s.box)]) {
      if (x > b.x0 - 0.35 && x < b.x1 + 0.35 && z > b.z0 - 0.35 && z < b.z1 + 0.35) return false;
    }
    const i = Math.floor(x), k = Math.floor(z);
    return solid[i + spec.L * (1 + spec.H * k)] !== 1;
  };
  useFrame((_, dt) => {
    if (!enabled) return;
    const k = keys.current;
    const sp = (k.ShiftLeft || k.ShiftRight ? 5 : 2.2) * Math.min(dt, 0.05);
    const fx = -Math.sin(yaw.current), fz = -Math.cos(yaw.current);
    let dx = 0, dz = 0;
    if (k.KeyW || k.ArrowUp) { dx += fx; dz += fz; }
    if (k.KeyS || k.ArrowDown) { dx -= fx; dz -= fz; }
    if (k.KeyA || k.ArrowLeft) { dx += fz; dz -= fx; }
    if (k.KeyD || k.ArrowRight) { dx -= fz; dz += fx; }
    const len = Math.hypot(dx, dz);
    if (len > 0) {
      const nx = camera.position.x + (dx / len) * sp, nz = camera.position.z + (dz / len) * sp;
      if (free(nx, camera.position.z)) camera.position.x = nx;
      if (free(camera.position.x, nz)) camera.position.z = nz;
    }
    camera.position.y = 1.7;
    camera.rotation.set(pitch.current, yaw.current, 0, "YXZ");
    probe.current.x = camera.position.x;
    probe.current.z = camera.position.z;
  });
  return null;
}

// ------------------------------------------------------------------ root

export interface SceneProps {
  spec: ShedSpec;
  domain: SolverDomain;
  live: LiveScenario | null;
  minute: number;
  layers: LayerState;
  cutaway: boolean;
  view: "orbit" | "walk";
  retrofit: boolean;
  shields: boolean;
  hotspotExcess: number;
  hotNodes: Set<string>;
  probe: MutableRefObject<WalkerProbe>;
  camGoal: CamGoal | null;
  /** Guided app extras. */
  autoRotate?: boolean;
  home?: CamGoal;
  /** Hide roof structure so the heat map reads from above. */
  xray?: boolean;
  markers?: SceneMarker[];
  showPods?: boolean;
}

/** Default orbit framing: the pilot's hand-tuned view, or a view scaled to a plan zone. */
export function homeFor(spec: ShedSpec): CamGoal {
  if (!spec.plan) return HOME;
  const L = spec.L, W = spec.W, span = Math.max(L, W);
  return { pos: [L / 2 + span * 0.55, spec.H + span * 0.55, -span * 0.35], target: [L / 2, 1, W / 2], key: 0 };
}

function FrameSync({ live, minute, rowRef, speeds, spec }: {
  live: LiveScenario | null; minute: number; rowRef: MutableRefObject<MinuteRow | null>; speeds: FanSpeedRef; spec: ShedSpec;
}) {
  useFrame(() => {
    if (!live || !live.rows.length) { rowRef.current = null; return; }
    const row = live.rows[Math.min(live.rows.length - 1, Math.max(0, Math.round(minute)))];
    rowRef.current = row;
    const installed = spec.fans.filter((f) => !f.retrofit || live.config.retrofitMode !== null);
    installed.forEach((f, i) => { speeds.current[f.id] = row.fans[i]?.speed ?? 0; });
  });
  return null;
}

export function ThermalScene(p: SceneProps) {
  const rowRef = useRef<MinuteRow | null>(null);
  const speeds = useRef<Record<string, number>>({});
  return (
    <Canvas shadows dpr={[1, 1.75]} camera={{ fov: 55, near: 0.1, far: 400, position: [52, 26, -18] }}
      gl={{ antialias: true, powerPreference: "high-performance" }}>
      <color attach="background" args={["#0d141c"]} />
      <fog attach="fog" args={["#0d141c", 70, 190]} />
      <hemisphereLight args={["#c9dcff", "#3a3226", 0.75]} />
      <directionalLight position={[60, 55, -30]} intensity={2.2} color="#fff2dd" castShadow
        shadow-mapSize={[2048, 2048]} shadow-camera-left={-40} shadow-camera-right={40}
        shadow-camera-top={40} shadow-camera-bottom={-40} shadow-camera-far={200} shadow-bias={-0.0005} />
      <ambientLight intensity={0.25} />
      {/* high-bay lights */}
      {[8, 20, 32, 44].map((x) => <pointLight key={x} position={[x, 8.6, 12]} intensity={10} distance={22} decay={1.6} color="#fff6e5" />)}
      <FrameSync live={p.live} minute={p.minute} rowRef={rowRef} speeds={speeds} spec={p.spec} />
      {p.spec.plan && p.domain.cellType
        ? <ZoneModel spec={p.spec} cellType={p.domain.cellType} cutaway={p.cutaway || p.view === "orbit"} speeds={speeds} />
        : <Shed spec={p.spec} domain={p.domain} cutaway={p.cutaway || p.view === "orbit"} retrofit={p.retrofit} shields={p.shields} speeds={speeds} xray={p.xray} />}
      {p.live && (
        <FieldLayers spec={p.spec} live={p.live} minute={p.minute} layers={p.layers} walk={p.view === "walk"} cellType={p.spec.plan ? p.domain.cellType : undefined}
          hotspotExcess={p.hotspotExcess} solid={p.domain.solid} />
      )}
      {p.markers?.map((m) => <Marker key={m.id} m={m} />)}
      {p.showPods !== false && p.spec.sensors.map((s, i) => s.role === "outdoor" ? null : (
        <SensorPod key={s.id} spec={p.spec} idx={i} rowRef={rowRef} hot={p.hotNodes.has(s.id)} />
      ))}
      <Orbit enabled={p.view === "orbit"} goal={p.camGoal} home={useMemo(() => p.home ?? homeFor(p.spec), [p.spec, p.home])} autoRotate={p.autoRotate} />
      <Walk enabled={p.view === "walk"} spec={p.spec} solid={p.domain.solid} probe={p.probe} />
    </Canvas>
  );
}
