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
import { floorMaterials } from "./floorMaterials";
import { Equipment, MODEL_HEIGHT, Worker, mats } from "./industrialModels";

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
  excluded: string[]; selected: string[]; onSelect: (id: string, additive: boolean) => void;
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

function Floor({ id, pts, kind, selected, onSelect }: { id: string; pts: P2[]; kind: string; selected: boolean; onSelect: (id: string, add: boolean) => void }) {
  const geom = useMemo(() => {
    const s = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
    return new THREE.ShapeGeometry(s);
  }, [pts]);
  const [hover, setHover] = useState(false);
  const F = floorMaterials();
  const mat = F[kind] ?? F.other;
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
function WallSolid({ polys, ox, oy, mpp, h }: { polys: { outer: P2[]; holes: P2[][] }[]; ox: number; oy: number; mpp: number; h: number }) {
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
  return <mesh geometry={geom} rotation={[-Math.PI / 2, 0, 0]} scale={[1, 1, h]} material={solidMats()} castShadow receiveShadow />;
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
    <directionalLight ref={ref} position={[cx + span * 0.3, span * 1.1, cz + span * 0.55]} intensity={1.55} color="#fff8ef" castShadow
      shadow-mapSize={[4096, 4096]} shadow-bias={-0.0002} shadow-normalBias={Math.max(0.03, texel * 1.5)} shadow-radius={4}
      shadow-camera-left={-r} shadow-camera-right={r} shadow-camera-top={r} shadow-camera-bottom={-r}
      shadow-camera-near={1} shadow-camera-far={span * 3} />
  );
}

// ---------------------------------------------------------------- camera

interface Goal { pos: [number, number, number]; target: [number, number, number]; key: number }
function Controls({ goal }: { goal: Goal }) {
  const { camera, gl } = useThree();
  const ctl = useRef<OrbitControls | null>(null);
  const anim = useRef<{ p0: THREE.Vector3; t0: THREE.Vector3; p1: THREE.Vector3; t1: THREE.Vector3; t: number } | null>(null);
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
    anim.current = { p0: camera.position.clone(), t0: c.target.clone(), p1: new THREE.Vector3(...goal.pos), t1: new THREE.Vector3(...goal.target), t: 0 };
  }, [goal, camera]);
  useFrame((_, dt) => {
    const c = ctl.current; if (!c) return;
    const a = anim.current;
    if (a) {
      a.t = Math.min(1, a.t + dt / 1.6);
      const e = a.t < 0.5 ? 4 * a.t ** 3 : 1 - (-2 * a.t + 2) ** 3 / 2;
      camera.position.lerpVectors(a.p0, a.p1, e); c.target.lerpVectors(a.t0, a.t1, e);
      if (a.t >= 1) anim.current = null;
    }
    c.update();
  });
  return null;
}

// ---------------------------------------------------------------- root

export function PlantView({ geo, mpp, ceiling, roomName, roomKind, eq, excluded, selected, onSelect }: Props) {
  const [ox, oy] = geo.building_bbox_px;
  const P = (x: number, y: number): P2 => [(x - ox) * mpp, (y - oy) * mpp];
  const [cutaway, setCutaway] = useState(true);
  const [labels, setLabels] = useState(true);
  const [people, setPeople] = useState(true);
  // "Realistic" = ambient occlusion + soft shadows; "Fast" for slow GPUs. Remembered per browser.
  const [hq, setHq] = useState(() => { try { return localStorage.getItem("vt-plant-quality") !== "fast"; } catch { return true; } });
  useEffect(() => { try { localStorage.setItem("vt-plant-quality", hq ? "hq" : "fast"); } catch { /* private mode */ } }, [hq]);
  // cutaway = the section-cut look of architectural plan renders: walls just above door height
  const wallH = cutaway ? Math.min(2.4, ceiling) : ceiling;

  const W = geo.building_bbox_px[2] * mpp, D = geo.building_bbox_px[3] * mpp;
  const span = Math.max(W, D), cx = W / 2, cz = D / 2;
  const views = useMemo(() => ({
    // steep three-quarter view (~55°): rooms stay readable over the walls
    iso: { pos: [cx + span * 0.3, span * 1.25, cz + span * 0.9] as [number, number, number], target: [cx, 0, cz] as [number, number, number] },
    top: { pos: [cx, span * 1.55, cz + 0.01] as [number, number, number], target: [cx, 0, cz] as [number, number, number] },
  }), [cx, cz, span]);
  const [goal, setGoal] = useState<Goal>({ ...views.iso, key: 0 });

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

  const ground = useMemo(groundMat, []);
  const slab = useMemo(() => ((geo.outline?.length ?? 0) > 2
    ? new THREE.ShapeGeometry(new THREE.Shape(geo.outline!.map(([x, y]) => new THREE.Vector2((x - ox) * mpp, -(y - oy) * mpp))))
    : null), [geo, mpp, ox, oy]);
  const labelScale = 1;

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
      <Canvas key={hq ? "hq" : "fast"} shadows={hq ? "soft" : true} dpr={hq ? [1, 1.5] : [1, 1.25]}
        camera={{ fov: 40, near: Math.max(0.1, span / 2000), far: span * 10, position: views.iso.pos }}
        gl={{ antialias: !hq, powerPreference: "high-performance" }}
        onCreated={({ gl }) => { gl.toneMapping = THREE.NeutralToneMapping; gl.toneMappingExposure = 1.05; }}>
        <color attach="background" args={["#eef0f2"]} />
        <hemisphereLight args={["#ffffff", "#c9c2b6", 0.95]} />
        <ambientLight intensity={0.12} />
        <Sun cx={cx} cz={cz} span={span} />
        {hq && <PostFX />}
        <Env />
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[cx, -0.01, cz]} material={ground} receiveShadow>
          <planeGeometry args={[span * 3.5, span * 3.5]} />
        </mesh>
        {/* building slab */}
        {slab && (
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]} receiveShadow geometry={slab}>
            <meshStandardMaterial color="#c8c6c0" roughness={1} />
          </mesh>
        )}
        {geo.rooms.filter((r) => !excluded.includes(r.id)).map((r) => (
          <Floor key={r.id} id={r.id} pts={r.polygon.map(([x, y]) => P(x, y))} kind={roomKind(r.id)} selected={selected.includes(r.id)} onSelect={onSelect} />
        ))}
        {geo.wall_polys?.length ? (
          <>
            <WallSolid polys={geo.wall_polys} ox={ox} oy={oy} mpp={mpp} h={wallH} />
            {(geo.ext_doors ?? []).map((d, i) => {
              const w = d.w * mpp, along = d.horiz ? 0 : -Math.PI / 2;
              // personnel doors get a hinged leaf; only truck-sized openings get a roller shutter
              return w < 2.2
                ? <DoorLeaf key={i} p={P(d.x, d.y)} along={along} w={Math.max(0.7, w)} />
                : <Shutter key={i} p={P(d.x, d.y)} along={along} w={Math.min(6, w)} h={wallH} />;
            })}
          </>
        ) : (
          <>
            {walls.segs.map((s, i) => <Wall key={i} a={s.a} b={s.b} t={s.t} h={wallH} ext={s.ext} />)}
            {walls.shutters.map((s, i) => <Shutter key={i} p={s.p} along={s.along} w={s.w} h={wallH} />)}
          </>
        )}
        {doorsShown.map((d) => <DoorLeaf key={d.id} p={d.p} along={d.along} w={d.w} />)}
        {items.map((it) => (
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
        {labels && geo.rooms.filter((r) => !excluded.includes(r.id) && (selected.includes(r.id) || r.bbox[2] * r.bbox[3] >= 0.035 * geo.building_bbox_px[2] * geo.building_bbox_px[3])).map((r) => {
          const [x, y, w, h] = r.bbox;
          const [lx, lz] = P(x + w / 2, y + h / 2);
          const area = Math.abs(r.polygon.reduce((acc, [px, py], k) => { const [qx, qy] = r.polygon[(k + 1) % r.polygon.length]; return acc + px * qy - qx * py; }, 0)) / 2 * mpp * mpp;
          return <Label key={r.id} text={roomName(r.id)} sub={`${Math.round(area)} m²`} p={[lx, wallH + 2, lz]} scale={labelScale} />;
        })}
        <Controls goal={goal} />
      </Canvas>
      <div className="pv-tools">
        <button onClick={() => setGoal({ ...views.iso, key: Date.now() })}>3D view</button>
        <button onClick={() => setGoal({ ...views.top, key: Date.now() })}>Top view</button>
        <button className={cutaway ? "on" : ""} onClick={() => setCutaway(!cutaway)}>{cutaway ? "Walls: cutaway" : "Walls: full height"}</button>
        <button className={labels ? "on" : ""} onClick={() => setLabels(!labels)}>Labels</button>
        <button className={people ? "on" : ""} onClick={() => setPeople(!people)}>Workers</button>
        <button className={hq ? "on" : ""} onClick={() => setHq(!hq)} title="Ambient occlusion and soft shadows; switch to Fast on slow computers">{hq ? "Realistic" : "Fast"}</button>
      </div>
      <p className="pv-hint">Drag to orbit · scroll to zoom · click a room to select it{selected.length ? ` · selected: ${selected.map(roomName).join(", ")}` : ""}</p>
    </div>
  );
}
