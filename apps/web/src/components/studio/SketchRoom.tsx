"use client";

import { useMemo, useState } from "react";
import { buildZoneSpec, MAX_CELLS } from "@/lib/thermal/fromScene";
import type { ShedSpec } from "@/lib/thermal/types";
import type { SceneGraph, TwinDoor, WorldObject } from "@/lib/types";
import { weatherFor } from "./factories";

// A 30-second room sketcher: size, equipment, doors and wall fans → the same scene format the
// plan pipeline produces → buildZoneSpec → live simulation.

type Tool = "furnace" | "oven" | "machine" | "compressor" | "bench" | "door" | "fan" | "erase";
const TOOLS: { id: Tool; label: string; hint: string; size?: [number, number, number]; category?: string; heat?: "high" | "low"; color: string }[] = [
  { id: "furnace", label: "Furnace", hint: "≈ 39 kW", size: [2.5, 2.2, 2.5], category: "furnace", heat: "high", color: "#ff6a2b" },
  { id: "oven", label: "Oven / dryer", hint: "≈ 13 kW", size: [2.5, 2.4, 3], category: "oven", heat: "high", color: "#ff9a3c" },
  { id: "machine", label: "Hot machine", hint: "≈ 7 kW", size: [2, 1.8, 1.5], category: "machine", heat: "high", color: "#f5c04a" },
  { id: "compressor", label: "Compressor", hint: "≈ 8 kW", size: [2, 1.8, 1.5], category: "compressor", heat: "high", color: "#e3d26a" },
  { id: "bench", label: "Workbench", hint: "people, low heat", size: [3, 0.9, 1.2], category: "workbench", heat: "low", color: "#93a4b4" },
  { id: "door", label: "Door", hint: "click a wall", color: "#38d3e2" },
  { id: "fan", label: "Wall fan", hint: "click a wall", color: "#8fe9f2" },
  { id: "erase", label: "Remove", hint: "click an item", color: "#f4716a" },
];

interface Item { id: string; tool: Tool; x: number; z: number }

const START: Item[] = [
  { id: "a", tool: "furnace", x: 7, z: 6 },
  { id: "b", tool: "oven", x: 15, z: 5 },
  { id: "c", tool: "machine", x: 22, z: 12 },
  { id: "d", tool: "bench", x: 12, z: 13 },
  { id: "e", tool: "door", x: 4, z: 18 },
  { id: "f", tool: "door", x: 30, z: 9 },
  { id: "g", tool: "fan", x: 18, z: 0 },
];

/** Snap a click to the nearest wall: returns wall midpoint and outward normal. */
function onWall(x: number, z: number, L: number, W: number): { mid: [number, number]; n: [number, number] } {
  const d = [z, W - z, x, L - x];
  const k = d.indexOf(Math.min(...d));
  const cx = Math.max(2, Math.min(L - 2, x)), cz = Math.max(2, Math.min(W - 2, z));
  return [{ mid: [cx, 0], n: [0, -1] }, { mid: [cx, W], n: [0, 1] }, { mid: [0, cz], n: [-1, 0] }, { mid: [L, cz], n: [1, 0] }][k] as { mid: [number, number]; n: [number, number] };
}

export function SketchRoom({ onDone, onBack }: { onDone: (s: ShedSpec) => void; onBack: () => void }) {
  const [L, setL] = useState(30), [W, setW] = useState(18), [H, setH] = useState(8);
  const [name, setName] = useState("My shop floor");
  const [tool, setTool] = useState<Tool>("furnace");
  const [items, setItems] = useState<Item[]>(START);
  const [err, setErr] = useState<string | null>(null);

  const placed = (it: Item) => {
    if (it.tool === "door" || it.tool === "fan") { const w = onWall(it.x, it.z, L, W); return { x: w.mid[0], z: w.mid[1], n: w.n }; }
    return { x: Math.max(1.5, Math.min(L - 1.5, it.x)), z: Math.max(1.5, Math.min(W - 1.5, it.z)), n: [0, 0] as [number, number] };
  };

  const click = (e: React.MouseEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = Math.round(((e.clientX - r.left) / r.width) * (L + 4) - 2), z = Math.round(((e.clientY - r.top) / r.height) * (W + 4) - 2);
    if (tool === "erase") {
      let best = -1, bd = 3;
      items.forEach((it, i) => { const p = placed(it); const dd = Math.hypot(p.x - x, p.z - z); if (dd < bd) { bd = dd; best = i; } });
      if (best >= 0) setItems(items.filter((_, i) => i !== best));
      return;
    }
    setItems([...items, { id: Math.random().toString(36).slice(2, 8), tool, x, z }]);
  };

  const heatKw = useMemo(() => items.reduce((a, it) => a + (({ furnace: 39, oven: 13, machine: 7, compressor: 8, bench: 0.3 } as Record<string, number | undefined>)[it.tool] ?? 0), 0), [items]);
  const cells = (L + 3) * (W + 3) * (H + 1);

  const build = () => {
    try {
      const objects: WorldObject[] = [], fans: WorldObject[] = [], doors: TwinDoor[] = [];
      items.forEach((it, i) => {
        const t = TOOLS.find((x) => x.id === it.tool)!;
        const p = placed(it);
        if (it.tool === "door") {
          doors.push({ id: `d${i}`, name: `Door ${doors.length + 1}`, mid: [p.x, p.z], n: p.n, width: 4, height: 4, kind: "door", wall_id: null, zone_a: "sk-room", zone_b: null } as TwinDoor);
        } else if (it.tool === "fan") {
          const inset: [number, number] = [p.x - p.n[0] * 0.3, p.z - p.n[1] * 0.3];
          fans.push({ id: `f${i}`, label: `Wall exhaust fan ${fans.length + 1}`, category: "fan", position: [inset[0], Math.max(2, H - 2), inset[1]], rotation_y: 0, size: [1.2, 1.2, 0.4], color: "#8fe9f2", heat: "low", confidence: 1, source: "sketch" } as WorldObject);
        } else {
          const [w, h, d] = t.size!;
          objects.push({ id: `o${i}`, label: `${t.label} ${objects.filter((o) => o.category === t.category).length + 1}`, category: t.category!, position: [p.x, h / 2, p.z], rotation_y: 0, size: [w, h, d], color: t.color, heat: t.heat!, confidence: 1, source: "sketch" } as WorldObject);
        }
      });
      if (!objects.some((o) => o.heat === "high")) throw new Error("Add at least one heat source (furnace, oven, hot machine or compressor).");
      const scene = {
        version: "sketch-1", units: "m", footprint: [[0, 0], [L, 0], [L, W], [0, W]], ceiling_height: H,
        zones: [{ id: "sk-room", name, kind: "production", ceiling: H, polygon: [[0, 0], [L, 0], [L, W], [0, W]] }],
        walls: [], doors, objects, existing_ventilation: fans, vent_candidates: [], spawn: { position: [L / 2, 1.7, W / 2], yaw: 0 }, stats: {}, meta: { source: "sketch" },
      } as unknown as SceneGraph;
      onDone(buildZoneSpec(scene, "sk-room", { ceiling: H, weather: weatherFor() }));
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  };

  return (
    <main className="sk">
      <section className="sk-side">
        <p className="st-eyebrow">Sketch your shop floor</p>
        <h1>Draw it roughly. We&apos;ll do the physics.</h1>
        <label className="sk-name">Name<input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} /></label>
        <label className="st-slider"><span>Length <b>{L} m</b></span><input type="range" min={10} max={60} value={L} onChange={(e) => setL(Number(e.target.value))} /></label>
        <label className="st-slider"><span>Width <b>{W} m</b></span><input type="range" min={8} max={40} value={W} onChange={(e) => setW(Number(e.target.value))} /></label>
        <label className="st-slider"><span>Roof height <b>{H} m</b></span><input type="range" min={4} max={14} value={H} onChange={(e) => setH(Number(e.target.value))} /></label>
        <div className="sk-tools">
          {TOOLS.map((t) => (
            <button key={t.id} className={tool === t.id ? "on" : ""} onClick={() => setTool(t.id)}>
              <i style={{ background: t.color }} />{t.label}<small>{t.hint}</small>
            </button>
          ))}
        </div>
        <p className="sk-sum">{items.filter((i) => i.tool !== "door" && i.tool !== "fan").length} items · ≈ {heatKw.toFixed(0)} kW of heat · {items.filter((i) => i.tool === "door").length} doors · {items.filter((i) => i.tool === "fan").length} fans</p>
        {err && <p className="sk-err">{err}</p>}
        <div className="st-actions">
          <button className="st-primary" disabled={cells > MAX_CELLS} onClick={build}>Simulate this floor →</button>
          <button className="st-ghost" onClick={onBack}>← Back</button>
          <button className="st-ghost" onClick={() => setItems([])}>Clear</button>
        </div>
        <p className="st-fine">Heat per item uses typical values for the equipment type. Doors are 4 m roller doors to outside; fans are 1.2 m wall exhausts high on the wall.</p>
      </section>
      <section className="sk-canvas">
        <svg viewBox={`-2 -2 ${L + 4} ${W + 4}`} onClick={click} role="img" aria-label="Floor sketch — click to place the selected item">
          <defs>
            <pattern id="sk-grid" width="1" height="1" patternUnits="userSpaceOnUse"><path d="M1 0H0V1" fill="none" stroke="rgba(147,164,180,.12)" strokeWidth="0.04" /></pattern>
          </defs>
          <rect x={0} y={0} width={L} height={W} fill="url(#sk-grid)" stroke="#eef4f9" strokeWidth={0.25} />
          {items.map((it) => {
            const t = TOOLS.find((x) => x.id === it.tool)!;
            const p = placed(it);
            if (it.tool === "door" || it.tool === "fan") {
              const along = p.n[0] === 0, w = it.tool === "door" ? 4 : 1.2;
              return <rect key={it.id} x={along ? p.x - w / 2 : p.x - 0.35} y={along ? p.z - 0.35 : p.z - w / 2} width={along ? w : 0.7} height={along ? 0.7 : w} fill={t.color} rx={0.15} />;
            }
            const [w, , d] = t.size!;
            return (
              <g key={it.id}>
                <rect x={p.x - w / 2} y={p.z - d / 2} width={w} height={d} fill={t.color} opacity={0.9} rx={0.2} />
                <text x={p.x} y={p.z + d / 2 + 0.9} fontSize={0.8} fill="#cfd8e2" textAnchor="middle">{t.label}</text>
              </g>
            );
          })}
          <text x={L / 2} y={-0.6} fontSize={0.9} fill="#93a4b4" textAnchor="middle">{L} m</text>
          <text x={-0.7} y={W / 2} fontSize={0.9} fill="#93a4b4" textAnchor="middle" transform={`rotate(-90 ${-0.7} ${W / 2})`}>{W} m</text>
        </svg>
        <p className="sk-hint">Selected: <b>{TOOLS.find((t) => t.id === tool)!.label}</b> — click on the floor{tool === "door" || tool === "fan" ? " near a wall" : ""} to {tool === "erase" ? "remove the nearest item" : "place it"}.</p>
      </section>
    </main>
  );
}
