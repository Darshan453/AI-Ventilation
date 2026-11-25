"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { sampleCell, snapshotPair, type LiveScenario } from "@/lib/thermal/useThermalSim";
import type { ShedSpec, Snapshot } from "@/lib/thermal/types";

// ------------------------------------------------------------------ colour

/**
 * Diverging scale on "air minus outdoor" (K): neutral grey = same as outdoor,
 * blue = cooler than outdoor, yellow→red = heat the ventilation has not removed.
 */
const WARM: [number, number, number, number][] = [
  [0, 154, 163, 171], [1.5, 242, 193, 78], [4, 232, 116, 59], [7, 192, 57, 43], [11, 110, 15, 42],
];
const COOL: [number, number, number] = [47, 111, 176];

export const EXCESS_MIN = -2;
export const EXCESS_MAX = 11;

export function excessColor(dK: number): [number, number, number, number] {
  if (dK <= 0) {
    const t = Math.min(1, -dK / 2);
    const [, r0, g0, b0] = WARM[0];
    return [r0 + (COOL[0] - r0) * t, g0 + (COOL[1] - g0) * t, b0 + (COOL[2] - b0) * t, 70 + 120 * t];
  }
  for (let n = 0; n < WARM.length - 1; n++) {
    const [k0, r0, g0, b0] = WARM[n], [k1, r1, g1, b1] = WARM[n + 1];
    if (dK <= k1) {
      const t = (dK - k0) / (k1 - k0);
      return [r0 + (r1 - r0) * t, g0 + (g1 - g0) * t, b0 + (b1 - b0) * t, Math.min(225, 70 + 160 * (dK / 4))];
    }
  }
  const last = WARM[WARM.length - 1];
  return [last[1], last[2], last[3], 225];
}

export const LEGEND_STOPS = [-2, 0, 1.5, 4, 7, 11];

// ------------------------------------------------------------------ helpers

function lerpField(pair: { a: Snapshot; b: Snapshot; t: number }, key: "T" | "U" | "V" | "W",
                   NX: number, NY: number, NZ: number, x: number, y: number, z: number) {
  const va = sampleCell(pair.a[key], NX, NY, NZ, x, y, z);
  if (pair.t === 0 || pair.a === pair.b) return va;
  return va + (sampleCell(pair.b[key], NX, NY, NZ, x, y, z) - va) * pair.t;
}

function tOutAt(live: LiveScenario, minute: number) {
  const r = live.rows[Math.min(live.rows.length - 1, Math.max(0, Math.round(minute)))];
  return r ? r.tOut : 30;
}

// ------------------------------------------------------------------ slices

export type SliceMode = "worker" | "ceiling" | "vertical" | "off";
export type FieldSource = "model" | "sensors";

function useDataTexture(w: number, h: number) {
  return useMemo(() => {
    const data = new Uint8Array(w * h * 4);
    const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return { tex, data };
  }, [w, h]);
}

function HorizontalSlice({ spec, live, minute, y, source, mask }: {
  spec: ShedSpec; live: LiveScenario; minute: number; y: number; source: FieldSource; mask?: Uint8Array;
}) {
  const { L: NX, W: NZ, H: NY } = spec;
  const { tex, data } = useDataTexture(NX, NZ);
  useEffect(() => {
    const pair = snapshotPair(live.snapshots, minute);
    if (!pair) return;
    const tOut = tOutAt(live, minute);
    let pts: { x: number; z: number; v: number }[] = [];
    if (source === "sensors") {
      const row = live.rows[Math.min(live.rows.length - 1, Math.round(minute))];
      if (row) pts = spec.sensors
        .map((s, i) => ({ s, v: row.T[i] }))
        .filter(({ s }) => s.role !== "outdoor" && s.role !== "ceiling" && s.y < 3)
        .map(({ s, v }) => ({ x: s.x, z: s.z, v }));
    }
    for (let k = 0; k < NZ; k++)
      for (let i = 0; i < NX; i++) {
        let T: number;
        if (source === "sensors" && pts.length) {
          let num = 0, den = 0;
          for (const p of pts) {
            const d2 = (p.x - i - 0.5) ** 2 + (p.z - k - 0.5) ** 2 + 0.25;
            const w = 1 / d2;
            num += w * p.v; den += w;
          }
          T = num / den;
        } else {
          T = lerpField(pair, "T", NX, NY, NZ, i + 0.5, y, k + 0.5);
        }
        const [r, g, b, a] = excessColor(T - tOut);
        const o = 4 * (i + NX * (NZ - 1 - k));
        const hidden = mask && mask[i + NX * (Math.min(NY - 1, Math.floor(y)) + NY * k)] !== 0;
        data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = hidden ? 0 : a;
      }
    tex.needsUpdate = true;
  }, [live, minute, y, source, spec, NX, NY, NZ, tex, data, mask]);
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[NX / 2, y, NZ / 2]} renderOrder={2}>
      <planeGeometry args={[NX, NZ]} />
      <meshBasicMaterial map={tex} transparent depthWrite={false} side={THREE.DoubleSide} toneMapped={false} />
    </mesh>
  );
}

function VerticalSlice({ spec, live, minute, z, mask }: { spec: ShedSpec; live: LiveScenario; minute: number; z: number; mask?: Uint8Array }) {
  const { L: NX, W: NZ, H: NY } = spec;
  const { tex, data } = useDataTexture(NX, NY);
  useEffect(() => {
    const pair = snapshotPair(live.snapshots, minute);
    if (!pair) return;
    const tOut = tOutAt(live, minute);
    for (let j = 0; j < NY; j++)
      for (let i = 0; i < NX; i++) {
        const T = lerpField(pair, "T", NX, NY, NZ, i + 0.5, j + 0.5, z);
        const [r, g, b, a] = excessColor(T - tOut);
        const o = 4 * (i + NX * j);
        const hidden = mask && mask[i + NX * (j + NY * Math.min(NZ - 1, Math.floor(z)))] !== 0;
        data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = hidden ? 0 : Math.max(a, 120);
      }
    tex.needsUpdate = true;
  }, [live, minute, z, NX, NY, NZ, tex, data, mask]);
  return (
    <mesh position={[NX / 2, NY / 2, z]} renderOrder={2}>
      <planeGeometry args={[NX, NY]} />
      <meshBasicMaterial map={tex} transparent depthWrite={false} side={THREE.DoubleSide} toneMapped={false} />
    </mesh>
  );
}

// ------------------------------------------------------------------ hotspots

/** Cells at worker height ≥ excess threshold for ≥10% of the minutes simulated so far (from snapshots). */
export function hotShare(spec: ShedSpec, live: LiveScenario, uptoMinute: number, excess: number): Float32Array {
  const { L: NX, W: NZ, H: NY } = spec;
  const share = new Float32Array(NX * NZ);
  const snaps = live.snapshots.filter((s) => s.minute <= uptoMinute);
  if (!snaps.length) return share;
  for (const s of snaps) {
    const tOut = tOutAt(live, s.minute);
    for (let k = 0; k < NZ; k++)
      for (let i = 0; i < NX; i++)
        if (s.T[i + NX * (1 + NY * k)] - tOut >= excess) share[i + NX * k] += 1;
  }
  for (let q = 0; q < share.length; q++) share[q] /= snaps.length;
  return share;
}

function HotspotCells({ spec, live, minute, excess, solidFloor }: {
  spec: ShedSpec; live: LiveScenario; minute: number; excess: number; solidFloor: Uint8Array;
}) {
  const { L: NX, W: NZ } = spec;
  const mesh = useRef<THREE.InstancedMesh>(null);
  const nSnap = live.snapshots.filter((s) => s.minute <= minute).length;
  useEffect(() => {
    const m = mesh.current;
    if (!m) return;
    const share = hotShare(spec, live, minute, excess);
    const o = new THREE.Object3D();
    let n = 0;
    for (let k = 0; k < NZ; k++)
      for (let i = 0; i < NX; i++) {
        if (solidFloor[i + NX * k] || share[i + NX * k] < 0.1) continue;
        o.position.set(i + 0.5, 0.03, k + 0.5);
        o.rotation.set(-Math.PI / 2, 0, 0);
        o.updateMatrix();
        m.setMatrixAt(n++, o.matrix);
      }
    m.count = n;
    m.instanceMatrix.needsUpdate = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nSnap, live, excess, spec]);
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, NX * NZ]} renderOrder={3}>
      <planeGeometry args={[0.86, 0.86]} />
      <meshBasicMaterial color="#ff3b30" transparent opacity={0.42} depthWrite={false} toneMapped={false} />
    </instancedMesh>
  );
}

// ------------------------------------------------------------------ particles

const N_PART = 2600;

let dotTex: THREE.Texture | null = null;
function dot() {
  if (dotTex) return dotTex;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, "rgba(255,255,255,1)"); grd.addColorStop(0.45, "rgba(255,255,255,0.8)"); grd.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  dotTex = new THREE.CanvasTexture(c);
  return dotTex;
}

function Particles({ spec, live, minute, blocked, walk }: {
  spec: ShedSpec; live: LiveScenario; minute: number; blocked: (x: number, y: number, z: number) => boolean; walk: boolean;
}) {
  const { L: NX, W: NZ, H: NY } = spec;
  const minuteRef = useRef(minute);
  minuteRef.current = minute;
  const { geo, pos, col, age, life } = useMemo(() => {
    const pos = new Float32Array(N_PART * 3), col = new Float32Array(N_PART * 3);
    const age = new Float32Array(N_PART), life = new Float32Array(N_PART);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return { geo, pos, col, age, life };
  }, []);

  const spawn = (n: number) => {
    // 35% at inlets so the supply streams read clearly; the rest anywhere in the hall.
    for (let tries = 0; tries < 20; tries++) {
      let x: number, y: number, z: number;
      const r = Math.random();
      const inlets = spec.openings.filter((o) => o.kind !== "roof-vent");
      if (r < 0.35 && inlets.length) {
        const o = inlets[Math.floor(Math.random() * inlets.length)];
        if (o.cells?.length) {
          const q = o.cells[Math.floor(Math.random() * o.cells.length)];
          const i = q % NX, j = Math.floor(q / NX) % NY, k = Math.floor(q / (NX * NY));
          x = i + Math.random(); y = j + Math.random(); z = k + Math.random();
          pos[3 * n] = x; pos[3 * n + 1] = y; pos[3 * n + 2] = z;
          age[n] = 0; life[n] = 5 + Math.random() * 9;
          return;
        }
        const a = o.a0 + Math.random() * (o.a1 - o.a0), b = o.b0 + Math.random() * (o.b1 - o.b0);
        if (o.side === "x0") { x = 0.3; y = b; z = a; }
        else if (o.side === "x1") { x = NX - 0.3; y = b; z = a; }
        else if (o.side === "z0") { x = a; y = b; z = 0.3; }
        else { x = a; y = b; z = NZ - 0.3; }
      } else {
        x = Math.random() * NX; y = 0.2 + Math.random() * (NY - 0.4); z = Math.random() * NZ;
      }
      if (blocked(x, y, z)) continue;
      pos[3 * n] = x; pos[3 * n + 1] = y; pos[3 * n + 2] = z;
      age[n] = 0; life[n] = 5 + Math.random() * 9;
      return;
    }
  };

  useEffect(() => {
    for (let n = 0; n < N_PART; n++) { spawn(n); age[n] = Math.random() * life[n]; }
    geo.attributes.position.needsUpdate = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geo]);

  useFrame((_, rawDt) => {
    const pair = snapshotPair(live.snapshots, minuteRef.current);
    if (!pair) return;
    const dt = Math.min(0.05, rawDt);
    const tOut = tOutAt(live, minuteRef.current);
    const SPEEDUP = 2; // visual time-lapse of the air motion
    for (let n = 0; n < N_PART; n++) {
      let x = pos[3 * n], y = pos[3 * n + 1], z = pos[3 * n + 2];
      const u = lerpField(pair, "U", NX, NY, NZ, x, y, z);
      const v = lerpField(pair, "V", NX, NY, NZ, x, y, z);
      const w = lerpField(pair, "W", NX, NY, NZ, x, y, z);
      x += u * dt * SPEEDUP; y += v * dt * SPEEDUP; z += w * dt * SPEEDUP;
      age[n] += dt;
      const sp = Math.hypot(u, v, w);
      if (age[n] > life[n] || x < -0.5 || x > NX + 0.5 || y < 0 || y > NY + 0.3 || z < -0.5 || z > NZ + 0.5 || blocked(x, y, z) || sp < 0.02) {
        spawn(n);
        x = pos[3 * n]; y = pos[3 * n + 1]; z = pos[3 * n + 2];
      }
      pos[3 * n] = x; pos[3 * n + 1] = y; pos[3 * n + 2] = z;
      const T = lerpField(pair, "T", NX, NY, NZ, x, y, z);
      const [r, g, b] = excessColor(T - tOut);
      const fade = Math.min(1, age[n] / 0.8, (life[n] - age[n]) / 0.8);
      const lift = 0.35 + 0.65 * Math.min(1, sp / 0.6);
      col[3 * n] = (r / 255) * fade * lift + 0.15 * fade;
      col[3 * n + 1] = (g / 255) * fade * lift + 0.2 * fade;
      col[3 * n + 2] = (b / 255) * fade * lift + 0.25 * fade;
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
  });

  return (
    <points geometry={geo} renderOrder={4}>
      <pointsMaterial size={walk ? 0.05 : 0.16} map={dot()} alphaTest={0.02} vertexColors transparent opacity={0.95} depthWrite={false} sizeAttenuation blending={THREE.AdditiveBlending} toneMapped={false} />
    </points>
  );
}

// ------------------------------------------------------------------ root

export interface LayerState {
  slice: SliceMode;
  source: FieldSource;
  particles: boolean;
  hotspots: boolean;
  zSlice: number;
}

export function FieldLayers({ spec, live, minute, layers, hotspotExcess, solid, walk = false, cellType }: {
  spec: ShedSpec; live: LiveScenario; minute: number; layers: LayerState; hotspotExcess: number; solid: Uint8Array; walk?: boolean; cellType?: Uint8Array;
}) {
  const { L: NX, W: NZ, H: NY } = spec;
  const blocked = useMemo(() => (x: number, y: number, z: number) => {
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
    if (i < 0 || j < 0 || k < 0 || i >= NX || j >= NY || k >= NZ) return false;
    return solid[i + NX * (j + NY * k)] === 1;
  }, [solid, NX, NY, NZ]);
  const solidFloor = useMemo(() => {
    const f = new Uint8Array(NX * NZ);
    for (let k = 0; k < NZ; k++) for (let i = 0; i < NX; i++) f[i + NX * k] = cellType ? (cellType[i + NX * (1 + NY * k)] !== 0 ? 1 : 0) : solid[i + NX * (1 + NY * k)];
    return f;
  }, [solid, cellType, NX, NY, NZ]);
  if (!live.snapshots.length) return null;
  const m = Math.round(minute);
  return (
    <group>
      {layers.slice === "worker" && <HorizontalSlice spec={spec} live={live} minute={m} y={1.5} source={layers.source} mask={cellType} />}
      {layers.slice === "ceiling" && <HorizontalSlice spec={spec} live={live} minute={m} y={Math.min(8.5, NY - 1.5)} source="model" mask={cellType} />}
      {layers.slice === "vertical" && <VerticalSlice spec={spec} live={live} minute={m} z={Math.min(NZ - 0.5, layers.zSlice)} mask={cellType} />}
      {layers.hotspots && <HotspotCells spec={spec} live={live} minute={m} excess={hotspotExcess} solidFloor={solidFloor} />}
      {layers.particles && <Particles spec={spec} live={live} minute={minute} blocked={blocked} walk={walk} />}
    </group>
  );
}
