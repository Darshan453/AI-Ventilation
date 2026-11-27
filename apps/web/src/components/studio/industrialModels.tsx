"use client";

// Procedural industrial equipment, each built to fill a footprint w (local x, the long side) × d (local z)
// and height h, standing on y = 0. Shared materials keep draw calls and memory low.
import { useMemo } from "react";
import * as THREE from "three";

let _M: ReturnType<typeof makeMaterials> | null = null;
function makeMaterials() {
  const std = (color: string, roughness = 0.6, metalness = 0.1, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  return {
    body: std("#d5d8da", 0.45, 0.25),        // RAL 7035 light grey machine body
    bodyDark: std("#4a5259", 0.5, 0.35),
    blue: std("#2f5d8a", 0.45, 0.25),
    green: std("#4f7a5c", 0.5, 0.2),
    yellow: std("#f2b705", 0.5, 0.15),
    orange: std("#e8632b", 0.5, 0.15),
    red: std("#c0392b", 0.5, 0.15),
    steel: std("#9aa3ab", 0.35, 0.8),
    stainless: std("#c4cbd1", 0.25, 0.9),
    dark: std("#25292e", 0.7, 0.3),
    rubber: std("#151719", 0.9, 0),
    refractory: std("#8c6f5a", 0.95, 0),
    brick: std("#8e4b36", 0.9, 0),
    wood: std("#a87b4f", 0.8, 0),
    cardboard: std("#b58b58", 0.95, 0),
    pallet: std("#c9a878", 0.9, 0),
    glass: new THREE.MeshPhysicalMaterial({ color: "#9fc6e0", roughness: 0.05, metalness: 0, transmission: 0.6, transparent: true, opacity: 0.45 }),
    glow: new THREE.MeshStandardMaterial({ color: "#ff7a1a", emissive: "#ff5a00", emissiveIntensity: 2.4, toneMapped: false }),
    glowDim: new THREE.MeshStandardMaterial({ color: "#ffb36b", emissive: "#ff7a1a", emissiveIntensity: 0.9 }),
    led: new THREE.MeshStandardMaterial({ color: "#2bff88", emissive: "#2bff88", emissiveIntensity: 1.6, toneMapped: false }),
    ledRed: new THREE.MeshStandardMaterial({ color: "#ff3b30", emissive: "#ff3b30", emissiveIntensity: 1.6, toneMapped: false }),
    screen: new THREE.MeshStandardMaterial({ color: "#0d2a3a", emissive: "#1e90c8", emissiveIntensity: 0.6 }),
    hazard: hazardMaterial(),
    vest: std("#ff7a00", 0.8, 0),
    skin: std("#b07a55", 0.8, 0),
    helmet: std("#f4f4f0", 0.4, 0),
    trousers: std("#2b3644", 0.9, 0),
  };
}
function hazardMaterial() {
  if (typeof document === "undefined") return new THREE.MeshStandardMaterial({ color: "#f2b705" });
  const c = document.createElement("canvas"); c.width = 64; c.height = 64;
  const g = c.getContext("2d")!;
  g.fillStyle = "#f2b705"; g.fillRect(0, 0, 64, 64);
  g.fillStyle = "#1b1b1b";
  for (let i = -64; i < 128; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 16, 0); g.lineTo(i + 80, 64); g.lineTo(i + 64, 64); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(4, 1); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.7 });
}
export function mats() { if (!_M) _M = makeMaterials(); return _M; }

type V3 = [number, number, number];
const Box = ({ s, p, m, r }: { s: V3; p: V3; m: THREE.Material; r?: V3 }) => (
  <mesh position={p} rotation={r} material={m} castShadow receiveShadow><boxGeometry args={s} /></mesh>
);
const Cyl = ({ r, h, p, m, rot, seg = 24, r2 }: { r: number; h: number; p: V3; m: THREE.Material; rot?: V3; seg?: number; r2?: number }) => (
  <mesh position={p} rotation={rot} material={m} castShadow receiveShadow><cylinderGeometry args={[r2 ?? r, r, h, seg]} /></mesh>
);

export interface ModelProps { w: number; d: number; h: number; hot: boolean }

// ---------------------------------------------------------------- hot process

function Furnace({ w, d, h }: ModelProps) {
  const M = mats();
  const r = Math.max(0.5, Math.min(w, d) * 0.3);
  const ph = Math.min(0.8, h * 0.25);
  return (
    <group>
      <Box s={[w, ph, d]} p={[0, ph / 2, 0]} m={M.bodyDark} />
      <Box s={[w, 0.08, d]} p={[0, ph + 0.04, 0]} m={M.hazard} />
      <Cyl r={r * 1.12} h={h - ph} p={[-w * 0.15, ph + (h - ph) / 2, 0]} m={M.blue} />
      <Cyl r={r} h={0.06} p={[-w * 0.15, h + 0.01, 0]} m={M.glow} />
      <Cyl r={r * 1.18} h={0.18} p={[-w * 0.15, h - 0.08, 0]} m={M.refractory} seg={32} />
      {/* tilt cylinders */}
      <Cyl r={0.08} h={h * 0.6} p={[-w * 0.15 - r * 1.25, ph + h * 0.3, d * 0.25]} m={M.steel} rot={[0, 0, 0.25]} />
      <Cyl r={0.08} h={h * 0.6} p={[-w * 0.15 - r * 1.25, ph + h * 0.3, -d * 0.25]} m={M.steel} rot={[0, 0, 0.25]} />
      {/* power cabinet */}
      <Box s={[w * 0.22, h * 0.85, d * 0.55]} p={[w * 0.36, ph + h * 0.42 - ph * 0.5, 0]} m={M.body} />
      <Box s={[0.02, 0.25, 0.4]} p={[w * 0.36 - w * 0.11 - 0.01, ph + h * 0.6, 0]} m={M.screen} />
      <Box s={[0.03, 0.06, 0.06]} p={[w * 0.36 - w * 0.11 - 0.02, ph + h * 0.8, 0.12]} m={M.ledRed} />
      {/* fume hood */}
      <Cyl r={0.25} r2={r * 1.3} h={0.6} p={[-w * 0.15, h + 1.4, 0]} m={M.steel} />
      <Cyl r={0.22} h={1.6} p={[-w * 0.15, h + 2.5, 0]} m={M.steel} />
    </group>
  );
}

function Oven({ w, d, h }: ModelProps) {
  const M = mats();
  return (
    <group>
      <Box s={[w, 0.25, d]} p={[0, 0.125, 0]} m={M.dark} />
      <Box s={[w, h - 0.25, d]} p={[0, 0.25 + (h - 0.25) / 2, 0]} m={M.body} />
      <Box s={[w * 0.6, (h - 0.25) * 0.7, 0.05]} p={[-w * 0.1, 0.25 + (h - 0.25) * 0.45, d / 2 + 0.025]} m={M.bodyDark} />
      <Box s={[w * 0.6, 0.05, 0.02]} p={[-w * 0.1, 0.25 + (h - 0.25) * 0.82, d / 2 + 0.06]} m={M.glow} />
      <Box s={[w * 0.18, (h - 0.25) * 0.5, 0.06]} p={[w * 0.36, 0.25 + (h - 0.25) * 0.55, d / 2 + 0.03]} m={M.blue} />
      <Box s={[w * 0.12, 0.18, 0.02]} p={[w * 0.36, 0.25 + (h - 0.25) * 0.68, d / 2 + 0.07]} m={M.screen} />
      <Cyl r={Math.min(0.3, d * 0.15)} h={1.8} p={[w * 0.3, h + 0.9, -d * 0.15]} m={M.steel} />
      <Box s={[w * 0.9, 0.12, 0.12]} p={[0, h + 0.06, -d * 0.4]} m={M.steel} />
    </group>
  );
}

function Boiler({ w, d, h }: ModelProps) {
  const M = mats();
  const r = Math.min(d * 0.42, h * 0.42);
  const L = w * 0.78;
  return (
    <group>
      {[-0.3, 0.3].map((f) => <Box key={f} s={[0.25, r * 0.9, d * 0.8]} p={[f * L, r * 0.45, 0]} m={M.dark} />)}
      <Cyl r={r} h={L} p={[-w * 0.05, r + 0.15, 0]} m={M.red} rot={[0, 0, Math.PI / 2]} seg={32} />
      <Cyl r={r * 1.01} h={0.08} p={[-w * 0.05 - L / 2, r + 0.15, 0]} m={M.steel} rot={[0, 0, Math.PI / 2]} seg={32} />
      <Cyl r={r * 1.01} h={0.08} p={[-w * 0.05 + L / 2, r + 0.15, 0]} m={M.steel} rot={[0, 0, Math.PI / 2]} seg={32} />
      <Box s={[w * 0.16, r * 1.3, r * 1.2]} p={[w * 0.42, r * 0.8, 0]} m={M.body} />
      <Cyl r={r * 0.3} h={r * 0.5} p={[w * 0.42 - w * 0.08 - r * 0.2, r + 0.15, 0]} m={M.glowDim} rot={[0, 0, Math.PI / 2]} />
      <Cyl r={Math.max(0.2, r * 0.28)} h={h * 1.6} p={[-w * 0.38, r * 2 + h * 0.8, 0]} m={M.steel} />
      <Cyl r={0.06} h={L * 0.8} p={[0, 2 * r + 0.3, d * 0.3]} m={M.stainless} rot={[0, 0, Math.PI / 2]} />
    </group>
  );
}

function Dryer({ w, d, h }: ModelProps) {
  const M = mats();
  return (
    <group>
      {Array.from({ length: Math.max(2, Math.round(w / 2.5)) }, (_, i) => {
        const seg = w / Math.max(2, Math.round(w / 2.5));
        return <Box key={i} s={[seg - 0.05, h * 0.8, d]} p={[-w / 2 + seg * (i + 0.5), h * 0.4, 0]} m={i % 2 ? M.body : M.steel} />;
      })}
      <Box s={[w, 0.1, d * 0.3]} p={[0, h * 0.25, d / 2 + 0.15]} m={M.rubber} />
      <Box s={[w, 0.06, d * 1.02]} p={[0, h * 0.8, 0]} m={M.yellow} />
      {Array.from({ length: Math.max(1, Math.round(w / 4)) }, (_, i) => (
        <Cyl key={i} r={0.25} h={h * 0.5} p={[-w / 2 + (w / Math.max(1, Math.round(w / 4))) * (i + 0.5), h * 1.05, 0]} m={M.steel} />
      ))}
    </group>
  );
}

// ---------------------------------------------------------------- utilities

function Generator({ w, d, h }: ModelProps) {
  const M = mats();
  return (
    <group>
      <Box s={[w, 0.2, d]} p={[0, 0.1, 0]} m={M.dark} />
      <Box s={[w * 0.96, h - 0.2, d * 0.96]} p={[0, 0.2 + (h - 0.2) / 2, 0]} m={M.green} />
      {Array.from({ length: 9 }, (_, i) => <Box key={"l" + i} s={[0.03, 0.04, d * 0.8]} p={[w * 0.48 + 0.015, 0.4 + i * ((h - 0.6) / 9), 0]} m={M.dark} />)}
      <Box s={[w * 0.3, 0.02, d * 0.5]} p={[-w * 0.2, h + 0.01, 0]} m={M.dark} />
      <Cyl r={0.12} h={1.2} p={[-w * 0.3, h + 0.6, d * 0.2]} m={M.steel} />
      <Box s={[0.02, 0.35, 0.5]} p={[-w * 0.48 - 0.01, h * 0.6, 0]} m={M.screen} />
    </group>
  );
}

function Compressor({ w, d, h }: ModelProps) {
  const M = mats();
  const tankR = Math.min(d * 0.3, h * 0.35);
  return (
    <group>
      <Box s={[w * 0.55, h, d * 0.9]} p={[-w * 0.2, h / 2, 0]} m={M.blue} />
      <Cyl r={Math.min(d, h) * 0.28} h={0.04} p={[-w * 0.2, h * 0.55, d * 0.45 + 0.02]} m={M.dark} rot={[Math.PI / 2, 0, 0]} seg={32} />
      <Box s={[0.02, 0.2, 0.3]} p={[-w * 0.2 - w * 0.275 - 0.01, h * 0.75, 0]} m={M.screen} />
      <Cyl r={tankR} h={w * 0.4} p={[w * 0.28, tankR + 0.15, 0]} m={M.yellow} rot={[0, 0, Math.PI / 2]} />
      <Cyl r={0.05} h={0.6} p={[w * 0.28, tankR * 2 + 0.4, 0]} m={M.steel} />
    </group>
  );
}

function Chiller({ w, d, h }: ModelProps) {
  const M = mats();
  const n = Math.max(2, Math.round(w / Math.max(1.2, d)));
  return (
    <group>
      <Box s={[w, h, d]} p={[0, h / 2, 0]} m={M.body} />
      {[-1, 1].map((s) => <Box key={s} s={[w * 0.96, h * 0.75, 0.04]} p={[0, h * 0.45, s * (d / 2 + 0.02)]} m={M.steel} />)}
      {Array.from({ length: n }, (_, i) => {
        const x = -w / 2 + (w / n) * (i + 0.5), r = Math.min(w / n, d) * 0.38;
        return (
          <group key={i} position={[x, h, 0]}>
            <Cyl r={r * 1.08} h={0.25} p={[0, 0.12, 0]} m={M.bodyDark} seg={32} />
            <Cyl r={r} h={0.02} p={[0, 0.26, 0]} m={M.dark} seg={32} />
            <Box s={[r * 1.8, 0.03, 0.12]} p={[0, 0.28, 0]} m={M.steel} r={[0, i * 0.7, 0]} />
          </group>
        );
      })}
    </group>
  );
}

function Transformer({ w, d, h }: ModelProps) {
  const M = mats();
  const fins = Math.max(4, Math.round(w / 0.25));
  return (
    <group>
      <Box s={[w * 0.6, h * 0.8, d * 0.55]} p={[0, h * 0.4, 0]} m={M.green} />
      {Array.from({ length: fins }, (_, i) => (
        <group key={i}>
          <Box s={[0.04, h * 0.65, d * 0.2]} p={[-w * 0.3 + (w * 0.6 / (fins - 1)) * i, h * 0.38, d * 0.39]} m={M.green} />
          <Box s={[0.04, h * 0.65, d * 0.2]} p={[-w * 0.3 + (w * 0.6 / (fins - 1)) * i, h * 0.38, -d * 0.39]} m={M.green} />
        </group>
      ))}
      {[-1, 0, 1].map((k) => (
        <group key={k}>
          <Cyl r={0.07} h={0.6} p={[k * w * 0.18, h * 0.8 + 0.3, 0]} m={M.body} seg={12} />
          {[0.1, 0.22, 0.34, 0.46].map((y) => <Cyl key={y} r={0.12} h={0.04} p={[k * w * 0.18, h * 0.8 + y, 0]} m={M.body} seg={12} />)}
        </group>
      ))}
      <Cyl r={h * 0.1} h={w * 0.45} p={[0, h * 0.95, -d * 0.18]} m={M.green} rot={[0, 0, Math.PI / 2]} />
    </group>
  );
}

function Tank({ w, d, h, reactor }: ModelProps & { reactor?: boolean }) {
  const M = mats();
  const r = Math.min(w, d) * 0.42;
  const legs = 0.6;
  const H = Math.max(1, h - legs - r * 0.4);
  return (
    <group>
      {[0, 1, 2, 3].map((k) => <Cyl key={k} r={0.06} h={legs} p={[Math.cos(k * Math.PI / 2 + 0.78) * r * 0.8, legs / 2, Math.sin(k * Math.PI / 2 + 0.78) * r * 0.8]} m={M.steel} seg={8} />)}
      <Cyl r={r} h={H} p={[0, legs + H / 2, 0]} m={M.stainless} seg={32} />
      <mesh position={[0, legs + H, 0]} material={M.stainless} castShadow><sphereGeometry args={[r, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2]} /></mesh>
      <mesh position={[0, legs, 0]} rotation={[Math.PI, 0, 0]} material={M.stainless} castShadow><sphereGeometry args={[r, 32, 8, 0, Math.PI * 2, 0, Math.PI / 2]} /></mesh>
      {reactor && <>
        <Box s={[0.5, 0.5, 0.5]} p={[0, legs + H + r + 0.25, 0]} m={M.blue} />
        <Cyl r={0.18} h={0.5} p={[0, legs + H + r + 0.75, 0]} m={M.blue} />
        <Box s={[r * 2.6, 0.06, 0.5]} p={[0, legs + H * 0.8, r + 0.25]} m={M.yellow} />
      </>}
      {/* ladder */}
      {[-0.2, 0.2].map((z) => <Box key={z} s={[0.04, H, 0.04]} p={[r + 0.12, legs + H / 2, z]} m={M.yellow} />)}
      {Array.from({ length: Math.floor(H / 0.35) }, (_, i) => <Box key={i} s={[0.03, 0.03, 0.4]} p={[r + 0.12, legs + 0.2 + i * 0.35, 0]} m={M.yellow} />)}
    </group>
  );
}

function Pump({ w, d, h }: ModelProps) {
  const M = mats();
  return (
    <group>
      <Box s={[w, 0.15, d * 0.7]} p={[0, 0.075, 0]} m={M.dark} />
      <Cyl r={Math.min(d, h) * 0.28} h={w * 0.5} p={[-w * 0.18, 0.15 + Math.min(d, h) * 0.3, 0]} m={M.blue} rot={[0, 0, Math.PI / 2]} />
      <Cyl r={Math.min(d, h) * 0.32} h={0.3} p={[w * 0.25, 0.15 + Math.min(d, h) * 0.3, 0]} m={M.red} rot={[Math.PI / 2, 0, 0]} />
      <Cyl r={0.08} h={h} p={[w * 0.25, h / 2 + 0.3, 0]} m={M.steel} />
    </group>
  );
}

function Panel({ w, d, h }: ModelProps) {
  const M = mats();
  const n = Math.max(1, Math.round(w / 0.8));
  return (
    <group>
      {Array.from({ length: n }, (_, i) => {
        const x = -w / 2 + (w / n) * (i + 0.5);
        return (
          <group key={i} position={[x, 0, 0]}>
            <Box s={[w / n - 0.02, h, d]} p={[0, h / 2, 0]} m={M.body} />
            <Box s={[w / n - 0.14, 0.01, 0.01]} p={[0, h * 0.5, d / 2 + 0.01]} m={M.dark} />
            <Box s={[0.05, 0.05, 0.02]} p={[-0.1, h * 0.85, d / 2 + 0.01]} m={i % 3 ? M.led : M.ledRed} />
            <Box s={[0.2, 0.12, 0.02]} p={[0.1, h * 0.82, d / 2 + 0.01]} m={M.screen} />
          </group>
        );
      })}
    </group>
  );
}

// ---------------------------------------------------------------- production & logistics

function Machine({ w, d, h }: ModelProps) {
  const M = mats();
  return (
    <group>
      <Box s={[w, 0.35, d]} p={[0, 0.175, 0]} m={M.bodyDark} />
      <Box s={[w * 0.92, h - 0.35, d * 0.85]} p={[0, 0.35 + (h - 0.35) / 2, -d * 0.05]} m={M.body} />
      <Box s={[w * 0.5, (h - 0.35) * 0.45, 0.04]} p={[-w * 0.12, 0.35 + (h - 0.35) * 0.55, d * 0.375]} m={M.glass} />
      {/* roof: light grey with a blue accent band, vent grille and access panel (what you see from above) */}
      <Box s={[w * 0.92, 0.08, d * 0.86]} p={[0, h - 0.04, -d * 0.05]} m={M.body} />
      <Box s={[w * 0.92, 0.1, Math.min(0.25, d * 0.12)]} p={[0, h - 0.05, d * 0.38 - Math.min(0.125, d * 0.06)]} m={M.blue} />
      {(() => {
        const n = Math.max(3, Math.min(10, Math.round(w / 0.35)));
        return Array.from({ length: n }, (_, i) => (
          <Box key={"v" + i} s={[0.05, 0.02, d * 0.3]} p={[-w * 0.38 + ((w * 0.3) / n) * i, h + 0.01, -d * 0.2]} m={M.dark} />
        ));
      })()}
      <Box s={[w * 0.3, 0.02, d * 0.3]} p={[w * 0.22, h + 0.01, -d * 0.18]} m={M.bodyDark} />
      <Cyl r={0.025} h={0.7} p={[w * 0.4, h - 0.2, d * 0.45]} m={M.steel} rot={[0.6, 0, 0]} />
      <Box s={[0.3, 0.4, 0.08]} p={[w * 0.4, h - 0.45, d * 0.62]} m={M.dark} />
      <Box s={[0.2, 0.14, 0.02]} p={[w * 0.4, h - 0.42, d * 0.665]} m={M.screen} />
      {/* andon beacon */}
      <Cyl r={0.04} h={0.4} p={[w * 0.42, h + 0.2, -d * 0.35]} m={M.steel} seg={8} />
      <Cyl r={0.06} h={0.1} p={[w * 0.42, h + 0.42, -d * 0.35]} m={M.led} seg={12} />
      <Box s={[w * 0.92, 0.05, d * 0.9]} p={[0, 0.9, 0]} m={M.yellow} />
    </group>
  );
}

function Conveyor({ w, d, h }: ModelProps) {
  const M = mats();
  const H = Math.min(h, 1.0);
  const n = Math.min(60, Math.max(3, Math.round(w / 0.35)));
  const legs = Math.max(2, Math.round(w / 2));
  return (
    <group>
      {[-1, 1].map((s) => <Box key={s} s={[w, 0.12, 0.06]} p={[0, H, s * (d / 2 - 0.03)]} m={M.steel} />)}
      {Array.from({ length: n }, (_, i) => <Cyl key={i} r={0.045} h={d - 0.1} p={[-w / 2 + (w / n) * (i + 0.5), H + 0.02, 0]} m={M.stainless} rot={[Math.PI / 2, 0, 0]} seg={10} />)}
      {Array.from({ length: legs + 1 }, (_, i) => [-1, 1].map((s) => (
        <Box key={`${i}${s}`} s={[0.06, H, 0.06]} p={[-w / 2 + 0.1 + ((w - 0.2) / legs) * i, H / 2, s * (d / 2 - 0.05)]} m={M.dark} />
      )))}
      {Array.from({ length: Math.max(1, Math.round(w / 3)) }, (_, i) => (
        <Box key={"c" + i} s={[Math.min(0.8, d * 0.7), 0.5, Math.min(0.6, d * 0.6)]} p={[-w / 2 + (w / Math.max(1, Math.round(w / 3))) * (i + 0.5), H + 0.3, 0]} m={M.cardboard} />
      ))}
    </group>
  );
}

function Rack({ w, d, h }: ModelProps) {
  const M = mats();
  const bays = Math.max(1, Math.round(w / 2.7));
  const levels = Math.max(2, Math.min(5, Math.floor(h / 1.4)));
  const bw = w / bays;
  return (
    <group>
      {Array.from({ length: bays + 1 }, (_, i) => [-1, 1].map((s) => (
        <Box key={`${i}${s}`} s={[0.08, h, 0.08]} p={[-w / 2 + bw * i, h / 2, s * (d / 2 - 0.04)]} m={M.blue} />
      )))}
      {Array.from({ length: levels }, (_, l) => {
        const y = 0.15 + (h / levels) * l;
        return (
          <group key={l}>
            {[-1, 1].map((s) => <Box key={s} s={[w, 0.1, 0.06]} p={[0, y, s * (d / 2 - 0.04)]} m={M.orange} />)}
            {Array.from({ length: bays }, (_, b) => {
              const x = -w / 2 + bw * (b + 0.5);
              const full = (l * 7 + b * 3) % 5 !== 0;
              return full ? (
                <group key={b} position={[x, y + 0.05, 0]}>
                  <Box s={[bw * 0.8, 0.12, d * 0.85]} p={[0, 0.06, 0]} m={M.pallet} />
                  <Box s={[bw * 0.72, (h / levels) * 0.55, d * 0.75]} p={[0, 0.12 + (h / levels) * 0.275, 0]} m={M.cardboard} />
                </group>
              ) : null;
            })}
          </group>
        );
      })}
    </group>
  );
}

function Workbench({ w, d }: ModelProps) {
  const M = mats();
  return (
    <group>
      <Box s={[w, 0.06, d]} p={[0, 0.9, 0]} m={M.wood} />
      {[-1, 1].map((sx) => [-1, 1].map((sz) => <Box key={`${sx}${sz}`} s={[0.06, 0.9, 0.06]} p={[sx * (w / 2 - 0.08), 0.45, sz * (d / 2 - 0.08)]} m={M.bodyDark} />))}
      <Box s={[w * 0.95, 0.04, d * 0.8]} p={[0, 0.25, 0]} m={M.bodyDark} />
      <Box s={[w, 0.8, 0.03]} p={[0, 1.4, -d / 2 + 0.02]} m={M.steel} />
      <Box s={[0.2, 0.12, 0.15]} p={[w / 2 - 0.25, 0.99, 0]} m={M.blue} />
      <Box s={[0.3, 0.08, 0.2]} p={[-w * 0.2, 0.97, 0.05]} m={M.red} />
    </group>
  );
}

function Fan({ w, h }: ModelProps) {
  const M = mats();
  const r = Math.max(0.35, Math.min(w, h) * 0.45);
  return (
    <group position={[0, Math.max(r, h - r), 0]}>
      <Box s={[r * 2.2, r * 2.2, 0.25]} p={[0, 0, 0]} m={M.steel} />
      <Cyl r={r} h={0.27} p={[0, 0, 0]} m={M.dark} rot={[Math.PI / 2, 0, 0]} seg={32} />
      {[0, 1, 2, 3, 4].map((k) => <Box key={k} s={[r * 0.9, 0.12, 0.02]} p={[Math.cos(k * 1.256) * r * 0.45, Math.sin(k * 1.256) * r * 0.45, 0.14]} r={[0.3, 0, k * 1.256]} m={M.stainless} />)}
    </group>
  );
}

function Vehicle({ w, d }: ModelProps) {
  const M = mats();
  if (w > 6) {
    // truck: cab + trailer
    return (
      <group>
        <Box s={[w * 0.75, 2.6, Math.min(2.5, d)]} p={[-w * 0.12, 1.3 + 1.1, 0]} m={M.body} />
        <Box s={[w * 0.2, 2.2, Math.min(2.4, d)]} p={[w * 0.38, 1.6, 0]} m={M.blue} />
        <Box s={[0.05, 0.7, Math.min(2.2, d) * 0.9]} p={[w * 0.48, 2.1, 0]} m={M.glass} />
        {[-0.4, -0.25, 0.3, 0.42].map((f) => [-1, 1].map((s) => <Cyl key={`${f}${s}`} r={0.5} h={0.35} p={[w * f, 0.5, s * Math.min(1.1, d / 2)]} m={M.rubber} rot={[Math.PI / 2, 0, 0]} />))}
      </group>
    );
  }
  return (
    <group>
      <Box s={[w * 0.6, 1.0, d * 0.9]} p={[-w * 0.05, 0.75, 0]} m={M.yellow} />
      <Box s={[w * 0.25, 0.6, d * 0.8]} p={[-w * 0.3, 0.75, 0]} m={M.dark} />
      {[-1, 1].map((s) => <Box key={s} s={[0.08, 2.1, 0.08]} p={[w * 0.3, 1.05, s * d * 0.3]} m={M.dark} />)}
      <Box s={[w * 0.4, 0.05, 0.12]} p={[w * 0.5, 0.15, d * 0.2]} m={M.steel} />
      <Box s={[w * 0.4, 0.05, 0.12]} p={[w * 0.5, 0.15, -d * 0.2]} m={M.steel} />
      <Box s={[w * 0.45, 0.06, d * 0.85]} p={[-w * 0.05, 2.1, 0]} m={M.dark} />
      {[-0.25, 0.2].map((f) => [-1, 1].map((s) => <Cyl key={`${f}${s}`} r={0.25} h={0.2} p={[w * f, 0.25, s * d * 0.42]} m={M.rubber} rot={[Math.PI / 2, 0, 0]} />))}
    </group>
  );
}

function Furniture({ w, d }: ModelProps) {
  const M = mats();
  return (
    <group>
      <Box s={[w, 0.04, d]} p={[0, 0.75, 0]} m={M.wood} />
      {[-1, 1].map((sx) => [-1, 1].map((sz) => <Box key={`${sx}${sz}`} s={[0.04, 0.75, 0.04]} p={[sx * (w / 2 - 0.05), 0.375, sz * (d / 2 - 0.05)]} m={M.dark} />))}
      <Box s={[0.45, 0.06, 0.45]} p={[0, 0.45, d / 2 + 0.3]} m={M.dark} />
      <Box s={[0.45, 0.5, 0.05]} p={[0, 0.72, d / 2 + 0.52]} m={M.dark} />
      <Box s={[0.5, 0.3, 0.03]} p={[0, 0.95, -d * 0.2]} m={M.screen} />
    </group>
  );
}

/** Small unlabelled item (sanitary ware, cabinet, chair …): a low neutral block, not a machine. */
function Fixture({ w, d, h }: ModelProps) {
  const M = mats();
  const H = Math.min(h, 0.85);
  return (
    <group>
      <Box s={[w * 0.96, H, d * 0.96]} p={[0, H / 2, 0]} m={M.helmet} />
      <Box s={[w * 0.9, 0.03, d * 0.9]} p={[0, H + 0.015, 0]} m={M.body} />
    </group>
  );
}

function Crate({ w, d, h }: ModelProps) {
  const M = mats();
  return (
    <group>
      <Box s={[w, 0.12, d]} p={[0, 0.06, 0]} m={M.pallet} />
      <Box s={[w * 0.92, h - 0.12, d * 0.92]} p={[0, 0.12 + (h - 0.12) / 2, 0]} m={M.bodyDark} />
      <Box s={[w * 0.94, 0.06, d * 0.94]} p={[0, h * 0.7, 0]} m={M.yellow} />
    </group>
  );
}

export function Worker({ facing = 0 }: { facing?: number }) {
  const M = mats();
  return (
    <group rotation={[0, facing, 0]}>
      {[-0.1, 0.1].map((x) => <Box key={x} s={[0.14, 0.85, 0.16]} p={[x, 0.425, 0]} m={M.trousers} />)}
      <Box s={[0.42, 0.6, 0.26]} p={[0, 1.15, 0]} m={M.vest} />
      <Box s={[0.43, 0.05, 0.27]} p={[0, 1.05, 0]} m={M.stainless} />
      {[-0.27, 0.27].map((x) => <Box key={x} s={[0.11, 0.55, 0.13]} p={[x, 1.12, 0.03]} m={M.vest} r={[-0.25, 0, 0]} />)}
      <mesh position={[0, 1.6, 0]} material={M.skin} castShadow><sphereGeometry args={[0.13, 16, 12]} /></mesh>
      <mesh position={[0, 1.68, 0]} material={M.helmet} castShadow><sphereGeometry args={[0.155, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2]} /></mesh>
    </group>
  );
}

export const MODEL_HEIGHT: Record<string, number> = {
  furnace: 2.4, oven: 2.4, boiler: 3, dryer: 2.2, reactor: 4, generator: 2.3, compressor: 1.9, machine: 2.1, chiller: 2.3,
  transformer: 2.4, centrifuge: 2, pump: 1, panel: 2.2, tank: 3.5, conveyor: 1, rack: 5, workbench: 0.95, fan: 1.4, vehicle: 3,
  furniture: 1, other: 1.6,
};

export function Equipment({ category, w, d, h, hot }: { category: string } & ModelProps) {
  const p = { w: Math.max(0.4, w), d: Math.max(0.4, d), h, hot };
  const el = useMemo(() => {
    switch (category) {
      case "furnace": return <Furnace {...p} />;
      case "oven": return <Oven {...p} />;
      case "boiler": return <Boiler {...p} />;
      case "dryer": return <Dryer {...p} />;
      case "reactor": return <Tank {...p} reactor />;
      case "tank": case "centrifuge": return <Tank {...p} />;
      case "generator": return <Generator {...p} />;
      case "compressor": return <Compressor {...p} />;
      case "chiller": return <Chiller {...p} />;
      case "transformer": return <Transformer {...p} />;
      case "pump": return <Pump {...p} />;
      case "panel": return <Panel {...p} />;
      case "conveyor": return <Conveyor {...p} />;
      case "rack": return <Rack {...p} />;
      case "workbench": return <Workbench {...p} />;
      case "fan": return <Fan {...p} />;
      case "vehicle": return <Vehicle {...p} />;
      case "furniture": return <Furniture {...p} />;
      case "machine": return <Machine {...p} />;
      case "fixture": return <Fixture {...p} />;
      default: return <Crate {...p} />;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category, p.w, p.d, p.h, hot]);
  return el;
}
