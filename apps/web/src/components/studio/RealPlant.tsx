"use client";

// Realistic dressing for the traced plant, built from the same geometry the simulation uses:
// photographic site (asphalt apron, grass), corrugated box-profile façade with a concrete plinth cut at every
// outside door, corrugated roof with skylights, steel racking laid out in the stores, high-bay lamps, overhead
// cranes in the large halls, roller shutters + security lights at the docks, outdoor AC units, and real models
// for traced panels, compressors, racks and workbenches. All assets CC0 (Poly Haven).
import gsap from "gsap";
import { useEffect, useMemo, useRef } from "react";
import { LampGlow, Trusses } from "./cinema";
import * as THREE from "three";
import { AssetField, pbr, type Placement } from "./realAssets";

type P2 = [number, number];
export interface RealItem { id: string; cat: string; px: number; pz: number; mw: number; md: number; ht: number; rot: number }
export interface RealRoom { id: string; pts: P2[]; kind: string; area: number }

/** Equipment categories drawn with real models when the realistic view is on. */
export const REAL_CATS = new Set(["rack", "panel", "compressor", "workbench"]);

const inside = (poly: P2[], x: number, z: number) => {
  let r = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi) r = !r;
  }
  return r;
};

/** Plane whose UVs are in metres (so pbr() tiling is in metres). */
function planeM(w: number, h: number) {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * h);
  return g;
}

function Site({ cx, cz, span }: { cx: number; cz: number; span: number }) {
  const apron = useMemo(() => planeM(span * 1.7, span * 1.7), [span]);
  const grass = useMemo(() => planeM(span * 6, span * 6), [span]);
  return (
    <group>
      <mesh geometry={grass} rotation={[-Math.PI / 2, 0, 0]} position={[cx, -0.03, cz]} material={pbr("grass_ground", 3, { color: "#8fae6a" })} receiveShadow />
      <mesh geometry={apron} rotation={[-Math.PI / 2, 0, 0]} position={[cx, -0.012, cz]} material={pbr("asphalt_02", 5, { color: "#c9c9c9" })} receiveShadow />
    </group>
  );
}

/** Outer façade: cladding panels on every outline edge, cut where outside doors are. */
function Facade({ outline, doors, h }: { outline: P2[]; doors: { p: P2; w: number }[]; h: number }) {
  const panels = useMemo(() => {
    const out: { cx: number; cz: number; len: number; ang: number; y0: number; hh: number; plinth: boolean; geo?: THREE.PlaneGeometry }[] = [];
    const n = outline.length;
    // outward normal side: test which side of the first edge is outside
    for (let i = 0; i < n; i++) {
      const a = outline[i], b = outline[(i + 1) % n];
      const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
      if (L < 0.3) continue;
      const ux = dx / L, uz = dz / L;
      let nx = -uz, nz = ux;
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
      if (inside(outline, mx + nx * 0.5, mz + nz * 0.5)) { nx = -nx; nz = -nz; }
      const cuts: [number, number][] = [];
      for (const d of doors) {
        const t = (d.p[0] - a[0]) * ux + (d.p[1] - a[1]) * uz;
        const off = Math.abs((d.p[0] - a[0]) * -uz + (d.p[1] - a[1]) * ux);
        if (t > -0.5 && t < L + 0.5 && off < 1.8) cuts.push([t - d.w / 2, t + d.w / 2]);
      }
      cuts.sort((p, q) => p[0] - q[0]);
      const spans: [number, number][] = [];
      let s0 = 0;
      for (const [c0, c1] of cuts) { if (c0 > s0 + 0.2) spans.push([s0, c0]); s0 = Math.max(s0, c1); }
      if (L > s0 + 0.2) spans.push([s0, L]);
      const ang = Math.atan2(nx, nz); // plane faces +z → rotate to face outward normal
      for (const [p0, p1] of spans) {
        const len = p1 - p0, mid = (p0 + p1) / 2;
        const px = a[0] + ux * mid + nx * 0.2, pz = a[1] + uz * mid + nz * 0.2;
        out.push({ cx: px, cz: pz, len, ang, y0: 1.1, hh: h - 1.1, plinth: false });
        out.push({ cx: px + nx * 0.02, cz: pz + nz * 0.02, len, ang, y0: 0, hh: 1.1, plinth: true });
      }
      // door heads: cladding above each opening
      for (const [c0, c1] of cuts) {
        const len = c1 - c0, mid = (c0 + c1) / 2, dh = Math.min(h - 0.4, len > 2.5 ? 4.2 : 2.3);
        if (h - dh < 0.2) continue;
        out.push({ cx: a[0] + ux * mid + nx * 0.2, cz: a[1] + uz * mid + nz * 0.2, len, ang, y0: dh, hh: h - dh, plinth: false });
      }
    }
    for (const o of out) o.geo = planeM(o.len, o.hh);
    return out;
  }, [outline, doors, h]);
  const clad = pbr("corrugated_iron", 2.4, { color: "#f2f4f5", metalness: 0.45, roughness: 0.7 });
  const plinth = pbr("hangar_concrete_floor", 2.5, { color: "#b9b6ae" });
  return (
    <group>
      {panels.map((p, i) => (
        <mesh key={i} geometry={p.geo} position={[p.cx, p.y0 + p.hh / 2, p.cz]} rotation={[0, p.ang, 0]} material={p.plinth ? plinth : clad} castShadow receiveShadow />
      ))}
    </group>
  );
}

function RealRoof({ outline, h }: { outline: P2[]; h: number }) {
  const geom = useMemo(() => {
    const s = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z)));
    return new THREE.ExtrudeGeometry(s, { depth: 0.35, bevelEnabled: false, curveSegments: 1 });
  }, [outline]);
  const xs = outline.map((p) => p[0]), zs = outline.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  const n = Math.max(2, Math.round((z1 - z0) / 12));
  // the roof drops onto the walls whenever it is put on
  const g = useRef<THREE.Group>(null);
  useEffect(() => { if (g.current) { const tw = gsap.fromTo(g.current.position, { y: 18 }, { y: 0, duration: 1.3, ease: "power3.out" }); return () => { tw.kill(); }; } }, []);
  return (
    <group ref={g}>
      <mesh geometry={geom} rotation={[-Math.PI / 2, 0, 0]} position={[0, h, 0]} material={pbr("corrugated_iron", 2.5, { color: "#dfe3e6", metalness: 0.5, roughness: 0.75 })} castShadow receiveShadow />
      {Array.from({ length: n }, (_, i) => (
        <mesh key={i} position={[(x0 + x1) / 2, h + 0.37, z0 + ((i + 0.5) * (z1 - z0)) / n]}>
          <boxGeometry args={[(x1 - x0) * 0.82, 0.08, 1.4]} />
          <meshStandardMaterial color="#d6ecf6" transparent opacity={0.7} roughness={0.12} metalness={0.15} />
        </mesh>
      ))}
    </group>
  );
}

export function RealPlant({ rooms, outline, extDoors, items, ceiling, wallsFull, roof, interior = false, decor, cx, cz, span }: {
  rooms: RealRoom[]; outline: P2[]; extDoors: { p: P2; w: number; along: number }[]; items: RealItem[];
  ceiling: number; wallsFull: boolean; roof: boolean; interior?: boolean; decor: boolean; cx: number; cz: number; span: number;
}) {
  const busy = useMemo(() => items.map((it) => ({ x0: it.px - it.mw / 2 - 0.8, x1: it.px + it.mw / 2 + 0.8, z0: it.pz - it.md / 2 - 0.8, z1: it.pz + it.md / 2 + 0.8 })), [items]);
  const free = (x: number, z: number) => !busy.some((b) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1);

  const layout = useMemo(() => {
    const racks: Placement[] = [], lamps: Placement[] = [], cranes: Placement[] = [], crates: Placement[] = [], barrels: Placement[] = [];
    for (const r of rooms) {
      const xs = r.pts.map((p) => p[0]), zs = r.pts.map((p) => p[1]);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
      const ok = (x: number, z: number, m: number) => inside(r.pts, x, z) && inside(r.pts, x - m, z - m) && inside(r.pts, x + m, z + m) && inside(r.pts, x - m, z + m) && inside(r.pts, x + m, z - m);
      // racking rows in stores
      if ((r.kind === "storage" || r.kind === "logistics") && r.area >= 60) {
        const alongX = x1 - x0 >= z1 - z0;
        const rh = Math.min(5.2, ceiling - 1.4);
        let n = 0;
        for (let a = (alongX ? z0 : x0) + 2.2; a < (alongX ? z1 : x1) - 1.5 && n < 220; a += 3.6)
          for (let b = (alongX ? x0 : z0) + 2.0; b < (alongX ? x1 : z1) - 1.5 && n < 220; b += 2.75) {
            const x = alongX ? b : a, z = alongX ? a : b;
            if (!ok(x, z, 1.5) || !free(x, z)) continue;
            racks.push({ x, z, rot: alongX ? 0 : Math.PI / 2, w: 2.65, d: 1.05, h: rh });
            if (n % 5 === 2) crates.push({ x: x + (alongX ? 0 : 1.15), z: z + (alongX ? 1.15 : 0), rot: Math.random() * 0.3, h: 0.62 });
            n++;
          }
      }
      // drums and gas cylinders along the walls of utility rooms
      if (r.kind === "utility" && r.area >= 20) {
        let n = 0;
        for (let t = 0; t < r.pts.length && n < 10; t++) {
          const [ax, az] = r.pts[t], [bx, bz] = r.pts[(t + 1) % r.pts.length];
          const L = Math.hypot(bx - ax, bz - az);
          if (L < 4) continue;
          const mx = (ax + bx) / 2, mz = (az + bz) / 2;
          const ux = (bx - ax) / L, uz = (bz - az) / L;
          for (const s of [-1, 1]) {
            const ix = mx - uz * 0.9 * s, iz = mz + ux * 0.9 * s;
            if (inside(r.pts, ix, iz) && free(ix, iz)) {
              for (let q = 0; q < 3; q++) barrels.push({ x: ix + ux * q * 0.7, z: iz + uz * q * 0.7, rot: q, h: 0.93 });
              n += 3; break;
            }
          }
        }
      }
      // high-bay lamps on a 7 m grid
      if (r.area >= 40 && r.kind !== "amenity") {
        for (let x = x0 + 3.5; x < x1 - 1; x += 7) for (let z = z0 + 3.5; z < z1 - 1; z += 7)
          if (lamps.length < 160 && ok(x, z, 0.8)) lamps.push({ x, z, y: ceiling - 1.45, h: 1.34 });
      }
      // a gantry crane across the large production halls
      if ((r.kind === "production" || r.kind === "process") && r.area >= 400) {
        const alongX = x1 - x0 >= z1 - z0;
        const spanW = Math.min(22, (alongX ? z1 - z0 : x1 - x0) - 1.5);
        const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
        if (ok(mx, mz, 2)) cranes.push({ x: mx, z: mz, rot: alongX ? Math.PI / 2 : 0, w: spanW, h: Math.min(ceiling - 0.6, spanW * 0.37), d: 3.2 });
      }
    }
    return { racks, lamps, cranes, crates, barrels };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rooms, ceiling, items]);

  // traced equipment drawn with real models
  const swap = useMemo(() => {
    const by: Record<string, Placement[]> = {};
    const add = (id: string, p: Placement) => (by[id] ??= []).push(p);
    for (const it of items) {
      if (it.cat === "rack") add("steel_frame_shelves_01", { x: it.px, z: it.pz, rot: it.rot, w: it.mw, d: it.md, h: Math.min(5.2, it.ht) });
      else if (it.cat === "panel") add("utility_box_01", { x: it.px, z: it.pz, rot: it.rot, w: it.mw, d: Math.min(0.8, it.md), h: Math.min(2.2, it.ht) });
      else if (it.cat === "compressor") add("old_military_compressor", { x: it.px, z: it.pz, rot: it.rot, w: it.mw, d: it.md, h: Math.min(2, it.ht) });
      else if (it.cat === "workbench") add("tool_cart", { x: it.px, z: it.pz, rot: it.rot, w: Math.min(2, it.mw), d: Math.min(1, it.md), h: 0.97 });
    }
    return by;
  }, [items]);

  // dock doors: roller shutters, security lights, extinguishers; AC units on the longest wall
  const ext = useMemo(() => {
    const shutters: Placement[] = [], lights: Placement[] = [], ext2: Placement[] = [], ac: Placement[] = [];
    for (const d of extDoors) {
      const ax = Math.cos(-d.along), az = Math.sin(-d.along); // along-wall unit vector
      let nx = -az, nz = ax;
      if (inside(outline, d.p[0] + nx * 0.8, d.p[1] + nz * 0.8)) { nx = -nx; nz = -nz; }
      const face = Math.atan2(nx, nz);
      if (d.w >= 2.2) shutters.push({ x: d.p[0] + nx * 0.25, z: d.p[1] + nz * 0.25, rot: face, w: d.w, h: Math.min(4.2, ceiling - 0.4), d: 0.3 });
      lights.push({ x: d.p[0] + nx * 0.35, z: d.p[1] + nz * 0.35, y: Math.min(ceiling - 0.6, d.w >= 2.2 ? 4.6 : 2.7), rot: face, h: 0.53 });
      ext2.push({ x: d.p[0] - nx * 0.6 + ax * (d.w / 2 + 0.5), z: d.p[1] - nz * 0.6 + az * (d.w / 2 + 0.5), rot: face + Math.PI, h: 0.66 });
    }
    let best = -1, bl = 0;
    for (let i = 0; i < outline.length; i++) { const a = outline[i], b = outline[(i + 1) % outline.length]; const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L > bl) { bl = L; best = i; } }
    if (best >= 0) {
      const a = outline[best], b = outline[(best + 1) % outline.length];
      const ux = (b[0] - a[0]) / bl, uz = (b[1] - a[1]) / bl;
      let nx = -uz, nz = ux;
      if (inside(outline, (a[0] + b[0]) / 2 + nx, (a[1] + b[1]) / 2 + nz)) { nx = -nx; nz = -nz; }
      for (let t = 8; t < bl - 6; t += 16) {
        const x = a[0] + ux * t + nx * 1.1, z = a[1] + uz * t + nz * 1.1;
        if (!extDoors.some((d) => Math.hypot(d.p[0] - x, d.p[1] - z) < d.w / 2 + 2.5)) ac.push({ x, z, rot: Math.atan2(nx, nz), h: 0.93 });
      }
    }
    return { shutters, lights, ext2, ac };
  }, [extDoors, outline, ceiling]);

  return (
    <group>
      <Site cx={cx} cz={cz} span={span} />
      {wallsFull && outline.length > 2 && <Facade outline={outline} doors={extDoors} h={ceiling} />}
      {roof && outline.length > 2 && <RealRoof outline={outline} h={ceiling} />}
      {Object.entries(swap).map(([id, it]) => <AssetField key={id} id={id} items={it} />)}
      <AssetField id="rollershutter_door" items={ext.shutters} />
      <AssetField id="security_light" items={ext.lights} shadows={false} />
      <AssetField id="exterior_aircon_unit" items={ext.ac} />
      {decor && (
        <>
          <AssetField id="steel_frame_shelves_01" items={layout.racks} />
          <AssetField id="wooden_crate_01" items={layout.crates} />
          <AssetField id="barrel_03" items={layout.barrels} />
          <AssetField id="korean_fire_extinguisher_01" items={ext.ext2} shadows={false} />
          {(!roof || interior) && <AssetField id="hanging_industrial_lamp" items={layout.lamps} shadows={false} />}
          {(!roof || interior) && <AssetField id="overhead_crane" items={layout.cranes} />}
          {interior && <Trusses outline={outline} h={ceiling} />}
          {interior && <LampGlow lamps={layout.lamps} y={ceiling - 1.43} />}
        </>
      )}
    </group>
  );
}
