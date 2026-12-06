"use client";

// The whole uploaded plant in 3D: floors by room type, walls with real door gaps, roller shutters on
// exterior doors, every detected piece of equipment as a scaled industrial model, workers at hot
// equipment, soft architectural lighting. Click a room to pick it for the heat simulation.
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { VignetteShader } from "three/examples/jsm/shaders/VignetteShader.js";
import { CamTap, PlanUnderlay, RiseRig, TourCam, factoryWallMaterial, planTour, type Shot } from "./cinema";
import { floorMaterials } from "./floorMaterials";
import { Equipment, MODEL_HEIGHT, Worker, mats } from "./industrialModels";
import { REAL_CATS, RealPlant } from "./RealPlant";
import { SkyEnvironment, pbr } from "./realAssets";

type P2 = [number, number];
export interface PlantGeo {
  unit_px: number;
  building_bbox_px: [number, number, number, number];
  rooms: { id: string; polygon: P2[]; bbox: [number, number, number, number] }[];
  doors: { id: string; x: number; y: number; width_px: number; horiz: boolean; a: string; b: string | null }[];
  equipment: { id: string; bbox: [number, number, number, number]; room: string }[];
  /** interior walls [x0, y0, x1, y1, thickness] (px) — traced along the same room boundaries as the 2D check */
  walls?: number[][];
  /** door gaps in those walls, same format */
  openings?: number[][];
  /** all walls unioned into solids (interior + exterior ring, doors cut out) — preferred for 3D */
  wall_polys?: { outer: P2[]; holes: P2[][] }[];
  /** exterior doorways cut into the outer ring (px) */
  ext_doors?: { x: number; y: number; w: number; horiz: boolean }[];
  outline?: P2[];
}
export interface PlantEq { label: string; category: string; heat: "high" | "low" | "none"; real: boolean }

interface Props {
  geo: PlantGeo; mpp: number; ceiling: number;
  roomName: (id: string) => string; roomKind: (id: string) => string; eq: (id: string) => PlantEq;
  excluded: string[]; selected: string[]; onSelect?: (id: string, additive: boolean) => void;
  /** extra R3F content drawn inside the same scene (simulation overlay, markers, proposed fans) */
  children?: React.ReactNode;
  /** force the wall height: section cut (interior) or full height (exterior) */
  walls?: "cutaway" | "full";
  /** draw the roof (exterior view) */
  roof?: boolean;
  /** hide the built-in toolbar / hint */
  bare?: boolean;
  /** dim the floor finishes so a heat map on top reads clearly */
  muted?: boolean;
  /** drive the camera from outside: a named view, re-applied whenever `key` changes */
  view?: { kind: "iso" | "top" | "exterior"; key: number };
  showLabels?: boolean;
  showPeople?: boolean;
  /** photographic site, facade, materials and real CC0 models (Poly Haven) */
  real?: boolean;
  /** "lite" drops ambient occlusion and shadows — used while a simulation shares the CPU */
  lite?: boolean;
  /** first-person walk inside the plant */
  walk?: boolean;
  onWalkExit?: () => void;
  /** fly the camera to an arbitrary point (re-applied whenever `key` changes) */
  goal?: { pos: [number, number, number]; target: [number, number, number]; key: number } | null;
  /** the source drawing (shown on the ground during the intro) */
  drawing?: string;
  /** play the "plan rises into a building" intro on first show */
  intro?: boolean;
  onIntro?: (step: number) => void;
  /** start the cinematic tour (a new key restarts it) */
  tour?: number;
  onTour?: (e: { i: number; fade: "in" | "out"; shot: Shot; n: number } | { end: true }) => void;
}

// ---------------------------------------------------------------- textures

function canvasTex(size: number, draw: (g: CanvasRenderingContext2D, s: number) => void, metres: number) {
  const c = document.createElement("canvas"); c.width = c.height = size;
  draw(c.getContext("2d")!, size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / metres, 1 / metres);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
function noise(g: CanvasRenderingContext2D, s: number, base: string, n: number, spread: number, alpha: number) {
  g.fillStyle = base; g.fillRect(0, 0, s, s);
  for (let i = 0; i < n; i++) {
    const v = Math.random() * spread - spread / 2;
    g.fillStyle = v > 0 ? `rgba(255,255,255,${alpha * Math.random()})` : `rgba(0,0,0,${alpha * Math.random()})`;
    const r = Math.random() * 2.2 + 0.4;
    g.fillRect(Math.random() * s, Math.random() * s, r, r);
  }
}
function groundMat() {
  // site around the building: pale paving with a faint 5 m grid, like an architectural model base
  const t = canvasTex(256, (g, s) => {
    noise(g, s, "#e4e6e7", 3000, 1, 0.05);
    g.strokeStyle = "rgba(120,130,140,.10)"; g.lineWidth = 1;
    for (let i = 0; i <= 5; i++) { const k = (i * s) / 5; g.beginPath(); g.moveTo(k, 0); g.lineTo(k, s); g.moveTo(0, k); g.lineTo(s, k); g.stroke(); }
  }, 5);
  return new THREE.MeshStandardMaterial({ map: t, roughness: 1 });
}
let _halo: THREE.Texture | null = null;
function haloTex() {
  if (_halo) return _halo;
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const gr = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  gr.addColorStop(0, "rgba(255,110,30,0.75)"); gr.addColorStop(0.5, "rgba(255,80,20,0.25)"); gr.addColorStop(1, "rgba(255,60,0,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  _halo = new THREE.CanvasTexture(c);
  return _halo;
}

// ---------------------------------------------------------------- pieces

function Floor({ id, pts, kind, selected, onSelect, realMat }: { id: string; pts: P2[]; kind: string; selected: boolean; onSelect: (id: string, add: boolean) => void; realMat?: THREE.Material }) {
  const geom = useMemo(() => {
    const s = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
    return new THREE.ShapeGeometry(s);
  }, [pts]);
  const [hover, setHover] = useState(false);
  const F = floorMaterials();
  const mat = realMat ?? F[kind] ?? F.other;
  return (
    <group>
      <mesh geometry={geom} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]} material={mat} receiveShadow
        onPointerOver={(e) => { e.stopPropagation(); setHover(true); document.body.style.cursor = "pointer"; }}
        onPointerOut={() => { setHover(false); document.body.style.cursor = ""; }}
        onClick={(e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); onSelect(id, e.nativeEvent.shiftKey); }} />
      {(selected || hover) && (
        <mesh geometry={geom} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} renderOrder={2}>
          <meshBasicMaterial color={selected ? "#ff6a2b" : "#38d3e2"} transparent opacity={selected ? 0.28 : 0.14} depthWrite={false} />
        </mesh>
      )}
    </group>
  );
}

let _wallMats: { int: THREE.MeshStandardMaterial; ext: THREE.MeshStandardMaterial; cap: THREE.MeshStandardMaterial } | null = null;
function wallMats() {
  return (_wallMats ??= {
    int: new THREE.MeshStandardMaterial({ color: "#f3f1ec", roughness: 0.92 }),
    ext: new THREE.MeshStandardMaterial({ color: "#e9e4dc", roughness: 0.92 }),
    cap: new THREE.MeshStandardMaterial({ color: "#2b3035", roughness: 0.7 }),
  });
}

function Wall({ a, b, t, h, ext }: { a: P2; b: P2; t: number; h: number; ext?: boolean }) {
  const M = wallMats();
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
  if (len < 0.05) return null;
  const ang = -Math.atan2(dz, dx);
  return (
    <group position={[(a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2]} rotation={[0, ang, 0]}>
      <mesh position={[0, h / 2, 0]} material={ext ? M.ext : M.int} castShadow receiveShadow><boxGeometry args={[len + t, h, t]} /></mesh>
      <mesh position={[0, h + 0.03, 0]} material={M.cap}><boxGeometry args={[len + t + 0.01, 0.06, t + 0.01]} /></mesh>
    </group>
  );
}

let _solidMats: THREE.MeshStandardMaterial[] | null = null;
/** [cut top, sides] — like an architectural model: light-grey section cut on matte white plaster */
function solidMats() {
  return (_solidMats ??= [
    new THREE.MeshStandardMaterial({ color: "#d4d2cc", roughness: 0.95 }),
    new THREE.MeshStandardMaterial({ color: "#f4f2ee", roughness: 0.9 }),
  ]);
}

/** Every wall as one extruded solid (unioned and traced by the backend): clean corners, door gaps open. */
function WallSolid({ polys, ox, oy, mpp, h, material }: { polys: { outer: P2[]; holes: P2[][] }[]; ox: number; oy: number; mpp: number; h: number; material?: THREE.Material }) {
  const geom = useMemo(() => {
    const v = ([x, y]: P2) => new THREE.Vector2((x - ox) * mpp, -(y - oy) * mpp);
    const shapes = polys.map((p) => {
      const s = new THREE.Shape(p.outer.map(v));
      s.holes = p.holes.map((hh) => new THREE.Path(hh.map(v)));
      return s;
    });
    return new THREE.ExtrudeGeometry(shapes, { depth: 1, bevelEnabled: false, curveSegments: 1 });
  }, [polys, ox, oy, mpp]);
  useEffect(() => () => geom.dispose(), [geom]);
  // shape is in (x, −z); rotating −90° about X stands the extrusion (local +z) up along world +y
  return <mesh geometry={geom} rotation={[-Math.PI / 2, 0, 0]} scale={[1, 1, h]} material={material ?? solidMats()} castShadow receiveShadow />;
}

/** Ground-truth-ish ambient occlusion (GTAO): soft contact shadows in corners, under machines and along
 * wall bases — the single biggest cue that makes a model read as "rendered". Takes over the frame. */
function PostFX() {
  const { gl, scene, camera, size } = useThree();
  const composer = useMemo(() => {
    const rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: 4 });
    const c = new EffectComposer(gl, rt);
    c.addPass(new RenderPass(scene, camera));
    const ao = new GTAOPass(scene, camera, 2, 2);
    ao.output = GTAOPass.OUTPUT.Default;
    ao.blendIntensity = 0.9;
    ao.updateGtaoMaterial({ radius: 1.6, distanceExponent: 1.4, thickness: 2.5, scale: 1.1, samples: 16, distanceFallOff: 1, screenSpaceRadius: false });
    ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 5, rings: 2, samples: 16 });
    c.addPass(ao);
    // bloom only catches HDR highlights (lamp lenses, hot glows), then a soft lens vignette
    c.addPass(new UnrealBloomPass(new THREE.Vector2(size.width, size.height), 0.55, 0.5, 1.9));
    const vig = new ShaderPass(VignetteShader);
    vig.uniforms.offset.value = 0.92; vig.uniforms.darkness.value = 1.15;
    c.addPass(vig);
    c.addPass(new OutputPass());
    return c;
  }, [gl, scene, camera]);
  useEffect(() => {
    composer.setPixelRatio(Math.min(gl.getPixelRatio(), 1.5));
    composer.setSize(size.width, size.height);
  }, [composer, gl, size.width, size.height]);
  useEffect(() => () => composer.dispose(), [composer]);
  useFrame(() => composer.render(), 1);
  return null;
}

function Shutter({ p, along, w, h }: { p: P2; along: number; w: number; h: number }) {
  const M = mats();
  const top = Math.min(h, 4.2);
  return (
    <group position={[p[0], 0, p[1]]} rotation={[0, along, 0]}>
      {[-1, 1].map((s) => <mesh key={s} position={[s * (w / 2 + 0.08), top / 2, 0]} material={M.hazard} castShadow><boxGeometry args={[0.16, top, 0.3]} /></mesh>)}
      <mesh position={[0, top - 0.25, 0]} material={M.steel} castShadow><boxGeometry args={[w + 0.3, 0.5, 0.45]} /></mesh>
      <mesh position={[0, top - 0.8, 0]} material={M.stainless} castShadow><boxGeometry args={[w, 0.6, 0.06]} /></mesh>
      <mesh position={[0, 0.015, 0]} material={M.hazard} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[w, 0.25]} /></mesh>
    </group>
  );
}

function DoorLeaf({ p, along, w }: { p: P2; along: number; w: number }) {
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#8a6a4a", roughness: 0.6 }), []);
  if (w > 2.4) {
    return <mesh position={[p[0], 0.015, p[1]]} rotation={[-Math.PI / 2, 0, along]} material={mats().hazard}><planeGeometry args={[w, 0.2]} /></mesh>;
  }
  const leaf = Math.min(1.2, w * 0.95);
  return (
    <group position={[p[0], 0, p[1]]} rotation={[0, along, 0]}>
      <group position={[-w / 2, 0, 0]} rotation={[0, -0.75, 0]}>
        <mesh position={[leaf / 2, 1.05, 0]} material={mat} castShadow><boxGeometry args={[leaf, 2.1, 0.05]} /></mesh>
      </group>
    </group>
  );
}

function Label({ text, sub, p, scale }: { text: string; sub: string; p: [number, number, number]; scale: number }) {
  const tex = useMemo(() => {
    const c = document.createElement("canvas"); c.width = 512; c.height = 128;
    const g = c.getContext("2d")!;
    g.font = "700 46px Inter, 'Host Grotesk', system-ui, sans-serif";
    const tw = Math.min(500, Math.max(g.measureText(text).width, 160) + 40);
    g.fillStyle = "rgba(255,255,255,0.92)"; g.beginPath(); g.roundRect((512 - tw) / 2, 8, tw, 112, 22); g.fill();
    g.fillStyle = "#16191d"; g.textAlign = "center"; g.fillText(text.length > 22 ? text.slice(0, 21) + "…" : text, 256, 62);
    g.font = "500 32px Inter, system-ui, sans-serif"; g.fillStyle = "#5b6570"; g.fillText(sub, 256, 104);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }, [text, sub]);
  return (
    <sprite position={p} scale={[0.15 * scale, 0.0375 * scale, 1]} renderOrder={20}>
      <spriteMaterial map={tex} transparent depthTest={false} sizeAttenuation={false} />
    </sprite>
  );
}

/** Soft studio reflections so painted and stainless metal read as metal. */
function Env() {
  const { gl, scene } = useThree();
  useEffect(() => {
    const pm = new THREE.PMREMGenerator(gl);
    const env = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    (scene as THREE.Scene & { environmentIntensity?: number }).environmentIntensity = 0.75;
    return () => { scene.environment = null; env.dispose(); pm.dispose(); };
  }, [gl, scene]);
  return null;
}

function Sun({ cx, cz, span }: { cx: number; cz: number; span: number }) {
  const ref = useRef<THREE.DirectionalLight>(null);
  const { scene } = useThree();
  useEffect(() => {
    const l = ref.current; if (!l) return;
    l.target.position.set(cx, 0, cz); scene.add(l.target);
    return () => { scene.remove(l.target); };
  }, [cx, cz, scene]);
  const r = span * 0.75;
  // normal bias ≈ 1.5 shadow texels: kills the striped "shadow acne" on flat machine tops at plant scale
  const texel = (2 * r) / 4096;
  return (
    <directionalLight ref={ref} position={[cx + span * 0.7, span * 0.75, cz + span * 0.6]} intensity={1.9} color="#ffeed8" castShadow
      shadow-mapSize={[4096, 4096]} shadow-bias={-0.0002} shadow-normalBias={Math.max(0.03, texel * 1.5)} shadow-radius={4}
      shadow-camera-left={-r} shadow-camera-right={r} shadow-camera-top={r} shadow-camera-bottom={-r}
      shadow-camera-near={1} shadow-camera-far={span * 3} />
  );
}

// ---------------------------------------------------------------- camera

interface Goal { pos: [number, number, number]; target: [number, number, number]; key: number; dur?: number }
function Controls({ goal }: { goal: Goal }) {
  const { camera, gl } = useThree();
  const ctl = useRef<OrbitControls | null>(null);
  const anim = useRef<{ p0: THREE.Vector3; t0: THREE.Vector3; p1: THREE.Vector3; t1: THREE.Vector3; t: number; dur: number } | null>(null);
  useEffect(() => {
    camera.position.set(...goal.pos);
    const c = new OrbitControls(camera, gl.domElement);
    c.target.set(...goal.target); c.enableDamping = true; c.dampingFactor = 0.08; c.maxPolarAngle = Math.PI * 0.48;
    c.minDistance = 3; c.maxDistance = 600; c.update();
    ctl.current = c;
    return () => c.dispose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera, gl]);
  useEffect(() => {
    const c = ctl.current; if (!c || goal.key === 0) return;
    anim.current = { p0: camera.position.clone(), t0: c.target.clone(), p1: new THREE.Vector3(...goal.pos), t1: new THREE.Vector3(...goal.target), t: 0, dur: goal.dur ?? 1.6 };
  }, [goal, camera]);
  useFrame((_, dt) => {
    const c = ctl.current; if (!c) return;
    const a = anim.current;
    if (a) {
      a.t = Math.min(1, a.t + dt / a.dur);
      const e = a.t < 0.5 ? 4 * a.t ** 3 : 1 - (-2 * a.t + 2) ** 3 / 2;
      camera.position.lerpVectors(a.p0, a.p1, e); c.target.lerpVectors(a.t0, a.t1, e);
      if (a.t >= 1) anim.current = null;
    }
    c.update();
  });
  return null;
}

// ---------------------------------------------------------------- walk inside (first person)

const insideP = (poly: P2[], x: number, z: number) => {
  let r = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi) r = !r;
  }
  return r;
};

/** Eye-height walk: WASD / arrows, Shift to run, drag to look, Esc to leave. Rooms are walkable, walls are
 *  not; doorways (traced openings) connect rooms. */
function WalkControls({ rooms, doors, onExit }: { rooms: P2[][]; doors: P2[]; onExit?: () => void }) {
  const { camera, gl } = useThree();
  const keys = useRef<Record<string, boolean>>({});
  const look = useRef({ yaw: 0, pitch: -0.05 });
  const ok = (x: number, z: number) => rooms.some((r) => insideP(r, x, z)) || doors.some(([dx, dz]) => Math.hypot(dx - x, dz - z) < 1.25);
  useEffect(() => {
    // start in the middle of the largest room, looking along its long side
    let best = rooms[0], ba = -1;
    for (const r of rooms) { const a = Math.abs(r.reduce((acc, [x, z], i) => { const [x2, z2] = r[(i + 1) % r.length]; return acc + x * z2 - x2 * z; }, 0)); if (a > ba) { ba = a; best = r; } }
    if (best) {
      const xs = best.map((q) => q[0]), zs = best.map((q) => q[1]);
      let cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
      if (!insideP(best, cx, cz)) { cx = best[0][0] * 0.5 + cx * 0.5; cz = best[0][1] * 0.5 + cz * 0.5; }
      camera.position.set(cx, 1.7, cz);
      look.current.yaw = Math.max(...xs) - Math.min(...xs) > Math.max(...zs) - Math.min(...zs) ? -Math.PI / 2 : 0;
    }
    const pc = camera as THREE.PerspectiveCamera;
    const prevFov = pc.fov, prevNear = pc.near;
    pc.fov = 70; pc.near = 0.05; pc.updateProjectionMatrix();
    const down = (e: KeyboardEvent) => { keys.current[e.code] = true; if (e.code === "Escape") onExit?.(); };
    const up = (e: KeyboardEvent) => { keys.current[e.code] = false; };
    let drag: { x: number; y: number } | null = null;
    const pd = (e: PointerEvent) => { drag = { x: e.clientX, y: e.clientY }; };
    const pm = (e: PointerEvent) => {
      if (!drag) return;
      look.current.yaw -= (e.clientX - drag.x) * 0.0042;
      look.current.pitch = Math.max(-1.2, Math.min(1.2, look.current.pitch - (e.clientY - drag.y) * 0.0035));
      drag = { x: e.clientX, y: e.clientY };
    };
    const pu = () => { drag = null; };
    window.addEventListener("keydown", down); window.addEventListener("keyup", up);
    gl.domElement.addEventListener("pointerdown", pd); window.addEventListener("pointermove", pm); window.addEventListener("pointerup", pu);
    return () => {
      window.removeEventListener("keydown", down); window.removeEventListener("keyup", up);
      gl.domElement.removeEventListener("pointerdown", pd); window.removeEventListener("pointermove", pm); window.removeEventListener("pointerup", pu);
      pc.fov = prevFov; pc.near = prevNear; pc.updateProjectionMatrix();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useFrame((_, dt) => {
    const k = keys.current;
    const sp = (k.ShiftLeft || k.ShiftRight ? 6 : 2.6) * Math.min(0.05, dt);
    const f = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0);
    const r = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0);
    const { yaw, pitch } = look.current;
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
    const dx = (fx * f + rx * r) * sp, dz = (fz * f + rz * r) * sp;
    const p = camera.position;
    // move per axis so you slide along walls instead of sticking
    if (dx && ok(p.x + dx + Math.sign(dx) * 0.3, p.z)) p.x += dx;
    if (dz && ok(p.x, p.z + dz + Math.sign(dz) * 0.3)) p.z += dz;
    p.y = 1.7;
    camera.lookAt(p.x + Math.sin(yaw + Math.PI) * Math.cos(pitch), p.y + Math.sin(pitch), p.z + Math.cos(yaw + Math.PI) * Math.cos(pitch));
  });
  return null;
}

// ---------------------------------------------------------------- root

const noop = () => {};
const realRoomsFor = (floors: { id: string; pts: P2[] }[], name: (id: string) => string) => floors.map((f) => ({
  name: name(f.id), pts: f.pts,
  area: Math.abs(f.pts.reduce((a, [x, z], i) => { const [x2, z2] = f.pts[(i + 1) % f.pts.length]; return a + x * z2 - x2 * z; }, 0)) / 2,
}));
/** Atmospheric perspective outside: the ground fades into a light haze toward the horizon. */
function OutdoorHaze({ span }: { span: number }) {
  const { scene } = useThree();
  useEffect(() => {
    const prev = scene.fog;
    scene.fog = new THREE.FogExp2("#c9d3dc", 0.0024 * (83 / Math.max(40, span)));
    return () => { scene.fog = prev; };
  }, [scene, span]);
  return null;
}

/** Corrugated-metal roof over the building outline with translucent ridge skylights. */
function Roof({ outline, ox, oy, mpp, h, span }: { outline: P2[]; ox: number; oy: number; mpp: number; h: number; span: number }) {
  const geom = useMemo(() => {
    const s = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2((x - ox) * mpp, -(y - oy) * mpp)));
    return new THREE.ExtrudeGeometry(s, { depth: 0.35, bevelEnabled: false, curveSegments: 1 });
  }, [outline, ox, oy, mpp]);
  useEffect(() => () => geom.dispose(), [geom]);
  const mat = useMemo(() => {
    const t = canvasTex(256, (g, sz) => {
      g.fillStyle = "#9aa3ab"; g.fillRect(0, 0, sz, sz);
      for (let x = 0; x < sz; x += 16) { const gr = g.createLinearGradient(x, 0, x + 16, 0); gr.addColorStop(0, "#7f8992"); gr.addColorStop(0.5, "#c3c9ce"); gr.addColorStop(1, "#7f8992"); g.fillStyle = gr; g.fillRect(x, 0, 16, sz); }
    }, 4);
    return new THREE.MeshStandardMaterial({ map: t, color: "#d5d9dc", metalness: 0.55, roughness: 0.42 });
  }, []);
  const xs = outline.map(([x]) => (x - ox) * mpp), zs = outline.map(([, y]) => (y - oy) * mpp);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  const n = Math.max(2, Math.round((z1 - z0) / 12));
  return (
    <group>
      <mesh geometry={geom} rotation={[-Math.PI / 2, 0, 0]} position={[0, h, 0]} material={mat} castShadow receiveShadow />
      {Array.from({ length: n }, (_, i) => (
        <mesh key={i} position={[(x0 + x1) / 2, h + 0.37, z0 + ((i + 0.5) * (z1 - z0)) / n]}>
          <boxGeometry args={[(x1 - x0) * 0.86, 0.06, Math.max(0.8, span / 90)]} />
          <meshStandardMaterial color="#cfe8f5" transparent opacity={0.75} roughness={0.15} metalness={0.1} />
        </mesh>
      ))}
    </group>
  );
}

export function PlantView({ geo, mpp, ceiling, roomName, roomKind, eq, excluded, selected, onSelect = noop, children, walls: wallsMode, roof = false, bare = false, muted = false, view, showLabels, showPeople, goal: goalProp, lite = false, real = false, walk = false, onWalkExit, drawing, intro = false, onIntro, tour = 0, onTour }: Props) {
  const [introStep, setIntroStep] = useState(intro ? 0 : 9);
  const introDone = introStep >= 3;
  const [touring, setTouring] = useState(false);
  const [tourIdx, setTourIdx] = useState(-1);
  const [tourKind, setTourKind] = useState<Shot["kind"] | null>(null);
  const interior = walk || tourKind === "interior";
  const [ox, oy] = geo.building_bbox_px;
  const P = (x: number, y: number): P2 => [(x - ox) * mpp, (y - oy) * mpp];
  const [cutaway, setCutaway] = useState(true);
  const [labelsState, setLabels] = useState(true);
  const [peopleState, setPeople] = useState(true);
  const labels = showLabels ?? labelsState;
  const people = showPeople ?? peopleState;
  // "Realistic" = ambient occlusion + soft shadows; "Fast" for slow GPUs. Remembered per browser.
  const [hq, setHq] = useState(() => { try { return localStorage.getItem("vt-plant-quality") !== "fast"; } catch { return true; } });
  useEffect(() => { try { localStorage.setItem("vt-plant-quality", hq ? "hq" : "fast"); } catch { /* private mode */ } }, [hq]);
  // cutaway = the section-cut look of architectural plan renders: walls just above door height
  const cut = !interior && !touring && (wallsMode ? wallsMode === "cutaway" : cutaway);
  const wallH = cut ? Math.min(2.4, ceiling) : ceiling;

  const W = geo.building_bbox_px[2] * mpp, D = geo.building_bbox_px[3] * mpp;
  const span = Math.max(W, D), cx = W / 2, cz = D / 2;
  const views = useMemo(() => ({
    // steep three-quarter view (~55°): rooms stay readable over the walls
    iso: { pos: [cx + span * 0.3, span * 1.25, cz + span * 0.9] as [number, number, number], target: [cx, 0, cz] as [number, number, number] },
    top: { pos: [cx, span * 1.55, cz + 0.01] as [number, number, number], target: [cx, 0, cz] as [number, number, number] },
    // street-level three-quarter view of the building from outside
    exterior: { pos: [cx + span * 0.95, span * 0.62, cz + span * 1.45] as [number, number, number], target: [cx - span * 0.08, ceiling * 0.3, cz] as [number, number, number] },
  }), [cx, cz, span, ceiling]);
  const [goal, setGoal] = useState<Goal>(() => (intro
    ? { pos: [cx + 0.01, span * 1.3, cz + span * 0.18], target: [cx, 0, cz], key: 0 }
    : { ...(view ? views[view.kind] : views.iso), key: 0 }));
  const introStepCb = (st: number) => {
    setIntroStep(st);
    onIntro?.(st);
    if (st === 1) setGoal({ ...views.exterior, key: Date.now(), dur: 3.6 });
  };
  useEffect(() => { if (view && view.key) setGoal({ ...views[view.kind], key: view.key }); }, [view, views]);
  useEffect(() => { if (goalProp && goalProp.key) setGoal(goalProp); }, [goalProp]);

  // walls: interior segments + exterior outline with gaps at outside doors
  const walls = useMemo(() => {
    const out: { a: P2; b: P2; t: number; ext?: boolean }[] = [];
    const ol = (geo.outline ?? []).map(([x, y]) => P(x, y));
    const xs = ol.map((p) => p[0]), zs = ol.map((p) => p[1]);
    const [x0, x1, z0, z1] = ol.length ? [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)] : [-1e9, 1e9, -1e9, 1e9];
    const cl = ([x, z]: P2): P2 => [Math.max(x0, Math.min(x1, x)), Math.max(z0, Math.min(z1, z))];
    for (const s of geo.walls ?? []) {
      const t = Math.max(0.18, Math.min(0.4, s[4] * mpp));
      const a = cl(P(s[0], s[1])), b = cl(P(s[2], s[3]));
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 0.4) out.push({ a, b, t });
    }
    const shutters: { p: P2; along: number; w: number }[] = [];
    const extDoors = geo.doors.filter((d) => !d.b).map((d) => ({ p: P(d.x, d.y), w: Math.max(1.2, Math.min(6, d.width_px * mpp)) }));
    for (let i = 0; i < ol.length; i++) {
      const a = ol[i], b = ol[(i + 1) % ol.length];
      const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
      if (L < 0.1) continue;
      const ux = dx / L, uz = dz / L;
      const cuts: [number, number][] = [];
      for (const d of extDoors) {
        const t = (d.p[0] - a[0]) * ux + (d.p[1] - a[1]) * uz;
        const off = Math.abs((d.p[0] - a[0]) * -uz + (d.p[1] - a[1]) * ux);
        if (t > 0.5 && t < L - 0.5 && off < 1.6) {
          cuts.push([t - d.w / 2, t + d.w / 2]);
          shutters.push({ p: [a[0] + ux * t, a[1] + uz * t], along: -Math.atan2(uz, ux), w: d.w });
        }
      }
      cuts.sort((p, q) => p[0] - q[0]);
      let s0 = 0;
      for (const [c0, c1] of cuts) {
        if (c0 > s0 + 0.1) out.push({ a: [a[0] + ux * s0, a[1] + uz * s0], b: [a[0] + ux * c0, a[1] + uz * c0], t: 0.35, ext: true });
        s0 = Math.max(s0, c1);
      }
      if (L > s0 + 0.1) out.push({ a: [a[0] + ux * s0, a[1] + uz * s0], b, t: 0.35, ext: true });
    }
    return { segs: out, shutters };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geo, mpp]);

  const items = useMemo(() => geo.equipment.map((e) => {
    const l = eq(e.id);
    if (!l.real || excluded.includes(e.room)) return null;
    const [x, y, w, h] = e.bbox;
    const [px, pz] = P(x + w / 2, y + h / 2);
    const long = w >= h;
    const mw = (long ? w : h) * mpp, md = (long ? h : w) * mpp;
    // an unlabelled "machine" smaller than ~1.5 m² is far more likely a fixture (WC, basin, cabinet,
    // chair) than plant equipment — draw it low and neutral instead of as a 2 m machine
    const cat = l.category === "machine" && mw * md < 1.5 ? "fixture" : l.category;
    const ht = Math.min(cat === "fixture" ? 0.85 : MODEL_HEIGHT[cat] ?? 1.6, Math.max(1, ceiling - 0.8));
    // yellow floor safety marking only around real industrial equipment
    const marked = !["fixture", "furniture", "workbench", "rack", "fan"].includes(cat) && mw * md >= 1.5;
    return { id: e.id, room: e.room, px, pz, rot: long ? 0 : Math.PI / 2, mw, md, ht, cat, marked, hot: l.heat === "high", label: l.label };
  }).filter((v): v is NonNullable<typeof v> => !!v),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [geo, mpp, ceiling, eq, excluded]);

  // room floor outlines in metres — memoised so the floor geometry is not rebuilt on every render
  const floors = useMemo(() => geo.rooms.filter((r) => !excluded.includes(r.id)).map((r) => ({ id: r.id, pts: r.polygon.map(([x, y]) => P(x, y)) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [geo, mpp, excluded]);
  const realItems = useMemo(() => items.filter((it) => REAL_CATS.has(it.cat)).map((it) => ({ id: it.id, cat: it.cat, px: it.px, pz: it.pz, mw: it.mw, md: it.md, ht: it.ht, rot: it.rot })), [items]);
  const extDoorsM = useMemo(() => (geo.ext_doors?.length
    ? geo.ext_doors.map((d) => ({ p: P(d.x, d.y), w: Math.max(0.8, d.w * mpp), along: d.horiz ? 0 : -Math.PI / 2 }))
    : geo.doors.filter((d) => !d.b).map((d) => ({ p: P(d.x, d.y), w: Math.max(0.9, Math.min(6, d.width_px * mpp)), along: d.horiz ? 0 : -Math.PI / 2 }))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [geo, mpp]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const outlineM = useMemo(() => (geo.outline ?? []).map(([x, y]) => P(x, y)), [geo, mpp]);
  const realRooms = useMemo(() => floors.map((f) => ({ id: f.id, pts: f.pts, kind: roomKind(f.id), area: Math.abs(f.pts.reduce((a, [x, z], i) => { const [x2, z2] = f.pts[(i + 1) % f.pts.length]; return a + x * z2 - x2 * z; }, 0)) / 2 })), [floors, roomKind]);
  const concrete = real ? pbr("hangar_concrete_floor", 4) : undefined;
  // painted block walls: a flat matte finish (a texture would stretch along the 1 m extrusion)
  const plaster = useMemo(() => (real ? new THREE.MeshStandardMaterial({ color: "#e4e2dc", roughness: 0.92, metalness: 0 }) : undefined), [real]);
  const ground = useMemo(groundMat, []);
  const slab = useMemo(() => ((geo.outline?.length ?? 0) > 2
    ? new THREE.ShapeGeometry(new THREE.Shape(geo.outline!.map(([x, y]) => new THREE.Vector2((x - ox) * mpp, -(y - oy) * mpp))))
    : null), [geo, mpp, ox, oy]);
  const labelScale = 1;
  const shots = useMemo(() => planTour(
    realRoomsFor(floors, roomName),
    items.map((it) => ({ x0: it.px - it.mw / 2, x1: it.px + it.mw / 2, z0: it.pz - it.md / 2, z1: it.pz + it.md / 2 })),
    cx, cz, span, ceiling),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [floors, items, cx, cz, span, ceiling]);
  const tourShots = useRef(shots);
  useEffect(() => { if (tour) { tourShots.current = shots; setTouring(true); setTourIdx(0); setTourKind(shots[0]?.kind ?? null); } else { setTouring(false); setTourKind(null); } },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tour]);
  const endTour = () => {
    setTouring(false); setTourIdx(-1); setTourKind(null);
    const sh = tourShots.current;
    setGoal({ pos: sh[sh.length - 1].to.p.toArray() as [number, number, number], target: [cx, 0, cz], key: 0 });
    onTour?.({ end: true });
  };

  // fly to a room when it is picked
  const first = selected[0];
  useEffect(() => {
    const r = geo.rooms.find((x) => x.id === first);
    if (!r) return;
    const [x, y, w, h] = r.bbox;
    const [rx, rz] = P(x + w / 2, y + h / 2);
    const R = Math.max(8, Math.max(w, h) * mpp);
    // near-top-down "dollhouse" close-up of the picked room, like an architectural presentation render
    setGoal({ pos: [rx + R * 0.12, R * 1.35 + 5, rz + R * 0.6], target: [rx, 0, rz], key: Date.now() });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [first]);

  // door leaves: the backend reports the exact gaps it left in the walls; older responses only have
  // door points, so fall back to doors that sit on a wall
  const doorsShown = useMemo(() => {
    if (geo.openings) {
      return geo.openings.map((s, i) => {
        const a = P(s[0], s[1]), b = P(s[2], s[3]);
        return { id: `O${i}`, p: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as P2, along: -Math.atan2(b[1] - a[1], b[0] - a[0]), w: Math.hypot(b[0] - a[0], b[1] - a[1]) };
      }).filter((d) => d.w >= 0.6);
    }
    return geo.doors.filter((d) => {
      if (!d.b) return false;
      const [px, pz] = P(d.x, d.y);
      return walls.segs.some(({ a, b }) => {
        const dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / L2));
        return Math.hypot(px - (a[0] + t * dx), pz - (a[1] + t * dz)) < 1.2;
      });
    }).map((d) => ({ id: d.id, p: P(d.x, d.y), along: d.horiz ? 0 : -Math.PI / 2, w: Math.max(0.9, Math.min(5, d.width_px * mpp)) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geo, walls, mpp]);

  return (
    <div className="pv">
      <Canvas key={lite ? "lite" : hq ? "hq" : "fast"} shadows={lite ? false : hq ? "soft" : true} dpr={lite ? 1 : hq ? [1, 1.5] : [1, 1.25]}
        camera={{ fov: 40, near: Math.max(0.1, span / 2000), far: span * 10, position: views.iso.pos }}
        gl={{ antialias: !hq, powerPreference: "high-performance" }}
        onCreated={({ gl }) => { gl.toneMapping = THREE.NeutralToneMapping; gl.toneMappingExposure = 1.05; }}>
        {(!real || muted) && <color attach="background" args={[muted && real ? "#1b222b" : "#eef0f2"]} />}
        <hemisphereLight args={["#ffffff", "#c9c2b6", interior ? 0.3 : 0.95]} />
        <CamTap />
        {!interior && real && !muted && <OutdoorHaze span={span} />}
        <ambientLight intensity={0.12} />
        <Sun cx={cx} cz={cz} span={span} />
        {hq && !lite && <PostFX />}
        {real ? <SkyEnvironment background={!muted} /> : <Env />}
        {!real && (
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[cx, -0.01, cz]} material={ground} receiveShadow>
            <planeGeometry args={[span * 3.5, span * 3.5]} />
          </mesh>
        )}
        {drawing && intro && !introDone && <PlanUnderlay src={drawing} ox={ox} oy={oy} mpp={mpp} show />}
        <RiseRig play={intro && !introDone} onStep={introStepCb}>
        {real && <RealPlant rooms={realRooms} outline={outlineM} extDoors={extDoorsM} items={realItems} ceiling={ceiling} wallsFull={!cut}
          roof={introDone && !touring && (roof || interior) || tourKind === "interior"} interior={interior} decor={!muted} cx={cx} cz={cz} span={span} />}
        {/* building slab */}
        {slab && (
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]} receiveShadow geometry={slab}>
            <meshStandardMaterial color="#c8c6c0" roughness={1} />
          </mesh>
        )}
        {floors.map((r) => (
          <Floor key={r.id} id={r.id} pts={r.pts} kind={roomKind(r.id)} selected={selected.includes(r.id)} onSelect={onSelect}
            realMat={real && ["production", "process", "storage", "logistics", "utility", "circulation", "other"].includes(roomKind(r.id)) ? concrete : undefined} />
        ))}
        {geo.wall_polys?.length ? (
          <>
            <WallSolid polys={geo.wall_polys} ox={ox} oy={oy} mpp={mpp} h={wallH} material={real && !muted ? factoryWallMaterial() : plaster} />
            {(geo.ext_doors ?? []).map((d, i) => {
              const w = d.w * mpp, along = d.horiz ? 0 : -Math.PI / 2;
              // personnel doors get a hinged leaf; only truck-sized openings get a roller shutter
              return w < 2.2
                ? <DoorLeaf key={i} p={P(d.x, d.y)} along={along} w={Math.max(0.7, w)} />
                : real ? null : <Shutter key={i} p={P(d.x, d.y)} along={along} w={Math.min(6, w)} h={wallH} />;
            })}
          </>
        ) : (
          <>
            {walls.segs.map((s, i) => <Wall key={i} a={s.a} b={s.b} t={s.t} h={wallH} ext={s.ext} />)}
            {walls.shutters.map((s, i) => <Shutter key={i} p={s.p} along={s.along} w={s.w} h={wallH} />)}
          </>
        )}
        {doorsShown.map((d) => <DoorLeaf key={d.id} p={d.p} along={d.along} w={d.w} />)}
        {items.filter((it) => !(real && REAL_CATS.has(it.cat))).map((it) => (
          <group key={it.id} position={[it.px, 0, it.pz]} rotation={[0, it.rot, 0]}>
            <Equipment category={it.cat} w={it.mw} d={it.md} h={it.ht} hot={it.hot} />
            {/* floor safety marking */}
            {it.marked && [[0, it.md / 2 + 0.45, it.mw + 0.9, 0.08], [0, -it.md / 2 - 0.45, it.mw + 0.9, 0.08], [it.mw / 2 + 0.45, 0, 0.08, it.md + 0.9], [-it.mw / 2 - 0.45, 0, 0.08, it.md + 0.9]].map(([x, z, a, b], k) => (
              <mesh key={k} position={[x, 0.018, z]} rotation={[-Math.PI / 2, 0, 0]} material={mats().yellow}><planeGeometry args={[a, b]} /></mesh>
            ))}
            {it.hot && (
              <mesh position={[0, 0.025, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={3}>
                <planeGeometry args={[it.mw * 2.2 + 3, it.md * 2.2 + 3]} />
                <meshBasicMaterial map={haloTex()} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
              </mesh>
            )}
            {people && it.hot && <group position={[0, 0, it.md / 2 + 1.1]}><Worker facing={Math.PI} /></group>}
          </group>
        ))}
        </RiseRig>
        {labels && introDone && !touring && geo.rooms.filter((r) => !excluded.includes(r.id) && (selected.includes(r.id) || r.bbox[2] * r.bbox[3] >= 0.035 * geo.building_bbox_px[2] * geo.building_bbox_px[3])).map((r) => {
          const [x, y, w, h] = r.bbox;
          const [lx, lz] = P(x + w / 2, y + h / 2);
          const area = Math.abs(r.polygon.reduce((acc, [px, py], k) => { const [qx, qy] = r.polygon[(k + 1) % r.polygon.length]; return acc + px * qy - qx * py; }, 0)) / 2 * mpp * mpp;
          return <Label key={r.id} text={roomName(r.id)} sub={`${Math.round(area)} m²`} p={[lx, wallH + 2, lz]} scale={labelScale} />;
        })}
        {roof && !real && (geo.outline?.length ?? 0) > 2 && <Roof outline={geo.outline!} ox={ox} oy={oy} mpp={mpp} h={ceiling} span={span} />}
        {muted && slab && (
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]} geometry={slab} renderOrder={1}>
            <meshBasicMaterial color="#0d1117" transparent opacity={0.35} depthWrite={false} />
          </mesh>
        )}
        {children}
        {touring
          ? <TourCam shots={tourShots.current} onShot={(i, fade) => { const sh = tourShots.current; if (fade === "in") { setTourIdx(i); setTourKind(sh[i].kind); } onTour?.({ i, fade, shot: sh[i], n: sh.length }); }} onEnd={endTour} />
          : walk
          ? <WalkControls rooms={floors.map((f) => f.pts)} doors={[...geo.doors.map((d) => P(d.x, d.y)), ...(geo.openings ?? []).map((s2) => { const a = P(s2[0], s2[1]), b = P(s2[2], s2[3]); return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as P2; })]} onExit={onWalkExit} />
          : <Controls goal={goal} />}
      </Canvas>
      {!bare && <div className="pv-tools">
        <button onClick={() => setGoal({ ...views.iso, key: Date.now() })}>3D view</button>
        <button onClick={() => setGoal({ ...views.top, key: Date.now() })}>Top view</button>
        <button className={cutaway ? "on" : ""} onClick={() => setCutaway(!cutaway)}>{cutaway ? "Walls: cutaway" : "Walls: full height"}</button>
        <button className={labels ? "on" : ""} onClick={() => setLabels(!labels)}>Labels</button>
        <button className={people ? "on" : ""} onClick={() => setPeople(!people)}>Workers</button>
        <button className={hq ? "on" : ""} onClick={() => setHq(!hq)} title="Ambient occlusion and soft shadows; switch to Fast on slow computers">{hq ? "Realistic" : "Fast"}</button>
      </div>}
      {!bare && <p className="pv-hint">Drag to orbit · scroll to zoom · click a room to select it{selected.length ? ` · selected: ${selected.map(roomName).join(", ")}` : ""}</p>}
    </div>
  );
}
