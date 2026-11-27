// Procedural PBR floor materials for the 3D plant: colour + normal + roughness maps generated in the
// browser (no texture downloads, no licences). Each texture tile is a fixed real-world size so floors read
// at the right scale; floor UVs are in metres (ShapeGeometry of a metre-space polygon).
import * as THREE from "three";

type RGB = [number, number, number];

// ---------------------------------------------------------------- noise

function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Tileable value noise, `cells` lattice cells across, sampled on an N×N grid. Returns 0..1. */
function valueNoise(N: number, cells: number, seed: number): Float32Array {
  const r = rng(seed);
  const lat = new Float32Array(cells * cells).map(() => r());
  const out = new Float32Array(N * N);
  for (let y = 0; y < N; y++) {
    const fy = (y / N) * cells, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty);
    for (let x = 0; x < N; x++) {
      const fx = (x / N) * cells, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx);
      const a = lat[(y0 % cells) * cells + (x0 % cells)], b = lat[(y0 % cells) * cells + ((x0 + 1) % cells)];
      const c = lat[((y0 + 1) % cells) * cells + (x0 % cells)], d = lat[((y0 + 1) % cells) * cells + ((x0 + 1) % cells)];
      out[y * N + x] = (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
    }
  }
  return out;
}

function fbm(N: number, base: number, octaves: number, seed: number): Float32Array {
  const out = new Float32Array(N * N);
  let amp = 1, tot = 0;
  for (let o = 0; o < octaves; o++) {
    const n = valueNoise(N, base << o, seed + o * 101);
    for (let i = 0; i < out.length; i++) out[i] += n[i] * amp;
    tot += amp; amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}

// ---------------------------------------------------------------- texture builders

interface Maps { color: Uint8ClampedArray; height: Float32Array; rough: Float32Array }

function blank(N: number): Maps {
  return { color: new Uint8ClampedArray(N * N * 4), height: new Float32Array(N * N), rough: new Float32Array(N * N) };
}
const put = (m: Maps, i: number, c: RGB, h: number, r: number) => {
  m.color[i * 4] = c[0]; m.color[i * 4 + 1] = c[1]; m.color[i * 4 + 2] = c[2]; m.color[i * 4 + 3] = 255;
  m.height[i] = h; m.rough[i] = r;
};
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Concrete / epoxy slab with saw-cut joints. `joint` = number of joints across the tile. */
function slab(N: number, base: RGB, dark: RGB, seed: number, opts: { joints: number; blotch: number; speck: number; rough: [number, number] }): Maps {
  const m = blank(N);
  const big = fbm(N, 3, 4, seed), fine = fbm(N, 32, 2, seed + 7), sp = valueNoise(N, 128, seed + 13);
  const step = N / Math.max(1, opts.joints);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x;
    let t = (big[i] - 0.5) * opts.blotch + (fine[i] - 0.5) * 0.25 + 0.5;
    if (sp[i] > 1 - opts.speck) t -= 0.35;
    const dx = Math.min(x % step, step - (x % step)), dy = Math.min(y % step, step - (y % step));
    const joint = opts.joints > 0 && Math.min(dx, dy) < 1.2;
    let c = mix(base, dark, Math.max(0, Math.min(1, 1 - t)));
    if (joint) c = mix(c, dark, 0.7);
    const r = opts.rough[0] + (opts.rough[1] - opts.rough[0]) * Math.max(0, Math.min(1, big[i] * 1.2));
    put(m, i, c, joint ? 0 : 0.5 + (fine[i] - 0.5) * 0.15, joint ? 0.95 : r);
  }
  return m;
}

/** Square porcelain tiles with grout. `n` tiles across the texture. */
function tiles(N: number, base: RGB, grout: RGB, n: number, seed: number): Maps {
  const m = blank(N);
  const r = rng(seed), tone = Array.from({ length: n * n }, () => (r() - 0.5) * 0.06);
  const f = fbm(N, 16, 3, seed);
  const s = N / n, gw = Math.max(1.5, s * 0.025);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x;
    const tx = Math.floor(x / s), ty = Math.floor(y / s);
    const lx = x - tx * s, ly = y - ty * s;
    const g = lx < gw || ly < gw;
    const k = 1 + tone[ty * n + tx] + (f[i] - 0.5) * 0.05;
    put(m, i, g ? grout : [base[0] * k, base[1] * k, base[2] * k], g ? 0.2 : 0.62, g ? 0.9 : 0.28 + f[i] * 0.12);
  }
  return m;
}

/** Oak planks: `rows` planks across, staggered butt joints, long grain. */
function planks(N: number, light: RGB, dark: RGB, rows: number, seed: number): Maps {
  const m = blank(N);
  const r = rng(seed);
  const ph = N / rows;
  const offs = Array.from({ length: rows }, () => r());
  const tones = Array.from({ length: rows * 3 }, () => (r() - 0.5) * 0.35);
  const grainA = fbm(N, 4, 3, seed + 3), grainB = valueNoise(N, 64, seed + 5);
  for (let y = 0; y < N; y++) {
    const row = Math.floor(y / ph), ly = y - row * ph;
    for (let x = 0; x < N; x++) {
      const i = y * N + x;
      const xx = (x + offs[row] * N) % N;
      const seg = Math.floor(xx / (N / 2)), lx = xx - seg * (N / 2);
      const seam = ly < 1.2 || lx < 1.2;
      // grain: stretched along x — sample the noise with y compressed
      const gy = Math.floor(((y * 7) % N)), g = grainA[gy * N + x] * 0.7 + grainB[(Math.floor(y * 0.5) % N) * N + x] * 0.3;
      const ring = 0.5 + 0.5 * Math.sin((g * 18 + ly * 0.15) * Math.PI);
      const t = Math.max(0, Math.min(1, 0.45 + tones[row * 3 + seg] + (ring - 0.5) * 0.35));
      const c = seam ? mix(dark, [40, 28, 18], 0.5) : mix(light, dark, t);
      put(m, i, c, seam ? 0.1 : 0.55 + ring * 0.05, seam ? 0.9 : 0.5 + ring * 0.15);
    }
  }
  return m;
}

// ---------------------------------------------------------------- to three.js

function toTextures(m: Maps, N: number, metres: number, normalStrength: number) {
  const mk = (data: Uint8ClampedArray, srgb: boolean) => {
    const t = new THREE.DataTexture(new Uint8Array(data.buffer), N, N, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1 / metres, 1 / metres);
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };
  // normal map from the height field (Sobel), tileable
  const nrm = new Uint8ClampedArray(N * N * 4), rough = new Uint8ClampedArray(N * N * 4);
  const H = (x: number, y: number) => m.height[((y + N) % N) * N + ((x + N) % N)];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x;
    const dx = (H(x + 1, y - 1) + 2 * H(x + 1, y) + H(x + 1, y + 1) - H(x - 1, y - 1) - 2 * H(x - 1, y) - H(x - 1, y + 1)) * normalStrength;
    const dy = (H(x - 1, y + 1) + 2 * H(x, y + 1) + H(x + 1, y + 1) - H(x - 1, y - 1) - 2 * H(x, y - 1) - H(x + 1, y - 1)) * normalStrength;
    const l = Math.hypot(dx, dy, 1);
    nrm[i * 4] = (-dx / l * 0.5 + 0.5) * 255; nrm[i * 4 + 1] = (dy / l * 0.5 + 0.5) * 255; nrm[i * 4 + 2] = (1 / l * 0.5 + 0.5) * 255; nrm[i * 4 + 3] = 255;
    const rv = Math.max(0, Math.min(1, m.rough[i])) * 255;
    rough[i * 4] = rv; rough[i * 4 + 1] = rv; rough[i * 4 + 2] = rv; rough[i * 4 + 3] = 255;   // roughnessMap reads G
  }
  return { map: mk(m.color, true), normalMap: mk(nrm, false), roughnessMap: mk(rough, false) };
}

function material(m: Maps, N: number, metres: number, normalStrength: number, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) {
  const t = toTextures(m, N, metres, normalStrength);
  return new THREE.MeshStandardMaterial({ ...t, roughness: 1, metalness: 0, normalScale: new THREE.Vector2(0.6, 0.6), ...extra });
}

let cache: Record<string, THREE.MeshStandardMaterial> | null = null;

/** Floor material per room kind (production, storage, office …). Built once, lazily. */
export function floorMaterials(): Record<string, THREE.MeshStandardMaterial> {
  if (cache) return cache;
  const N = 512;
  const epoxy = material(slab(N, [178, 184, 180], [128, 134, 132], 11, { joints: 1, blotch: 0.5, speck: 0.004, rough: [0.22, 0.42] }), N, 6, 2.0, { envMapIntensity: 1.1 });
  const epoxyBlue = material(slab(N, [170, 180, 190], [120, 130, 142], 12, { joints: 1, blotch: 0.4, speck: 0.003, rough: [0.2, 0.38] }), N, 6, 2.0, { envMapIntensity: 1.1 });
  const concrete = material(slab(N, [196, 192, 184], [138, 134, 126], 21, { joints: 2, blotch: 0.9, speck: 0.02, rough: [0.7, 0.92] }), N, 8, 3.0);
  const darkConcrete = material(slab(N, [150, 152, 152], [98, 100, 102], 31, { joints: 2, blotch: 0.9, speck: 0.03, rough: [0.75, 0.95] }), N, 8, 3.0);
  const aisle = material(slab(N, [168, 170, 168], [118, 120, 118], 41, { joints: 2, blotch: 0.7, speck: 0.015, rough: [0.55, 0.85] }), N, 8, 3.0);
  const tile = material(tiles(N, [214, 214, 210], [160, 160, 156], 8, 51), N, 4.8, 6.0);
  const wood = material(planks(N, [196, 158, 114], [140, 100, 64], 10, 61), N, 2.0, 4.0);
  cache = {
    production: epoxy, process: epoxy, lab: epoxyBlue, storage: concrete, other: concrete,
    logistics: aisle, circulation: aisle, utility: darkConcrete, office: wood, amenity: tile,
  };
  return cache;
}
