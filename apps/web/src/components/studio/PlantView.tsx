"use client";

// The whole uploaded plant in 3D: floors by room type, walls with real door gaps, roller shutters on
// exterior doors, every detected piece of equipment as a scaled industrial model, workers at hot
// equipment, soft architectural lighting. Click a room to pick it for the heat simulation.
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { Equipment, MODEL_HEIGHT, Worker, mats } from "./industrialModels";

type P2 = [number, number];
export interface PlantGeo {
  unit_px: number;
  building_bbox_px: [number, number, number, number];
  rooms: { id: string; polygon: P2[]; bbox: [number, number, number, number] }[];
  doors: { id: string; x: number; y: number; width_px: number; horiz: boolean; a: string; b: string | null }[];
  equipment: { id: string; bbox: [number, number, number, number]; room: string }[];
  walls?: number[][];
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
let _floors: Record<string, THREE.MeshStandardMaterial> | null = null;
function floorMats() {
  if (_floors) return _floors;
  const epoxy = canvasTex(512, (g, s) => noise(g, s, "#8fa39a", 9000, 1, 0.12), 6);
  const epoxyB = canvasTex(512, (g, s) => noise(g, s, "#7f8f9d", 9000, 1, 0.12), 6);
  const concrete = canvasTex(512, (g, s) => {
    noise(g, s, "#b3b1aa", 14000, 1, 0.18);
    g.strokeStyle = "rgba(60,60,60,.18)"; g.lineWidth = 2;
    for (const k of [0, s / 2]) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k, s); g.moveTo(0, k); g.lineTo(s, k); g.stroke(); }
  }, 8);
  const darkConcrete = canvasTex(512, (g, s) => noise(g, s, "#8a8b88", 12000, 1, 0.2), 6);
  const tile = canvasTex(512, (g, s) => {
    g.fillStyle = "#e9ecee"; g.fillRect(0, 0, s, s);
    g.strokeStyle = "#c3cad0"; g.lineWidth = 3;
    for (let i = 0; i <= 8; i++) { const k = (i * s) / 8; g.beginPath(); g.moveTo(k, 0); g.lineTo(k, s); g.moveTo(0, k); g.lineTo(s, k); g.stroke(); }
  }, 4.8);
  const wood = canvasTex(512, (g, s) => {
    for (let i = 0; i < 8; i++) {
      const tone = 150 + Math.floor(Math.random() * 30);
      g.fillStyle = `rgb(${tone},${tone - 40},${tone - 85})`; g.fillRect(0, (i * s) / 8, s, s / 8);
      g.fillStyle = "rgba(0,0,0,.18)"; g.fillRect(0, (i * s) / 8, s, 2);
      g.fillRect(((i * 197) % s), (i * s) / 8, 2, s / 8);
    }
  }, 2.4);
  const m = (map: THREE.Texture, rough = 0.85) => new THREE.MeshStandardMaterial({ map, roughness: rough, metalness: 0 });
  _floors = {
    production: m(epoxy, 0.55), process: m(epoxy, 0.55), storage: m(concrete), logistics: m(concrete), circulation: m(concrete),
    utility: m(darkConcrete), lab: m(epoxyB, 0.5), office: m(wood, 0.7), amenity: m(tile, 0.4), other: m(concrete),
  };
  return _floors;
}
function groundMat() {
  const t = canvasTex(256, (g, s) => {
    g.fillStyle = "#d9dfe4"; g.fillRect(0, 0, s, s);
    g.strokeStyle = "rgba(90,120,150,.18)"; g.lineWidth = 1;
    for (let i = 0; i <= 5; i++) { const k = (i * s) / 5; g.beginPath(); g.moveTo(k, 0); g.lineTo(k, s); g.moveTo(0, k); g.lineTo(s, k); g.stroke(); }
    g.strokeStyle = "rgba(90,120,150,.35)"; g.lineWidth = 2; g.strokeRect(0, 0, s, s);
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
  const F = floorMats();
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

function Wall({ a, b, t, h, ext }: { a: P2; b: P2; t: number; h: number; ext?: boolean }) {
  const M = useMemo(() => ({
    plaster: new THREE.MeshStandardMaterial({ color: ext ? "#e9e4dc" : "#f3f1ec", roughness: 0.92 }),
    cap: new THREE.MeshStandardMaterial({ color: "#2b3035", roughness: 0.7 }),
  }), [ext]);
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
  if (len < 0.05) return null;
  const ang = -Math.atan2(dz, dx);
  return (
    <group position={[(a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2]} rotation={[0, ang, 0]}>
      <mesh position={[0, h / 2, 0]} material={M.plaster} castShadow receiveShadow><boxGeometry args={[len + t, h, t]} /></mesh>
      <mesh position={[0, h + 0.03, 0]} material={M.cap}><boxGeometry args={[len + t + 0.01, 0.06, t + 0.01]} /></mesh>
    </group>
  );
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
    return <mesh position={[p[0], 0.015, p[1]]} rotation={[-Math.PI / 2, 0, -along]} material={mats().hazard}><planeGeometry args={[w, 0.2]} /></mesh>;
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
    <sprite position={p} scale={[4 * scale, 1 * scale, 1]} renderOrder={20}>
      <spriteMaterial map={tex} transparent depthTest={false} />
    </sprite>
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
  const wallH = cutaway ? Math.min(3.2, ceiling) : ceiling;

  const W = geo.building_bbox_px[2] * mpp, D = geo.building_bbox_px[3] * mpp;
  const span = Math.max(W, D), cx = W / 2, cz = D / 2;
  const views = useMemo(() => ({
    iso: { pos: [cx + span * 0.38, span * 0.78, cz + span * 0.72] as [number, number, number], target: [cx, 0, cz] as [number, number, number] },
    top: { pos: [cx, span * 1.15, cz + 0.01] as [number, number, number], target: [cx, 0, cz] as [number, number, number] },
  }), [cx, cz, span]);
  const [goal, setGoal] = useState<Goal>({ ...views.iso, key: 0 });

  // walls: interior segments + exterior outline with gaps at outside doors
  const walls = useMemo(() => {
    const out: { a: P2; b: P2; t: number; ext?: boolean }[] = [];
    for (const s of geo.walls ?? []) {
      const t = Math.max(0.18, Math.min(0.4, s[4] * mpp));
      out.push({ a: P(s[0], s[1]), b: P(s[2], s[3]), t });
    }
    const ol = (geo.outline ?? []).map(([x, y]) => P(x, y));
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
    const ht = Math.min(MODEL_HEIGHT[l.category] ?? 1.6, Math.max(1, ceiling - 0.8));
    return { id: e.id, room: e.room, px, pz, rot: long ? 0 : Math.PI / 2, mw, md, ht, cat: l.category, hot: l.heat === "high", label: l.label };
  }).filter((v): v is NonNullable<typeof v> => !!v),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [geo, mpp, ceiling, eq, excluded]);

  const ground = useMemo(groundMat, []);
  const labelScale = Math.max(1.2, span / 45);

  return (
    <div className="pv">
      <Canvas shadows dpr={[1, 1.75]} camera={{ fov: 40, near: 0.5, far: 3000, position: views.iso.pos }} gl={{ antialias: true, powerPreference: "high-performance" }}>
        <color attach="background" args={["#e4e9ed"]} />
        <hemisphereLight args={["#ffffff", "#b5ab9d", 0.95]} />
        <ambientLight intensity={0.18} />
        <directionalLight position={[cx + span * 0.35, span * 0.9, cz + span * 0.45]} intensity={2.1} color="#fff6ea" castShadow
          shadow-mapSize={[4096, 4096]} shadow-bias={-0.0004} shadow-normalBias={0.03}
          shadow-camera-left={-span * 0.75} shadow-camera-right={span * 0.75} shadow-camera-top={span * 0.75} shadow-camera-bottom={-span * 0.75}
          shadow-camera-near={1} shadow-camera-far={span * 3} target-position={[cx, 0, cz]} />
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[cx, -0.01, cz]} material={ground} receiveShadow>
          <planeGeometry args={[span * 3.5, span * 3.5]} />
        </mesh>
        {/* building slab */}
        {(geo.outline?.length ?? 0) > 2 && (
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]} receiveShadow
            geometry={new THREE.ShapeGeometry(new THREE.Shape(geo.outline!.map(([x, y]) => { const [a, b] = P(x, y); return new THREE.Vector2(a, -b); })))}>
            <meshStandardMaterial color="#c8c6c0" roughness={1} />
          </mesh>
        )}
        {geo.rooms.filter((r) => !excluded.includes(r.id)).map((r) => (
          <Floor key={r.id} id={r.id} pts={r.polygon.map(([x, y]) => P(x, y))} kind={roomKind(r.id)} selected={selected.includes(r.id)} onSelect={onSelect} />
        ))}
        {walls.segs.map((s, i) => <Wall key={i} a={s.a} b={s.b} t={s.t} h={wallH} ext={s.ext} />)}
        {walls.shutters.map((s, i) => <Shutter key={i} p={s.p} along={s.along} w={s.w} h={wallH} />)}
        {geo.doors.filter((d) => d.b).map((d) => <DoorLeaf key={d.id} p={P(d.x, d.y)} along={d.horiz ? 0 : -Math.PI / 2} w={Math.max(0.9, Math.min(5, d.width_px * mpp))} />)}
        {items.map((it) => (
          <group key={it.id} position={[it.px, 0, it.pz]} rotation={[0, it.rot, 0]}>
            <Equipment category={it.cat} w={it.mw} d={it.md} h={it.ht} hot={it.hot} />
            {/* floor safety marking */}
            {[[0, it.md / 2 + 0.45, it.mw + 0.9, 0.08], [0, -it.md / 2 - 0.45, it.mw + 0.9, 0.08], [it.mw / 2 + 0.45, 0, 0.08, it.md + 0.9], [-it.mw / 2 - 0.45, 0, 0.08, it.md + 0.9]].map(([x, z, a, b], k) => (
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
        {labels && geo.rooms.filter((r) => !excluded.includes(r.id)).map((r) => {
          const [x, y, w, h] = r.bbox;
          const [lx, lz] = P(x + w / 2, y + h / 2);
          const area = (w * h * mpp * mpp);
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
      </div>
      <p className="pv-hint">Drag to orbit · scroll to zoom · click a room to select it{selected.length ? ` · selected: ${selected.map(roomName).join(", ")}` : ""}</p>
    </div>
  );
}
