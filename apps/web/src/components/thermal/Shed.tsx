"use client";

import { useFrame } from "@react-three/fiber";
import { useMemo, useRef, type MutableRefObject } from "react";
import * as THREE from "three";
import { WALL, type SolverDomain } from "@/lib/thermal/solver";
import type { Box3, Fan, Opening, ShedSpec, Station } from "@/lib/thermal/types";

// ------------------------------------------------------------------ textures

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat?: [number, number]) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}

function noise(g: CanvasRenderingContext2D, w: number, h: number, n: number, alpha: number, light = false) {
  for (let i = 0; i < n; i++) {
    const v = light ? 255 : 0;
    g.fillStyle = `rgba(${v},${v},${v},${Math.random() * alpha})`;
    g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
}

function useTextures() {
  return useMemo(() => {
    const concrete = canvasTex(512, 512, (g) => {
      g.fillStyle = "#8c8f8f"; g.fillRect(0, 0, 512, 512);
      noise(g, 512, 512, 9000, 0.18); noise(g, 512, 512, 4000, 0.12, true);
      g.strokeStyle = "rgba(40,40,40,0.35)"; g.lineWidth = 2;
      g.strokeRect(0, 0, 512, 512);
      for (let i = 0; i < 6; i++) { // stains
        g.fillStyle = `rgba(30,28,25,${0.05 + Math.random() * 0.08})`;
        g.beginPath(); g.ellipse(Math.random() * 512, Math.random() * 512, 30 + Math.random() * 90, 20 + Math.random() * 60, Math.random() * 3, 0, Math.PI * 2); g.fill();
      }
    }, [8, 4]);
    const brick = canvasTex(256, 128, (g) => {
      g.fillStyle = "#6b6158"; g.fillRect(0, 0, 256, 128);
      for (let r = 0; r < 8; r++)
        for (let c = -1; c < 9; c++) {
          const x = c * 32 + (r % 2 ? 16 : 0), y = r * 16;
          const tone = 120 + Math.random() * 40;
          g.fillStyle = `rgb(${tone + 30},${tone - 20},${tone - 40})`;
          g.fillRect(x + 1, y + 1, 30, 14);
        }
      noise(g, 256, 128, 1500, 0.15);
    });
    brick.wrapS = brick.wrapT = THREE.RepeatWrapping;
    const cladding = canvasTex(128, 128, (g) => {
      const grd = g.createLinearGradient(0, 0, 128, 0);
      for (let i = 0; i <= 8; i++) grd.addColorStop(i / 8, i % 2 ? "#9aa6ae" : "#c4ccd1");
      g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
      noise(g, 128, 128, 600, 0.08);
    });
    cladding.wrapS = cladding.wrapT = THREE.RepeatWrapping;
    const roof = canvasTex(128, 128, (g) => {
      const grd = g.createLinearGradient(0, 0, 128, 0);
      for (let i = 0; i <= 10; i++) grd.addColorStop(i / 10, i % 2 ? "#7d878d" : "#a9b2b7");
      g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    }, [24, 6]);
    const sand = canvasTex(64, 64, (g) => {
      g.fillStyle = "#5e4b38"; g.fillRect(0, 0, 64, 64); noise(g, 64, 64, 800, 0.3); noise(g, 64, 64, 300, 0.15, true);
    });
    return { concrete, brick, cladding, roof, sand };
  }, []);
}

// ------------------------------------------------------------------ materials

const M = {
  steel: new THREE.MeshStandardMaterial({ color: "#3e5568", metalness: 0.55, roughness: 0.5 }),
  darkSteel: new THREE.MeshStandardMaterial({ color: "#2a2f35", metalness: 0.6, roughness: 0.45 }),
  yellow: new THREE.MeshStandardMaterial({ color: "#d9a400", metalness: 0.3, roughness: 0.55 }),
  grey: new THREE.MeshStandardMaterial({ color: "#6c7680", metalness: 0.35, roughness: 0.6 }),
  refractory: new THREE.MeshStandardMaterial({ color: "#454a50", metalness: 0.4, roughness: 0.7 }),
  molten: new THREE.MeshStandardMaterial({ color: "#ff7a1a", emissive: "#ff5a00", emissiveIntensity: 3.2, roughness: 0.4 }),
  glow: new THREE.MeshStandardMaterial({ color: "#ff8a2a", emissive: "#ff4d00", emissiveIntensity: 1.8 }),
  rubber: new THREE.MeshStandardMaterial({ color: "#1b1e22", roughness: 0.9 }),
  shield: new THREE.MeshStandardMaterial({ color: "#d3dae0", metalness: 0.92, roughness: 0.22 }),
  overall: new THREE.MeshStandardMaterial({ color: "#1d4e89", roughness: 0.8 }),
  skin: new THREE.MeshStandardMaterial({ color: "#b98257", roughness: 0.7 }),
  hat: new THREE.MeshStandardMaterial({ color: "#f2c200", roughness: 0.45 }),
  hiVis: new THREE.MeshStandardMaterial({ color: "#c8f000", emissive: "#3a4a00", roughness: 0.6 }),
  lineYellow: new THREE.MeshBasicMaterial({ color: "#e8b900" }),
  hatch: new THREE.MeshBasicMaterial({ color: "#e8b900", transparent: true, opacity: 0.35 }),
  louvre: new THREE.MeshStandardMaterial({ color: "#5d6a72", metalness: 0.6, roughness: 0.4 }),
  fanBlade: new THREE.MeshStandardMaterial({ color: "#b9c3ca", metalness: 0.7, roughness: 0.3 }),
  skylight: new THREE.MeshStandardMaterial({ color: "#e9f4ff", emissive: "#cfe6ff", emissiveIntensity: 0.6, transparent: true, opacity: 0.55, side: THREE.DoubleSide }),
};

function BoxAt({ b, mat, cast = true }: { b: Box3; mat: THREE.Material; cast?: boolean }) {
  return (
    <mesh position={[(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2]} material={mat} castShadow={cast} receiveShadow>
      <boxGeometry args={[b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0]} />
    </mesh>
  );
}

// ------------------------------------------------------------------ envelope

interface WallRun { side: "x0" | "x1" | "z0" | "z1"; a0: number; a1: number; row: number }

function wallRuns(d: SolverDomain): WallRun[] {
  const runs: WallRun[] = [];
  const { NX, NY, NZ } = d;
  const scan = (side: WallRun["side"], len: number, code: (a: number, row: number) => number) => {
    for (let row = 0; row < NY; row++) {
      let start = -1;
      for (let a = 0; a <= len; a++) {
        const isWall = a < len && code(a, row) === WALL;
        if (isWall && start < 0) start = a;
        if (!isWall && start >= 0) { runs.push({ side, a0: start, a1: a, row }); start = -1; }
      }
    }
  };
  scan("x0", NZ, (a, r) => d.bx0[r + NY * a]);
  scan("x1", NZ, (a, r) => d.bx1[r + NY * a]);
  scan("z0", NX, (a, r) => d.bz0[a + NX * r]);
  scan("z1", NX, (a, r) => d.bz1[a + NX * r]);
  return runs;
}

function Envelope({ spec, domain, cutaway, tex }: {
  spec: ShedSpec; domain: SolverDomain; cutaway: boolean; tex: ReturnType<typeof useTextures>;
}) {
  const { L, W, H, ridge } = spec;
  const runs = useMemo(() => wallRuns(domain), [domain]);
  const brickMat = useMemo(() => new THREE.MeshStandardMaterial({ map: tex.brick, roughness: 0.9 }), [tex]);
  const cladMat = useMemo(() => new THREE.MeshStandardMaterial({ map: tex.cladding, metalness: 0.35, roughness: 0.55, side: THREE.DoubleSide }), [tex]);
  const roofMat = useMemo(() => new THREE.MeshStandardMaterial({
    map: tex.roof, metalness: 0.4, roughness: 0.5, side: THREE.DoubleSide,
    transparent: cutaway, opacity: cutaway ? 0.16 : 1, depthWrite: !cutaway,
  }), [tex, cutaway]);
  const T = 0.2;
  const slopeLen = Math.hypot(W / 2, ridge - H);
  const slopeAng = Math.atan2(ridge - H, W / 2);

  const gable = useMemo(() => {
    const s = new THREE.Shape();
    s.moveTo(0, H); s.lineTo(W, H); s.lineTo(W / 2, ridge); s.closePath();
    return new THREE.ShapeGeometry(s);
  }, [W, H, ridge]);

  return (
    <group>
      {runs.map((r, n) => {
        if (cutaway && r.side === "z0" && r.row >= 2) return null;
        const mat = r.row < 2 ? brickMat : cladMat;
        const len = r.a1 - r.a0;
        const mid = (r.a0 + r.a1) / 2;
        const y = r.row + 0.5;
        if (r.side === "x0" || r.side === "x1") {
          const x = r.side === "x0" ? -T / 2 : L + T / 2;
          return (
            <mesh key={n} position={[x, y, mid]} material={mat} receiveShadow castShadow>
              <boxGeometry args={[T, 1, len]} />
            </mesh>
          );
        }
        const z = r.side === "z0" ? -T / 2 : W + T / 2;
        return (
          <mesh key={n} position={[mid, y, z]} material={mat} receiveShadow castShadow>
            <boxGeometry args={[len, 1, T]} />
          </mesh>
        );
      })}
      {/* gables */}
      <mesh geometry={gable} material={cladMat} position={[-T / 2, 0, 0]} rotation={[0, -Math.PI / 2, 0]} />
      <mesh geometry={gable} material={cladMat} position={[L + T / 2, 0, 0]} rotation={[0, -Math.PI / 2, 0]} />
      {/* roof slopes */}
      {[0, 1].map((side) => (
        <mesh key={side} material={roofMat} receiveShadow castShadow={!cutaway}
          position={[L / 2, (H + ridge) / 2 + 0.05, side === 0 ? W / 4 : (3 * W) / 4]}
          rotation={[side === 0 ? -Math.PI / 2 + slopeAng : -Math.PI / 2 - slopeAng, 0, 0]}>
          <planeGeometry args={[L + 1, slopeLen + 0.4]} />
        </mesh>
      ))}
      {/* skylight strips */}
      {[0, 1].flatMap((side) => [8, 20, 32].map((x) => (
        <mesh key={`${side}-${x}`} material={M.skylight}
          position={[x + 2, (H + ridge) / 2 + 0.08, side === 0 ? W / 4 : (3 * W) / 4]}
          rotation={[side === 0 ? -Math.PI / 2 + slopeAng : -Math.PI / 2 - slopeAng, 0, 0]}>
          <planeGeometry args={[4, slopeLen * 0.55]} />
        </mesh>
      )))}
    </group>
  );
}

function Frame({ spec }: { spec: ShedSpec }) {
  const { L, W, H, ridge, bay } = spec;
  const lines = useMemo(() => Array.from({ length: Math.floor(L / bay) + 1 }, (_, i) => i * bay), [L, bay]);
  const slopeLen = Math.hypot(W / 2, ridge - H);
  const slopeAng = Math.atan2(ridge - H, W / 2);
  const purlinZ = [1.5, 3.5, 5.5, 7.5, 9.5, 11.5];
  return (
    <group>
      {lines.map((x) => (
        <group key={x}>
          {[0.18, W - 0.18].map((z) => (
            <group key={z}>
              <mesh position={[x, H / 2, z]} material={M.steel} castShadow><boxGeometry args={[0.36, H, 0.12]} /></mesh>
              <mesh position={[x, H / 2, z - 0.15]} material={M.steel} castShadow><boxGeometry args={[0.36, H, 0.04]} /></mesh>
              <mesh position={[x, H / 2, z + 0.15]} material={M.steel} castShadow><boxGeometry args={[0.36, H, 0.04]} /></mesh>
            </group>
          ))}
          {/* rafters */}
          <mesh position={[x, (H + ridge) / 2 - 0.25, W / 4]} rotation={[slopeAng, 0, 0]} material={M.steel} castShadow>
            <boxGeometry args={[0.22, 0.5, slopeLen]} />
          </mesh>
          <mesh position={[x, (H + ridge) / 2 - 0.25, (3 * W) / 4]} rotation={[-slopeAng, 0, 0]} material={M.steel} castShadow>
            <boxGeometry args={[0.22, 0.5, slopeLen]} />
          </mesh>
          {/* tie + king post */}
          <mesh position={[x, H, W / 2]} material={M.steel}><boxGeometry args={[0.12, 0.14, W]} /></mesh>
          <mesh position={[x, (H + ridge) / 2, W / 2]} material={M.steel}><boxGeometry args={[0.1, ridge - H, 0.1]} /></mesh>
          {[W / 4, (3 * W) / 4].map((z) => (
            <mesh key={z} position={[x, H + (ridge - H) / 4, (z + W / 2) / 2]} rotation={[z < W / 2 ? -0.42 : 0.42, 0, 0]} material={M.steel}>
              <boxGeometry args={[0.08, 0.08, W / 4.2]} />
            </mesh>
          ))}
        </group>
      ))}
      {/* purlins */}
      {purlinZ.flatMap((dz) => [dz, W - dz]).map((z) => {
        const y = H + (ridge - H) * (1 - Math.abs(z - W / 2) / (W / 2)) - 0.12;
        return <mesh key={z} position={[L / 2, y, z]} material={M.darkSteel}><boxGeometry args={[L, 0.16, 0.08]} /></mesh>;
      })}
      {/* crane runway girders + EOT crane */}
      {[0.6, W - 0.6].map((z) => (
        <mesh key={z} position={[L / 2, 7.4, z]} material={M.darkSteel} castShadow><boxGeometry args={[L, 0.6, 0.35]} /></mesh>
      ))}
      <group position={[16.5, 0, 0]}>
        <mesh position={[0, 7.95, W / 2]} material={M.yellow} castShadow><boxGeometry args={[0.7, 0.8, W - 1]} /></mesh>
        <mesh position={[1.0, 7.95, W / 2]} material={M.yellow} castShadow><boxGeometry args={[0.7, 0.8, W - 1]} /></mesh>
        <mesh position={[0.5, 8.55, 16.5]} material={M.darkSteel} castShadow><boxGeometry args={[1.6, 0.5, 1.4]} /></mesh>
        <mesh position={[0.5, 5.4, 16.5]} material={M.darkSteel}><cylinderGeometry args={[0.025, 0.025, 5.8, 6]} /></mesh>
        <mesh position={[0.5, 2.45, 16.5]} material={M.yellow}><boxGeometry args={[0.5, 0.35, 0.3]} /></mesh>
      </group>
    </group>
  );
}

function FloorMarkings({ spec, tex }: { spec: ShedSpec; tex: ReturnType<typeof useTextures> }) {
  const { L, W } = spec;
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ map: tex.concrete, roughness: 0.92 }), [tex]);
  const line = (x0: number, z0: number, x1: number, z1: number, key: string) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    return (
      <mesh key={key} material={M.lineYellow} position={[(x0 + x1) / 2, 0.012, (z0 + z1) / 2]}
        rotation={[-Math.PI / 2, 0, -Math.atan2(z1 - z0, x1 - x0)]}>
        <planeGeometry args={[len, 0.12]} />
      </mesh>
    );
  };
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[L / 2, 0, W / 2]} material={mat} receiveShadow>
        <planeGeometry args={[L, W]} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[L / 2, -0.03, W / 2]} receiveShadow>
        <planeGeometry args={[220, 160]} />
        <meshStandardMaterial color="#2a2d2f" roughness={1} />
      </mesh>
      {line(0.5, 10.2, L - 0.5, 10.2, "a1")}
      {line(0.5, 12.8, L - 0.5, 12.8, "a2")}
      {/* melt-zone hazard border */}
      {line(4.5, 15.6, 19, 15.6, "h1")}
      {line(4.5, 15.6, 4.5, 21, "h2")}
      {line(19, 15.6, 19, 21, "h3")}
      {Array.from({ length: 14 }, (_, i) => (
        <mesh key={`hz${i}`} material={M.hatch} position={[5.2 + i, 0.011, 15.25]} rotation={[-Math.PI / 2, 0, Math.PI / 4]}>
          <planeGeometry args={[0.7, 0.12]} />
        </mesh>
      ))}
    </group>
  );
}

// ------------------------------------------------------------------ plant

function Furnace({ b }: { b: Box3 }) {
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  return (
    <group position={[cx, 0, cz]}>
      <mesh position={[0, 0.35, 0]} material={M.darkSteel} castShadow receiveShadow><boxGeometry args={[2.4, 0.7, 2.4]} /></mesh>
      <mesh position={[0, 1.25, 0]} material={M.refractory} castShadow><cylinderGeometry args={[0.85, 0.9, 1.3, 28]} /></mesh>
      {[0.85, 1.25, 1.65].map((y) => (
        <mesh key={y} position={[0, y, 0]} material={M.yellow}><torusGeometry args={[0.9, 0.04, 6, 28]} /></mesh>
      ))}
      <mesh position={[0, 1.91, 0]} material={M.molten}><cylinderGeometry args={[0.66, 0.66, 0.04, 28]} /></mesh>
      <mesh position={[0, 1.9, 0]} material={M.refractory}><torusGeometry args={[0.76, 0.1, 8, 28]} /></mesh>
      {[-1.1, 1.1].map((x) => (
        <mesh key={x} position={[x, 1.0, 0]} material={M.steel} castShadow><boxGeometry args={[0.18, 1.3, 0.5]} /></mesh>
      ))}
      <mesh position={[0, 0.9, -1.25]} material={M.grey}><boxGeometry args={[0.5, 0.25, 0.25]} /></mesh>
      <pointLight position={[0, 2.6, 0]} color="#ff7a2a" intensity={14} distance={9} decay={2} />
    </group>
  );
}

function PourStation({ b, sandMat }: { b: Box3; sandMat: THREE.Material }) {
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  return (
    <group position={[cx, 0, cz]}>
      <mesh position={[0, 0.25, 0]} material={M.darkSteel} receiveShadow><boxGeometry args={[3.6, 0.5, 1.8]} /></mesh>
      <group position={[0.5, 1.45, 0.5]} rotation={[0, 0, -0.25]}>
        <mesh material={M.refractory} castShadow><cylinderGeometry args={[0.6, 0.48, 1.0, 24]} /></mesh>
        <mesh position={[0, 0.5, 0]} material={M.molten}><cylinderGeometry args={[0.52, 0.52, 0.03, 24]} /></mesh>
        <mesh position={[0, 0.25, 0]} material={M.steel}><torusGeometry args={[0.62, 0.05, 6, 24]} /></mesh>
      </group>
      <mesh position={[-1.0, 0.85, -0.2]} material={sandMat}><boxGeometry args={[1, 0.7, 1.1]} /></mesh>
      <pointLight position={[0.4, 2.4, 0.5]} color="#ff7a2a" intensity={9} distance={7} decay={2} />
    </group>
  );
}

function CoolingLine({ b, sandMat }: { b: Box3; sandMat: THREE.Material }) {
  const len = b.x1 - b.x0, cz = (b.z0 + b.z1) / 2;
  const n = Math.floor(len / 1.3);
  const glowMats = useMemo(() => Array.from({ length: n }, (_, i) => new THREE.MeshStandardMaterial({
    color: "#ff7a2a", emissive: "#ff4d00", emissiveIntensity: Math.max(0, 2.2 * (1 - i / (n * 0.7))),
  })), [n]);
  return (
    <group position={[b.x0, 0, cz]}>
      <mesh position={[len / 2, 0.62, 0]} material={M.darkSteel} castShadow receiveShadow><boxGeometry args={[len, 0.14, 1.7]} /></mesh>
      {Array.from({ length: Math.floor(len / 2) + 1 }, (_, i) => (
        <group key={i} position={[i * 2, 0.28, 0]}>
          <mesh position={[0, 0, -0.75]} material={M.steel}><boxGeometry args={[0.1, 0.56, 0.1]} /></mesh>
          <mesh position={[0, 0, 0.75]} material={M.steel}><boxGeometry args={[0.1, 0.56, 0.1]} /></mesh>
        </group>
      ))}
      {Array.from({ length: n }, (_, i) => (
        <group key={i} position={[0.65 + i * 1.3, 1.04, 0]}>
          <mesh material={sandMat} castShadow><boxGeometry args={[1.05, 0.7, 1.3]} /></mesh>
          <mesh position={[0, 0.36, 0.2]} material={glowMats[i]}><boxGeometry args={[0.16, 0.02, 0.16]} /></mesh>
        </group>
      ))}
    </group>
  );
}

function MouldingMachine({ b }: { b: Box3 }) {
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, w = b.x1 - b.x0, d = b.z1 - b.z0, h = b.y1 - b.y0;
  return (
    <group position={[cx, 0, cz]}>
      <mesh position={[0, h / 2, 0]} material={M.yellow} castShadow receiveShadow><boxGeometry args={[w, h, d]} /></mesh>
      <mesh position={[0, h * 0.55, -d / 2 - 0.01]} material={M.darkSteel}><boxGeometry args={[w * 0.6, h * 0.5, 0.02]} /></mesh>
      {[-1.6, 0, 1.6].map((x) => (
        <mesh key={x} position={[x, h + 0.6, 0]} material={M.grey} castShadow><cylinderGeometry args={[0.22, 0.22, 1.2, 16]} /></mesh>
      ))}
      <mesh position={[-w / 2 - 0.4, 0.9, -d / 2 + 0.6]} material={M.grey}><boxGeometry args={[0.6, 1.8, 0.4]} /></mesh>
    </group>
  );
}

function ShotBlast({ b }: { b: Box3 }) {
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, w = b.x1 - b.x0, d = b.z1 - b.z0, h = b.y1 - b.y0;
  return (
    <group position={[cx, 0, cz]}>
      <mesh position={[0, h / 2, 0]} material={M.grey} castShadow receiveShadow><boxGeometry args={[w, h, d]} /></mesh>
      <mesh position={[-w / 2 - 0.02, h * 0.4, 0]} material={M.darkSteel}><boxGeometry args={[0.04, h * 0.6, d * 0.5]} /></mesh>
      <mesh position={[w / 4, (h + 10) / 2, d / 4]} material={M.steel}><cylinderGeometry args={[0.32, 0.32, 10 - h, 14]} /></mesh>
    </group>
  );
}

function FettlingBenches({ b }: { b: Box3 }) {
  const n = Math.floor((b.x1 - b.x0) / 5);
  return (
    <group>
      {Array.from({ length: n }, (_, i) => (
        <group key={i} position={[b.x0 + 2.5 + i * 5, 0, (b.z0 + b.z1) / 2]}>
          <mesh position={[0, 0.45, 0]} material={M.darkSteel} castShadow receiveShadow><boxGeometry args={[2.2, 0.9, 0.9]} /></mesh>
          <mesh position={[0.4, 1.05, 0]} rotation={[Math.PI / 2, 0, 0]} material={M.grey}><cylinderGeometry args={[0.2, 0.2, 0.25, 16]} /></mesh>
          <mesh position={[-0.5, 1.0, 0]} material={M.steel}><boxGeometry args={[0.5, 0.2, 0.4]} /></mesh>
        </group>
      ))}
    </group>
  );
}

export function Worker({ st, spec }: { st: Station; spec: ShedSpec }) {
  // Face the nearest heat source / machine.
  if (!spec.sources.length) return null;
  let best = spec.sources[0], bd = Infinity;
  for (const s of spec.sources) {
    const cx = (s.box.x0 + s.box.x1) / 2, cz = (s.box.z0 + s.box.z1) / 2;
    const d = (cx - st.x) ** 2 + (cz - st.z) ** 2;
    if (d < bd) { bd = d; best = s; }
  }
  const yaw = Math.atan2((best.box.x0 + best.box.x1) / 2 - st.x, (best.box.z0 + best.box.z1) / 2 - st.z);
  return (
    <group position={[st.x, 0, st.z]} rotation={[0, yaw, 0]}>
      <mesh position={[-0.11, 0.42, 0]} material={M.overall} castShadow><boxGeometry args={[0.16, 0.84, 0.2]} /></mesh>
      <mesh position={[0.11, 0.42, 0]} material={M.overall} castShadow><boxGeometry args={[0.16, 0.84, 0.2]} /></mesh>
      <mesh position={[0, 1.17, 0]} material={M.overall} castShadow><boxGeometry args={[0.44, 0.66, 0.26]} /></mesh>
      <mesh position={[0, 1.2, 0.001]} material={M.hiVis}><boxGeometry args={[0.46, 0.08, 0.27]} /></mesh>
      <mesh position={[-0.28, 1.15, 0.12]} rotation={[-0.6, 0, 0]} material={M.overall}><boxGeometry args={[0.12, 0.6, 0.12]} /></mesh>
      <mesh position={[0.28, 1.15, 0.12]} rotation={[-0.6, 0, 0]} material={M.overall}><boxGeometry args={[0.12, 0.6, 0.12]} /></mesh>
      <mesh position={[0, 1.66, 0]} material={M.skin} castShadow><sphereGeometry args={[0.13, 14, 10]} /></mesh>
      <mesh position={[0, 1.74, 0]} material={M.hat}><sphereGeometry args={[0.155, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2]} /></mesh>
      <mesh position={[0, 1.735, 0.04]} material={M.hat}><cylinderGeometry args={[0.2, 0.2, 0.02, 16]} /></mesh>
    </group>
  );
}

// ------------------------------------------------------------------ openings + fans

function patchCentre(p: { side: string; a0: number; a1: number; b0: number; b1: number }, spec: ShedSpec): [number, number, number] {
  const a = (p.a0 + p.a1) / 2, b = (p.b0 + p.b1) / 2;
  switch (p.side) {
    case "x0": return [0, b, a];
    case "x1": return [spec.L, b, a];
    case "z0": return [a, b, 0];
    case "z1": return [a, b, spec.W];
    default: {
      const y = spec.H + (spec.ridge - spec.H) * (1 - Math.abs(b - spec.W / 2) / (spec.W / 2));
      return [a, y, b];
    }
  }
}

function sideYaw(side: string) {
  return side === "x0" || side === "x1" ? Math.PI / 2 : 0;
}

function OpeningView({ o, spec }: { o: Opening; spec: ShedSpec }) {
  const [x, y, z] = patchCentre(o, spec);
  const w = o.a1 - o.a0, h = o.b1 - o.b0;
  if (o.kind === "roof-vent") return <TurboVent position={[x, y, z]} />;
  if (o.kind === "door") {
    return (
      <group position={[x, 0, z]} rotation={[0, sideYaw(o.side), 0]}>
        <mesh position={[-w / 2 - 0.1, h / 2, 0]} material={M.yellow}><boxGeometry args={[0.2, h, 0.3]} /></mesh>
        <mesh position={[w / 2 + 0.1, h / 2, 0]} material={M.yellow}><boxGeometry args={[0.2, h, 0.3]} /></mesh>
        <mesh position={[0, h + 0.3, 0]} rotation={[0, 0, Math.PI / 2]} material={M.grey}><cylinderGeometry args={[0.32, 0.32, w + 0.4, 16]} /></mesh>
        <mesh position={[0, h - 0.06, 0]} material={M.darkSteel}><boxGeometry args={[w, 0.12, 0.12]} /></mesh>
      </group>
    );
  }
  const slats = Math.round(h / 0.25);
  return (
    <group position={[x, y, z]} rotation={[0, sideYaw(o.side), 0]}>
      <mesh material={M.louvre}><boxGeometry args={[w, 0.08, 0.25]} /></mesh>
      {Array.from({ length: slats }, (_, i) => (
        <mesh key={i} position={[0, -h / 2 + (i + 0.5) * (h / slats), 0]} rotation={[0.7, 0, 0]} material={M.louvre}>
          <boxGeometry args={[w, 0.02, 0.22]} />
        </mesh>
      ))}
      <mesh position={[-w / 2, 0, 0]} material={M.louvre}><boxGeometry args={[0.08, h, 0.25]} /></mesh>
      <mesh position={[w / 2, 0, 0]} material={M.louvre}><boxGeometry args={[0.08, h, 0.25]} /></mesh>
      <mesh position={[0, h / 2, 0]} material={M.louvre}><boxGeometry args={[w, 0.08, 0.25]} /></mesh>
      <mesh position={[0, -h / 2, 0]} material={M.louvre}><boxGeometry args={[w, 0.08, 0.25]} /></mesh>
    </group>
  );
}

function TurboVent({ position }: { position: [number, number, number] }) {
  const ref = useRef<THREE.Group>(null);
  useFrame((_, dt) => { if (ref.current) ref.current.rotation.y += dt * 1.6; });
  return (
    <group position={position}>
      <mesh position={[0, 0.2, 0]} material={M.grey}><cylinderGeometry args={[0.35, 0.4, 0.4, 16]} /></mesh>
      <group ref={ref} position={[0, 0.55, 0]}>
        <mesh material={M.fanBlade}><sphereGeometry args={[0.42, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2]} /></mesh>
        {Array.from({ length: 8 }, (_, i) => (
          <mesh key={i} rotation={[0, (i * Math.PI) / 4, 0.3]} position={[Math.cos((i * Math.PI) / 4) * 0.38, 0.08, -Math.sin((i * Math.PI) / 4) * 0.38]} material={M.louvre}>
            <boxGeometry args={[0.02, 0.3, 0.12]} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

export type FanSpeedRef = MutableRefObject<Record<string, number>>;

function FanView({ f, spec, speeds }: { f: Fan; spec: ShedSpec; speeds: FanSpeedRef }) {
  const [x, y, z] = patchCentre(f, spec);
  const rotor = useRef<THREE.Group>(null);
  const led = useRef<THREE.MeshStandardMaterial>(null);
  useFrame((_, dt) => {
    const s = speeds.current[f.id] ?? 0;
    if (rotor.current) rotor.current.rotation.z += dt * s * 22;
    if (led.current) {
      led.current.emissive.set(s > 0.01 ? "#2bff88" : "#ff3b30");
      led.current.emissiveIntensity = 1.5;
    }
  });
  const size = Math.min(f.a1 - f.a0, f.b1 - f.b0);
  const blades = (r: number) => (
    <group ref={rotor}>
      <mesh material={M.darkSteel}><cylinderGeometry args={[0.12, 0.12, 0.2, 12]} /></mesh>
      {Array.from({ length: 5 }, (_, i) => (
        <mesh key={i} rotation={[0, 0, (i * 2 * Math.PI) / 5]} position={[0, 0, 0]} material={M.fanBlade}>
          <boxGeometry args={[0.18, r * 1.75, 0.02]} />
        </mesh>
      ))}
    </group>
  );
  if (f.mount === "roof") {
    return (
      <group position={[x, y, z]}>
        <mesh position={[0, 0.3, 0]} material={M.grey} castShadow><cylinderGeometry args={[size * 0.45, size * 0.5, 0.6, 20]} /></mesh>
        <mesh position={[0, 0.85, 0]} material={M.fanBlade} castShadow><cylinderGeometry args={[size * 0.62, size * 0.5, 0.35, 20]} /></mesh>
        <group position={[0, -0.05, 0]} rotation={[Math.PI / 2, 0, 0]}>{blades(size * 0.42)}</group>
        <mesh position={[size * 0.55, 0.65, 0]}><sphereGeometry args={[0.07, 8, 6]} /><meshStandardMaterial ref={led} color="#222" /></mesh>
      </group>
    );
  }
  const outward = f.side === "x0" || f.side === "z0" ? -1 : 1;
  const yaw = sideYaw(f.side);
  return (
    <group position={[x, y, z]} rotation={[0, yaw, 0]}>
      <mesh position={[0, 0, outward * 0.12]} material={f.kind === "supply" ? M.steel : M.grey} castShadow>
        <boxGeometry args={[size + 0.2, size + 0.2, 0.08]} />
      </mesh>
      <mesh position={[0, 0, outward * 0.05]} material={M.darkSteel}><torusGeometry args={[size * 0.46, 0.06, 8, 32]} /></mesh>
      <group position={[0, 0, 0]}>{blades(size * 0.44)}</group>
      {f.kind === "supply" && (
        <mesh position={[0, 0, -outward * 0.25]} material={M.louvre}><boxGeometry args={[size + 0.4, size + 0.4, 0.06]} /></mesh>
      )}
      <mesh position={[size / 2 + 0.25, size / 2 + 0.1, 0]}><sphereGeometry args={[0.07, 8, 6]} /><meshStandardMaterial ref={led} color="#222" /></mesh>
    </group>
  );
}

function Shields({ spec }: { spec: ShedSpec }) {
  const panels = spec.sources.filter((s) => s.kind === "furnace" || s.kind === "pouring");
  return (
    <group>
      {panels.map((s) => {
        const b = s.box;
        const z = b.z0 - 0.7;
        const w = b.x1 - b.x0 + 1.4;
        return (
          <group key={s.id} position={[(b.x0 + b.x1) / 2, 0, z]}>
            <mesh position={[0, 1.2, 0]} material={M.shield} castShadow><boxGeometry args={[w, 2.2, 0.05]} /></mesh>
            {[-w / 2, w / 2].map((x) => (
              <mesh key={x} position={[x, 1.2, 0]} material={M.darkSteel}><boxGeometry args={[0.08, 2.4, 0.08]} /></mesh>
            ))}
          </group>
        );
      })}
    </group>
  );
}

// ------------------------------------------------------------------ root

export function Shed({ spec, domain, cutaway, retrofit, shields, speeds, xray = false }: {
  spec: ShedSpec; domain: SolverDomain; cutaway: boolean; retrofit: boolean; shields: boolean; speeds: FanSpeedRef; xray?: boolean;
}) {
  const tex = useTextures();
  const sandMat = useMemo(() => new THREE.MeshStandardMaterial({ map: tex.sand, roughness: 1 }), [tex]);
  const ob = (id: string) => spec.obstacles.find((o) => o.id === id)?.box;
  return (
    <group>
      <FloorMarkings spec={spec} tex={tex} />
      <Envelope spec={spec} domain={domain} cutaway={cutaway} tex={tex} />
      {!xray && <Frame spec={spec} />}
      {spec.sources.map((s) => {
        if (s.kind === "furnace") return <Furnace key={s.id} b={s.box} />;
        if (s.kind === "pouring") return <PourStation key={s.id} b={s.box} sandMat={sandMat} />;
        if (s.kind === "cooling-line") return <CoolingLine key={s.id} b={s.box} sandMat={sandMat} />;
        if (s.id === "fettle") return <FettlingBenches key={s.id} b={s.box} />;
        return null;
      })}
      {ob("mould-body") && <MouldingMachine b={ob("mould-body")!} />}
      {ob("blast-body") && <ShotBlast b={ob("blast-body")!} />}
      {spec.stations.map((st) => <Worker key={st.id} st={st} spec={spec} />)}
      {spec.openings.map((o) => <OpeningView key={o.id} o={o} spec={spec} />)}
      {spec.fans.filter((f) => !f.retrofit || retrofit).map((f) => <FanView key={f.id} f={f} spec={spec} speeds={speeds} />)}
      {shields && <Shields spec={spec} />}
    </group>
  );
}
