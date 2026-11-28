"use client";

// Airflow, drawn from the live solver's velocity field (grid coordinates, 1 m cells):
//  · smoke trails  — thousands of tracer particles advected through the field, each leaving a fading streak
//  · streamlines   — paths traced through the field from every opening to outside and into every fan,
//                    with dashes that flow along them at a speed proportional to the air
//  · arrows        — velocity glyphs on a 3 m grid at worker height
// Everything here is the same field the heat numbers come from; nothing is decorative.
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { excessColor } from "@/components/thermal/FieldLayers";
import type { ShedSpec, Snapshot } from "@/lib/thermal/types";

const AIR = 0;
type Field = { T: Float32Array; U: Float32Array; V: Float32Array; W: Float32Array };

export interface AirLayers { trails: boolean; streamlines: boolean; arrows: boolean; colorBy: "speed" | "heat" }

function sampler(NX: number, NY: number, NZ: number) {
  // trilinear sample of a cell-centred field at (x, y, z) in grid metres
  return (f: Float32Array, x: number, y: number, z: number) => {
    const fx = Math.min(NX - 1.001, Math.max(0, x - 0.5)), fy = Math.min(NY - 1.001, Math.max(0, y - 0.5)), fz = Math.min(NZ - 1.001, Math.max(0, z - 0.5));
    const i = Math.floor(fx), j = Math.floor(fy), k = Math.floor(fz);
    const a = fx - i, b = fy - j, c = fz - k;
    const id = (ii: number, jj: number, kk: number) => ii + NX * (jj + NY * kk);
    const c00 = f[id(i, j, k)] * (1 - a) + f[id(i + 1, j, k)] * a;
    const c10 = f[id(i, j + 1, k)] * (1 - a) + f[id(i + 1, j + 1, k)] * a;
    const c01 = f[id(i, j, k + 1)] * (1 - a) + f[id(i + 1, j, k + 1)] * a;
    const c11 = f[id(i, j + 1, k + 1)] * (1 - a) + f[id(i + 1, j + 1, k + 1)] * a;
    return (c00 * (1 - b) + c10 * b) * (1 - c) + (c01 * (1 - b) + c11 * b) * c;
  };
}

const SPEED_STOPS: [number, [number, number, number]][] = [
  [0.0, [0.10, 0.22, 0.55]], [0.08, [0.15, 0.45, 0.95]], [0.25, [0.22, 0.83, 0.89]], [0.5, [0.75, 0.98, 0.95]], [1.0, [1, 1, 1]],
];
function speedColor(s: number, out: number[]) {
  let a = SPEED_STOPS[0], b = SPEED_STOPS[SPEED_STOPS.length - 1];
  for (let n = 0; n < SPEED_STOPS.length - 1; n++) if (s >= SPEED_STOPS[n][0] && s <= SPEED_STOPS[n + 1][0]) { a = SPEED_STOPS[n]; b = SPEED_STOPS[n + 1]; break; }
  if (s > b[0]) { out[0] = b[1][0]; out[1] = b[1][1]; out[2] = b[1][2]; return; }
  const t = (s - a[0]) / Math.max(1e-6, b[0] - a[0]);
  out[0] = a[1][0] + (b[1][0] - a[1][0]) * t; out[1] = a[1][1] + (b[1][1] - a[1][1]) * t; out[2] = a[1][2] + (b[1][2] - a[1][2]) * t;
}

// ------------------------------------------------------------------ smoke trails

const N_TR = 3200, K = 10;

function Trails({ spec, field, cellType, tOut, colorBy }: { spec: ShedSpec; field: React.MutableRefObject<Field | null>; cellType: Uint8Array; tOut: number; colorBy: "speed" | "heat" }) {
  const { L: NX, H: NY, W: NZ } = spec;
  const S = useMemo(() => sampler(NX, NY, NZ), [NX, NY, NZ]);
  const airCells = useMemo(() => {
    const a: number[] = [];
    for (let q = 0; q < cellType.length; q++) if (cellType[q] === AIR) a.push(q);
    return a;
  }, [cellType]);
  const inlets = useMemo(() => {
    const a: number[] = [];
    for (const o of spec.openings) for (const q of o.cells ?? []) a.push(q);
    return a;
  }, [spec]);
  const st = useMemo(() => {
    const hist = new Float32Array(N_TR * K * 3);
    const age = new Float32Array(N_TR), life = new Float32Array(N_TR);
    const pos = new Float32Array(N_TR * (K - 1) * 2 * 3);
    const col = new Float32Array(N_TR * (K - 1) * 2 * 4);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 4));
    return { hist, age, life, pos, col, geo };
  }, []);
  const blocked = (x: number, y: number, z: number) => {
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
    if (i < 0 || j < 0 || k < 0 || i >= NX || j >= NY || k >= NZ) return true;
    return cellType[i + NX * (j + NY * k)] !== AIR;
  };
  const spawn = (n: number) => {
    let q: number;
    if (inlets.length && Math.random() < 0.3) {
      // start just inside an opening: find an air neighbour of the opening cell
      const o = inlets[Math.floor(Math.random() * inlets.length)];
      const i = o % NX, j = Math.floor(o / NX) % NY, k = Math.floor(o / (NX * NY));
      const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([di, dk]) => [i + di, k + dk]).find(([a, b]) => a >= 0 && b >= 0 && a < NX && b < NZ && cellType[a + NX * (j + NY * b)] === AIR);
      q = nb ? nb[0] + NX * (j + NY * nb[1]) : airCells[Math.floor(Math.random() * airCells.length)];
    } else q = airCells[Math.floor(Math.random() * airCells.length)];
    if (q === undefined) return;
    const x = (q % NX) + Math.random(), y = (Math.floor(q / NX) % NY) + Math.random(), z = Math.floor(q / (NX * NY)) + Math.random();
    for (let k = 0; k < K; k++) { const o = 3 * (n * K + k); st.hist[o] = x; st.hist[o + 1] = y; st.hist[o + 2] = z; }
    st.age[n] = 0; st.life[n] = 6 + Math.random() * 10;
  };
  useEffect(() => { for (let n = 0; n < N_TR; n++) { spawn(n); st.age[n] = Math.random() * st.life[n]; } /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [airCells]);

  const acc = useRef(0);
  const c3 = useMemo(() => [0, 0, 0], []);
  useFrame((_, rawDt) => {
    const f = field.current;
    if (!f || !airCells.length) return;
    const dt = Math.min(0.05, rawDt);
    const SPEEDUP = 4;
    acc.current += dt;
    const shift = acc.current > 0.05; // push a new trail point ~20×/s
    if (shift) acc.current = 0;
    const { hist, age, life, pos, col } = st;
    for (let n = 0; n < N_TR; n++) {
      const h = 3 * n * K;
      let x = hist[h], y = hist[h + 1], z = hist[h + 2];
      const u = S(f.U, x, y, z), v = S(f.V, x, y, z), w = S(f.W, x, y, z);
      const sp = Math.hypot(u, v, w);
      x += u * dt * SPEEDUP; y += v * dt * SPEEDUP; z += w * dt * SPEEDUP;
      age[n] += dt;
      if (age[n] > life[n] || blocked(x, y, z) || sp < 0.004) { spawn(n); continue; }
      if (shift) for (let k = K - 1; k > 0; k--) { const a = h + 3 * k, b = h + 3 * (k - 1); hist[a] = hist[b]; hist[a + 1] = hist[b + 1]; hist[a + 2] = hist[b + 2]; }
      hist[h] = x; hist[h + 1] = y; hist[h + 2] = z;
      // colour once per particle (speed, or temperature over outdoor)
      if (colorBy === "speed") speedColor(sp, c3);
      else { const [r, g, b] = excessColor(S(f.T, x, y, z) - tOut); c3[0] = r / 255; c3[1] = g / 255; c3[2] = b / 255; }
      const fade = Math.min(1, age[n] / 0.6, (life[n] - age[n]) / 0.8);
      const lift = 0.6 + 0.4 * Math.min(1, sp / 0.3);
      for (let k = 0; k < K - 1; k++) {
        const s = 2 * (n * (K - 1) + k);
        const a = h + 3 * k, b = h + 3 * (k + 1);
        pos[3 * s] = hist[a]; pos[3 * s + 1] = hist[a + 1]; pos[3 * s + 2] = hist[a + 2];
        pos[3 * s + 3] = hist[b]; pos[3 * s + 4] = hist[b + 1]; pos[3 * s + 5] = hist[b + 2];
        const a0 = fade * lift * (1 - k / (K - 1)), a1 = fade * lift * (1 - (k + 1) / (K - 1));
        col[4 * s] = c3[0]; col[4 * s + 1] = c3[1]; col[4 * s + 2] = c3[2]; col[4 * s + 3] = a0;
        col[4 * s + 4] = c3[0]; col[4 * s + 5] = c3[1]; col[4 * s + 6] = c3[2]; col[4 * s + 7] = a1;
      }
    }
    st.geo.attributes.position.needsUpdate = true;
    st.geo.attributes.color.needsUpdate = true;
  });
  return (
    <lineSegments geometry={st.geo} renderOrder={5} frustumCulled={false}>
      <lineBasicMaterial vertexColors transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
    </lineSegments>
  );
}

// ------------------------------------------------------------------ streamlines with flowing dashes

const FLOW_VERT = /* glsl */ `
  attribute float s; attribute float spd; attribute vec3 tint;
  varying float vS; varying float vSpd; varying vec3 vTint;
  void main() { vS = s; vSpd = spd; vTint = tint; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FLOW_FRAG = /* glsl */ `
  uniform float time; varying float vS; varying float vSpd; varying vec3 vTint;
  void main() {
    float phase = fract(vS * 0.45 - time * (0.6 + vSpd * 6.0));
    float dash = smoothstep(0.0, 0.15, phase) * (1.0 - smoothstep(0.45, 0.6, phase));
    gl_FragColor = vec4(vTint, 0.25 + 0.75 * dash);
  }`;

function Streamlines({ spec, snap, cellType }: { spec: ShedSpec; snap: Snapshot; cellType: Uint8Array }) {
  const { L: NX, H: NY, W: NZ } = spec;
  const S = useMemo(() => sampler(NX, NY, NZ), [NX, NY, NZ]);
  const mat = useMemo(() => new THREE.ShaderMaterial({ vertexShader: FLOW_VERT, fragmentShader: FLOW_FRAG, uniforms: { time: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), []);
  const last = useRef(0);
  const geo = useMemo(() => new THREE.BufferGeometry(), []);
  useEffect(() => {
    const now = performance.now();
    if (now - last.current < 1500 && geo.attributes.position) return; // re-trace at most every 1.5 s
    last.current = now;
    const air = (x: number, y: number, z: number) => {
      const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
      return i >= 0 && j >= 0 && k >= 0 && i < NX && j < NY && k < NZ && cellType[i + NX * (j + NY * k)] === AIR;
    };
    const P: number[] = [], Sarr: number[] = [], SP: number[] = [], TI: number[] = [];
    const trace = (x0: number, y0: number, z0: number, dir: 1 | -1, tint: [number, number, number]) => {
      let x = x0, y = y0, z = z0, s = 0;
      const h = 0.45;
      for (let n = 0; n < 140; n++) {
        const u = S(snap.U, x, y, z), v = S(snap.V, x, y, z), w = S(snap.W, x, y, z);
        const sp = Math.hypot(u, v, w);
        if (sp < 0.015) break;
        // RK2 (midpoint)
        const mx = x + dir * (u / sp) * h * 0.5, my = y + dir * (v / sp) * h * 0.5, mz = z + dir * (w / sp) * h * 0.5;
        const u2 = S(snap.U, mx, my, mz), v2 = S(snap.V, mx, my, mz), w2 = S(snap.W, mx, my, mz);
        const s2 = Math.hypot(u2, v2, w2) || sp;
        const nx = x + dir * (u2 / s2) * h, ny = y + dir * (v2 / s2) * h, nz = z + dir * (w2 / s2) * h;
        if (!air(nx, ny, nz)) break;
        P.push(x, y, z, nx, ny, nz);
        // s runs with the flow direction so dashes move downstream for both forward and backward traces
        Sarr.push(dir > 0 ? s : -s, dir > 0 ? s + h : -(s + h));
        SP.push(sp, sp); TI.push(...tint, ...tint);
        x = nx; y = ny; z = nz; s += h;
      }
    };
    // from every opening, forward with the flow (inflow paths)
    for (const o of spec.openings) {
      const cells = o.cells ?? [];
      for (let m = 0; m < cells.length; m += Math.max(1, Math.floor(cells.length / 4))) {
        const q = cells[m];
        const i = q % NX, j = Math.floor(q / NX) % NY, k = Math.floor(q / (NX * NY));
        for (const [di, dk] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const a = i + di, b = k + dk;
          if (a < 0 || b < 0 || a >= NX || b >= NZ || cellType[a + NX * (j + NY * b)] !== AIR) continue;
          trace(a + 0.5, j + 0.5, b + 0.5, 1, [0.25, 0.85, 1.0]);
          trace(a + 0.5, j + 0.5, b + 0.5, -1, [1.0, 0.62, 0.25]);
          break;
        }
      }
    }
    // into every running roof fan: trace backwards from a ring below it (where its air comes from)
    for (const f of spec.fans) {
      if (f.side !== "roof") continue;
      const cx = (f.a0 + f.a1) / 2, cz = (f.b0 + f.b1) / 2;
      for (let a = 0; a < 8; a++) {
        const r = 1.2 + (f.a1 - f.a0) / 2;
        trace(cx + r * Math.cos((a * Math.PI) / 4), NY - 1.5, cz + r * Math.sin((a * Math.PI) / 4), -1, [1.0, 0.55, 0.2]);
      }
    }
    geo.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
    geo.setAttribute("s", new THREE.Float32BufferAttribute(Sarr, 1));
    geo.setAttribute("spd", new THREE.Float32BufferAttribute(SP, 1));
    geo.setAttribute("tint", new THREE.Float32BufferAttribute(TI, 3));
    geo.computeBoundingSphere();
  }, [snap, spec, cellType, S, NX, NY, NZ, geo]);
  useFrame(({ clock }) => { mat.uniforms.time.value = clock.elapsedTime; });
  useEffect(() => () => { geo.dispose(); mat.dispose(); }, [geo, mat]);
  return <lineSegments geometry={geo} material={mat} renderOrder={6} frustumCulled={false} />;
}

// ------------------------------------------------------------------ velocity arrows

function Arrows({ spec, snap, cellType }: { spec: ShedSpec; snap: Snapshot; cellType: Uint8Array }) {
  const { L: NX, H: NY, W: NZ } = spec;
  const pts = useMemo(() => {
    const a: [number, number][] = [];
    for (let k = 1; k < NZ; k += 3) for (let i = 1; i < NX; i += 3) if (cellType[i + NX * (1 + NY * k)] === AIR) a.push([i, k]);
    return a;
  }, [cellType, NX, NY, NZ]);
  const mesh = useRef<THREE.InstancedMesh>(null);
  const geom = useMemo(() => { const g = new THREE.ConeGeometry(0.42, 1, 8); g.rotateX(Math.PI / 2); g.translate(0, 0, 0.5); return g; }, []);
  useEffect(() => {
    const m = mesh.current;
    if (!m) return;
    const o = new THREE.Object3D(), col = new THREE.Color(), c3 = [0, 0, 0];
    pts.forEach(([i, k], n) => {
      const q = i + NX * (1 + NY * k);
      const u = snap.U[q], v = snap.V[q], w = snap.W[q];
      const sp = Math.hypot(u, v, w);
      o.position.set(i + 0.5, 1.5, k + 0.5);
      o.lookAt(i + 0.5 + u, 1.5 + v, k + 0.5 + w);
      const len = Math.min(3.2, 0.9 + sp * 9);
      o.scale.set(1, 1, sp < 0.01 ? 0.001 : len);
      o.updateMatrix();
      m.setMatrixAt(n, o.matrix);
      speedColor(sp, c3); col.setRGB(c3[0], c3[1], c3[2]);
      m.setColorAt(n, col);
    });
    m.count = pts.length;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [snap, pts, NX, NY]);
  return (
    <instancedMesh ref={mesh} args={[geom, undefined, Math.max(1, pts.length)]} renderOrder={7} frustumCulled={false}>
      <meshBasicMaterial toneMapped={false} transparent opacity={0.92} />
    </instancedMesh>
  );
}

// ------------------------------------------------------------------ root

export function AirflowFX({ spec, snap, cellType, tOut, layers }: { spec: ShedSpec; snap: Snapshot | null; cellType: Uint8Array; tOut: number; layers: AirLayers }) {
  const field = useRef<Field | null>(null);
  field.current = snap;
  if (!snap) return null;
  return (
    <group>
      {layers.trails && <Trails spec={spec} field={field} cellType={cellType} tOut={tOut} colorBy={layers.colorBy} />}
      {layers.streamlines && <Streamlines spec={spec} snap={snap} cellType={cellType} />}
      {layers.arrows && <Arrows spec={spec} snap={snap} cellType={cellType} />}
    </group>
  );
}
