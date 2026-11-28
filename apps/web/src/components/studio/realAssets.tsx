"use client";

// Real CC0 assets from Poly Haven (public/assets/ph, see credits.json): glTF models, photographic PBR
// textures and an HDRI sky. Models are normalised on load (base at y = 0, centred in x/z, measured) and drawn
// with instancing, so a warehouse of racks or a yard of crates costs a handful of draw calls.
import { useThree } from "@react-three/fiber";
import { useEffect, useMemo, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";

const BASE = "/assets/ph";

export interface Prepared { parts: { geometry: THREE.BufferGeometry; material: THREE.Material | THREE.Material[]; matrix: THREE.Matrix4 }[]; size: THREE.Vector3 }

const modelCache = new Map<string, Promise<Prepared>>();
/** Optional orientation fix per model (applied before measuring). */
const FIX: Record<string, THREE.Euler> = {};

export function loadAsset(id: string): Promise<Prepared> {
  let p = modelCache.get(id);
  if (p) return p;
  p = new GLTFLoader().loadAsync(`${BASE}/models/${id}/${id}.gltf`).then((g) => {
    const root = g.scene;
    if (FIX[id]) root.rotation.copy(FIX[id]);
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    const centre = box.getCenter(new THREE.Vector3());
    const N = new THREE.Matrix4().makeTranslation(-centre.x, -box.min.y, -centre.z);
    const parts: Prepared["parts"] = [];
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of mats) {
        const sm = mat as THREE.MeshStandardMaterial;
        if (sm.map) sm.map.anisotropy = 4;
        sm.envMapIntensity = 0.9;
      }
      parts.push({ geometry: m.geometry, material: m.material, matrix: N.clone().multiply(m.matrixWorld) });
    });
    return { parts, size };
  });
  modelCache.set(id, p);
  return p;
}

export function useAsset(id: string): Prepared | null {
  const [a, setA] = useState<Prepared | null>(null);
  useEffect(() => { let on = true; loadAsset(id).then((x) => { if (on) setA(x); }).catch(() => {}); return () => { on = false; }; }, [id]);
  return a;
}

export interface Placement { x: number; z: number; y?: number; rot?: number; /** target size in metres (any axis left out keeps proportion with height) */ w?: number; h?: number; d?: number }

/** Instanced placements of one model. Each placement is scaled to its target size (uniform unless w/d given). */
export function AssetField({ id, items, shadows = true }: { id: string; items: Placement[]; shadows?: boolean }) {
  const a = useAsset(id);
  const meshes = useMemo(() => {
    if (!a || !items.length) return [];
    const T = new THREE.Matrix4(), R = new THREE.Matrix4(), S = new THREE.Matrix4(), M = new THREE.Matrix4();
    return a.parts.map((p) => {
      const im = new THREE.InstancedMesh(p.geometry, p.material, items.length);
      items.forEach((it, n) => {
        const k = it.h ? it.h / Math.max(1e-3, a.size.y) : it.w ? it.w / Math.max(1e-3, a.size.x) : 1;
        const sx = it.w ? it.w / Math.max(1e-3, a.size.x) : k, sz = it.d ? it.d / Math.max(1e-3, a.size.z) : k;
        T.makeTranslation(it.x, it.y ?? 0, it.z); R.makeRotationY(it.rot ?? 0); S.makeScale(sx, k, sz);
        M.copy(T).multiply(R).multiply(S).multiply(p.matrix);
        im.setMatrixAt(n, M);
      });
      im.castShadow = shadows; im.receiveShadow = true;
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      return im;
    });
  }, [a, items, shadows]);
  useEffect(() => () => meshes.forEach((m) => m.dispose()), [meshes]);
  return <>{meshes.map((m, i) => <primitive key={i} object={m} />)}</>;
}

// ------------------------------------------------------------------ PBR textures

const texCache = new Map<string, THREE.MeshStandardMaterial>();
/** Photographic material tiled every `tile` metres (geometry UVs must be in metres). */
export function pbr(id: string, tile: number, opts: { color?: string; roughness?: number; metalness?: number } = {}): THREE.MeshStandardMaterial {
  const key = `${id}|${tile}|${opts.color ?? ""}|${opts.metalness ?? ""}`;
  const hit = texCache.get(key);
  if (hit) return hit;
  const L = new THREE.TextureLoader();
  const load = (map: string, srgb: boolean) => {
    const t = L.load(`${BASE}/textures/${id}/${map}.jpg`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1 / tile, 1 / tile);
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const m = new THREE.MeshStandardMaterial({
    map: load("diffuse", true), normalMap: load("nor_gl", false), roughnessMap: id === "grass_ground" ? null : load("rough", false),
    roughness: opts.roughness ?? 1, metalness: opts.metalness ?? 0, color: opts.color ?? "#ffffff",
  });
  m.normalScale.set(0.8, 0.8);
  texCache.set(key, m);
  return m;
}

// ------------------------------------------------------------------ HDRI sky + image-based lighting

let envPromise: Promise<THREE.DataTexture> | null = null;
export function SkyEnvironment({ background }: { background: boolean }) {
  const { gl, scene } = useThree();
  const [env, setEnv] = useState<{ tex: THREE.Texture; pm: THREE.Texture } | null>(null);
  useEffect(() => {
    let on = true;
    envPromise ??= new HDRLoader().loadAsync(`${BASE}/hdri/kloofendal_48d_partly_cloudy_puresky_1k.hdr`);
    envPromise.then((tex) => {
      if (!on) return;
      tex.mapping = THREE.EquirectangularReflectionMapping;
      const gen = new THREE.PMREMGenerator(gl);
      const pm = gen.fromEquirectangular(tex).texture;
      gen.dispose();
      setEnv({ tex, pm });
    }).catch(() => {});
    return () => { on = false; };
  }, [gl]);
  useEffect(() => {
    if (!env) return;
    const prevEnv = scene.environment, prevBg = scene.background;
    scene.environment = env.pm;
    scene.environmentIntensity = 0.85;
    if (background) { scene.background = env.tex; scene.backgroundBlurriness = 0.02; scene.backgroundIntensity = 0.9; }
    return () => { scene.environment = prevEnv; scene.background = prevBg; };
  }, [env, background, scene]);
  return null;
}
