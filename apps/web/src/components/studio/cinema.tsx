"use client";

// Cinematic layer for the 3D plant: a camera tap the blueprint minimap reads, a two-tone painted-block
// factory wall, steel roof trusses, glowing high-bay lamps that really light the floor near the camera,
// warm interior haze, the "plan rises into a building" intro, and a GSAP-driven camera tour.
import { useFrame, useThree } from "@react-three/fiber";
import gsap from "gsap";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";

type P2 = [number, number];

// ------------------------------------------------------------------ camera tap (read by the HTML minimap)

export const camTap = { x: 0, z: 0, dx: 0, dz: 1, y: 0, t: 0 };
export function CamTap() {
  const { camera } = useThree();
  const dir = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    camera.getWorldDirection(dir);
    camTap.x = camera.position.x; camTap.z = camera.position.z;
    camTap.dx = dir.x; camTap.dz = dir.z; camTap.y = camera.position.y; camTap.t = performance.now();
  });
  return null;
}

// ------------------------------------------------------------------ painted block walls

let _wall: THREE.MeshStandardMaterial | null = null;
/** Factory wall: grey-green epoxy dado to 1.2 m, a safety-yellow band, off-white painted block above with
 *  mortar courses. Pattern is in world space, so it works on the 1 m extrusion scaled to any height. */
export function factoryWallMaterial() {
  if (_wall) return _wall;
  const m = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.88, metalness: 0 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWPos;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWPos;")
      .replace("#include <color_fragment>", `#include <color_fragment>
        float y = vWPos.y;
        vec3 upper = vec3(0.80, 0.79, 0.75);
        vec3 lower = vec3(0.16, 0.22, 0.21);
        vec3 c = y < 1.2 ? lower : upper;
        if (y >= 1.2 && y < 1.3) c = vec3(0.86, 0.55, 0.03);
        if (y < 0.12) c = vec3(0.05, 0.06, 0.07);
        if (y >= 1.3) {
          float course = floor(y / 0.2);
          float h = abs(fract(y / 0.2) - 0.5);
          float v = abs(fract((vWPos.x + vWPos.z) / 0.4 + 0.5 * mod(course, 2.0)) - 0.5);
          float mortar = 1.0 - 0.08 * (1.0 - smoothstep(0.44, 0.49, 0.5 - h)) - 0.06 * (1.0 - smoothstep(0.46, 0.495, 0.5 - v));
          c *= mortar;
          c *= 0.92 + 0.08 * smoothstep(1.3, 7.0, y); // a little grime low on the wall
        }
        diffuseColor.rgb *= c;`);
  };
  m.customProgramCacheKey = () => "vt-factory-wall-1";
  return (_wall = m);
}

// ------------------------------------------------------------------ roof structure + lamps

/** Steel portal trusses every 6 m under the roof, plus purlins: reads as an industrial shed from inside. */
export function Trusses({ outline, h }: { outline: P2[]; h: number }) {
  const meshes = useMemo(() => {
    if (outline.length < 3) return [];
    const xs = outline.map((p) => p[0]), zs = outline.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
    const steel = new THREE.MeshStandardMaterial({ color: "#3d4a55", metalness: 0.7, roughness: 0.45 });
    const beam = new THREE.BoxGeometry(1, 1, 1);
    const mats: THREE.Matrix4[] = [];
    const add = (cx: number, cy: number, cz: number, sx: number, sy: number, sz: number) => mats.push(new THREE.Matrix4().compose(new THREE.Vector3(cx, cy, cz), new THREE.Quaternion(), new THREE.Vector3(sx, sy, sz)));
    for (let z = z0 + 3; z < z1 - 1; z += 6) {
      add((x0 + x1) / 2, h - 0.2, z, x1 - x0, 0.32, 0.18);      // top chord
      add((x0 + x1) / 2, h - 1.25, z, x1 - x0, 0.14, 0.12);     // bottom chord
      for (let x = x0 + 1.5; x < x1; x += 3) add(x, h - 0.72, z, 0.08, 1.05, 0.08); // web posts
    }
    for (let x = x0 + 4; x < x1 - 1; x += 8) add(x, h - 0.08, (z0 + z1) / 2, 0.14, 0.16, z1 - z0); // purlins
    const im = new THREE.InstancedMesh(beam, steel, mats.length);
    mats.forEach((m4, i) => im.setMatrixAt(i, m4));
    im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere();
    return [im];
  }, [outline, h]);
  useEffect(() => () => meshes.forEach((m) => m.dispose()), [meshes]);
  return <>{meshes.map((m, i) => <primitive key={i} object={m} />)}</>;
}

/** Bright lamp lenses (they bloom) and a small pool of warm point lights that follow the camera to the
 *  nearest lamps, so the floor is pooled with light like a real high-bay hall. */
export function LampGlow({ lamps, y }: { lamps: { x: number; z: number }[]; y: number }) {
  const { camera, scene } = useThree();
  const lens = useMemo(() => {
    if (!lamps.length) return null;
    const g = new THREE.CircleGeometry(0.36, 20); g.rotateX(Math.PI / 2);
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color("#ffe2b0").multiplyScalar(10), toneMapped: false });
    const im = new THREE.InstancedMesh(g, m, lamps.length);
    lamps.forEach((l, i) => im.setMatrixAt(i, new THREE.Matrix4().makeTranslation(l.x, y, l.z)));
    im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere();
    return im;
  }, [lamps, y]);
  useEffect(() => () => { lens?.dispose(); }, [lens]);
  const N = 8;
  const lights = useRef<(THREE.PointLight | null)[]>([]);
  // interior haze: warm, short-range — gives depth like the reference walkthrough
  useEffect(() => {
    const prev = scene.fog;
    scene.fog = new THREE.FogExp2("#bfb39f", 0.0085);
    const prevEnv = scene.environmentIntensity;
    scene.environmentIntensity = 0.45;
    return () => { scene.fog = prev; scene.environmentIntensity = prevEnv; };
  }, [scene]);
  useFrame(() => {
    if (!lamps.length) return;
    const px = camera.position.x, pz = camera.position.z;
    const near = lamps.map((l, i) => ({ i, d: (l.x - px) ** 2 + (l.z - pz) ** 2 })).sort((a, b) => a.d - b.d).slice(0, N);
    near.forEach((n, k) => { const L = lights.current[k]; if (L) L.position.set(lamps[n.i].x, y - 0.4, lamps[n.i].z); });
  });
  return (
    <group>
      {lens && <primitive object={lens} />}
      {Array.from({ length: N }, (_, k) => (
        <pointLight key={k} ref={(r) => { lights.current[k] = r; }} color="#ffd9a3" intensity={55} distance={20} decay={1.6} />
      ))}
    </group>
  );
}

// ------------------------------------------------------------------ intro: plan rises into a building

/** Wraps the building: on first show the drawing lies on the ground, then everything rises out of it. */
export function RiseRig({ play, children, onStep }: { play: boolean; children: React.ReactNode; onStep?: (s: number) => void }) {
  const g = useRef<THREE.Group>(null);
  useEffect(() => {
    if (!play || !g.current) return;
    const s = g.current.scale;
    s.y = 0.001;
    const tl = gsap.timeline();
    tl.call(() => onStep?.(0), [], 0)
      .to(s, { y: 1, duration: 2.6, ease: "expo.inOut" }, 1.3)
      .call(() => onStep?.(1), [], 1.4)
      .call(() => onStep?.(2), [], 3.0)
      .call(() => onStep?.(3), [], 4.1);
    return () => { tl.kill(); s.y = 1; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [play]);
  return <group ref={g}>{children}</group>;
}

/** The source drawing laid on the ground in its true position; fades as the building rises. */
export function PlanUnderlay({ src, ox, oy, mpp, show }: { src: string; ox: number; oy: number; mpp: number; show: boolean }) {
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, toneMapped: false }), []);
  const mesh = useRef<THREE.Mesh>(null);
  useEffect(() => {
    let on = true;
    new THREE.TextureLoader().load(src, (t) => {
      if (!on || !mesh.current) return;
      t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
      mat.map = t; mat.needsUpdate = true;
      const W = t.image.width * mpp, H = t.image.height * mpp;
      mesh.current.scale.set(W, H, 1);
      mesh.current.position.set((t.image.width / 2 - ox) * mpp, 0.06, (t.image.height / 2 - oy) * mpp);
    });
    return () => { on = false; };
  }, [src, ox, oy, mpp, mat]);
  useEffect(() => {
    const tw = show
      ? gsap.timeline().to(mat, { opacity: 1, duration: 0.6 }).to(mat, { opacity: 0, duration: 1.8, ease: "power2.in" }, 2.4)
      : gsap.to(mat, { opacity: 0, duration: 0.3 });
    return () => { tw.kill(); };
  }, [show, mat]);
  return (
    <mesh ref={mesh} rotation={[-Math.PI / 2, 0, 0]} renderOrder={4}>
      <planeGeometry args={[1, 1]} />
      <primitive object={mat} attach="material" />
    </mesh>
  );
}

// ------------------------------------------------------------------ cinematic tour

export interface Shot { kind: "aerial" | "interior" | "reveal"; title: string; sub: string; from: { p: THREE.Vector3; t: THREE.Vector3 }; to: { p: THREE.Vector3; t: THREE.Vector3 }; dur: number; fov: number; orbit?: { c: THREE.Vector3; r: number; y: number; a0: number; a1: number } }

const insideP = (poly: P2[], x: number, z: number) => {
  let r = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi) r = !r;
  }
  return r;
};

/** Plan the shot list from the traced rooms: an aerial orbit, a slow eye-level glide through each of the
 *  biggest rooms along a clear line (inside the room, clear of every machine), and a rising reveal. */
export function planTour(rooms: { name: string; pts: P2[]; area: number }[], boxes: { x0: number; x1: number; z0: number; z1: number }[], cx: number, cz: number, span: number, ceiling: number): Shot[] {
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const shots: Shot[] = [];
  shots.push({ kind: "aerial", title: "The plant, from its drawing", sub: `${rooms.length} rooms · traced by computer vision`, dur: 7.5, fov: 38,
    from: { p: V(0, 0, 0), t: V(cx, 0, cz) }, to: { p: V(0, 0, 0), t: V(cx, 0, cz) },
    orbit: { c: V(cx, 0, cz), r: span * 1.2, y: span * 0.62, a0: 0.45, a1: 1.35 } });
  const clear = (x: number, z: number, poly: P2[]) => insideP(poly, x, z) && insideP(poly, x + 1.2, z) && insideP(poly, x - 1.2, z) && insideP(poly, x, z + 1.2) && insideP(poly, x, z - 1.2)
    && !boxes.some((b) => x > b.x0 - 1 && x < b.x1 + 1 && z > b.z0 - 1 && z < b.z1 + 1);
  const big = [...rooms].filter((r) => r.area >= 150).sort((a, b) => b.area - a.area);
  for (const r of big) {
    if (shots.length >= 4) break;
    const xs = r.pts.map((p) => p[0]), zs = r.pts.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
    const alongX = x1 - x0 >= z1 - z0;
    const [a0, a1, b0, b1] = alongX ? [x0, x1, z0, z1] : [z0, z1, x0, x1];
    let best: { s: number; e: number; b: number } | null = null;
    for (const fb of [0.5, 0.4, 0.6, 0.3, 0.7, 0.22, 0.78]) {
      const b = b0 + (b1 - b0) * fb;
      // longest clear run along the long axis at this offset
      let run0 = -1, bestRun: [number, number] | null = null;
      for (let a = a0 + 1; a <= a1 - 1; a += 0.5) {
        const [x, z] = alongX ? [a, b] : [b, a];
        if (clear(x, z, r.pts)) { if (run0 < 0) run0 = a; if (!bestRun || a - run0 > bestRun[1] - bestRun[0]) bestRun = [run0, a]; }
        else run0 = -1;
      }
      if (bestRun && bestRun[1] - bestRun[0] >= 18 && (!best || bestRun[1] - bestRun[0] > best.e - best.s + 4)) best = { s: bestRun[0], e: bestRun[1], b };
    }
    if (!best) continue;
    const len = best.e - best.s;
    const s = best.s + len * 0.05, e = best.s + len * 0.6, look = best.s + len * 1.0;
    const P = (a: number, y: number, side = 0) => (alongX ? V(a, y, best!.b + side) : V(best!.b + side, y, a));
    shots.push({ kind: "interior", title: r.name, sub: `${Math.round(r.area).toLocaleString()} m² · eye-level walkthrough`, dur: 6.5, fov: 64,
      from: { p: P(s, 2.5), t: P(look, 1.7, -2.5) }, to: { p: P(e, 1.9), t: P(look + 6, 1.6, 2.5) } });
  }
  shots.push({ kind: "reveal", title: "Every room, wall and machine", sub: "ready for the airflow simulation", dur: 6, fov: 40,
    from: { p: V(cx + span * 0.12, ceiling + 6, cz + span * 0.2), t: V(cx, 0, cz) }, to: { p: V(cx + span * 0.35, span * 1.05, cz + span * 0.85), t: V(cx, 0, cz) } });
  return shots;
}

/** Plays the shot list with GSAP, with a dip to black between shots (driven through onShot). */
export function TourCam({ shots, onShot, onEnd }: { shots: Shot[]; onShot: (i: number, fade: "in" | "out") => void; onEnd: () => void }) {
  const { camera } = useThree();
  const st = useRef({ p: new THREE.Vector3(), t: new THREE.Vector3(), orbit: null as Shot["orbit"] | null, ang: 0 });
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const prevFov = cam.fov, prevNear = cam.near;
    cam.near = 0.05;
    const tl = gsap.timeline({ onComplete: onEnd });
    shots.forEach((sh, i) => {
      const at = tl.duration();
      tl.call(() => {
        st.current.orbit = sh.orbit ?? null;
        cam.fov = sh.fov; cam.updateProjectionMatrix();
        if (sh.orbit) st.current.ang = sh.orbit.a0;
        else { st.current.p.copy(sh.from.p); st.current.t.copy(sh.from.t); }
        onShot(i, "in");
      }, [], at);
      if (sh.orbit) tl.to(st.current, { ang: sh.orbit.a1, duration: sh.dur, ease: "sine.inOut" }, at);
      else {
        tl.to(st.current.p, { x: sh.to.p.x, y: sh.to.p.y, z: sh.to.p.z, duration: sh.dur, ease: sh.kind === "reveal" ? "power2.inOut" : "sine.inOut" }, at);
        tl.to(st.current.t, { x: sh.to.t.x, y: sh.to.t.y, z: sh.to.t.z, duration: sh.dur, ease: "sine.inOut" }, at);
      }
      if (i < shots.length - 1) tl.call(() => onShot(i, "out"), [], at + sh.dur - 0.55);
    });
    return () => { tl.kill(); cam.fov = prevFov; cam.near = prevNear; cam.updateProjectionMatrix(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shots]);
  useFrame(() => {
    const s = st.current;
    if (s.orbit) {
      const o = s.orbit;
      camera.position.set(o.c.x + Math.sin(s.ang) * o.r, o.y, o.c.z + Math.cos(s.ang) * o.r);
      camera.lookAt(o.c);
    } else {
      camera.position.copy(s.p);
      camera.lookAt(s.t);
    }
  });
  return null;
}
