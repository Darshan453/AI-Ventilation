"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { api, errorMessage } from "@/lib/api";
import { buildZoneSpec, heatFor, MAX_CELLS, zoneArea, zoneCells } from "@/lib/thermal/fromScene";
import { PLANT_IMAGE, PLANT_SCENE } from "@/lib/thermal/plantScene";
import { SAMPLE_SCENE } from "@/lib/thermal/sampleScene";
import { WEATHER_DAYS, WEATHER_SOURCE } from "@/lib/thermal/weather";
import type { ShedSpec } from "@/lib/thermal/types";
import type { ProjectDetail, SceneGraph, WorldZone } from "@/lib/types";
import ThermalApp from "./ThermalApp";

type P2 = [number, number];

function inside(poly: P2[], x: number, z: number) {
  let r = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi) r = !r;
  }
  return r;
}

interface ZoneRow { zone: WorldZone; area: number; cells: number; kw: number; objects: SceneGraph["objects"] }

export default function PlanSimulate({ projectId }: { projectId?: string }) {
  const [scene, setScene] = useState<SceneGraph | null>(null);
  const [source, setSource] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [zoneId, setZoneId] = useState<string | null>(null);
  const [heat, setHeat] = useState<Record<string, { convW: number; radW: number }>>({});
  const [ceiling, setCeiling] = useState<number | null>(null);
  const [spec, setSpec] = useState<ShedSpec | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [weatherId, setWeatherId] = useState<string>(WEATHER_DAYS[0].id);
  const [showDrawing, setShowDrawing] = useState(true);
  const isPlant = source.startsWith("Drawing");

  const usePlant = () => { setScene(PLANT_SCENE); setSource("Drawing · your plant layout (traced)"); setZoneId(null); setError(null); };
  useEffect(() => { if (!projectId) usePlant(); }, [projectId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!projectId) return;
    setLoading(true);
    api<ProjectDetail>(`/api/projects/${projectId}`)
      .then((d) => {
        if (!d.scene) throw new Error("This project has no twin yet — run the pipeline first.");
        setScene(d.scene); setSource(`Project · ${d.project.name}`);
      })
      .catch((e) => setError(errorMessage(e)))
      .finally(() => setLoading(false));
  }, [projectId]);

  const rows: ZoneRow[] = useMemo(() => {
    if (!scene) return [];
    return scene.zones.map((zone) => {
      const objects = scene.objects.filter((o) => inside(zone.polygon as P2[], o.position[0], o.position[2]));
      const kw = objects.reduce((a, o) => a + (heatFor(o).convW + heatFor(o).radW) / 1000, 0);
      return { zone, area: zoneArea(zone), cells: zoneCells(zone), kw, objects };
    }).sort((a, b) => b.kw - a.kw || b.area - a.area);
  }, [scene]);

  const selected = rows.find((r) => r.zone.id === zoneId) ?? null;

  useEffect(() => {
    if (!selected) return;
    setHeat(Object.fromEntries(selected.objects.map((o) => [o.id, heatFor(o)])));
    setCeiling(Math.round(selected.zone.ceiling ?? scene?.ceiling_height ?? 6));
  }, [selected, scene]);

  const bounds = useMemo(() => {
    if (!scene) return null;
    const pts = scene.zones.flatMap((z) => z.polygon);
    const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
    return { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
  }, [scene]);

  const loadFile = async (f: File) => {
    try {
      const raw = JSON.parse(await f.text());
      const sc: SceneGraph = raw.scene ?? raw.twin?.scene ?? raw;
      if (!sc.zones?.length) throw new Error("No zones in this file — expected a VentTwin twin/scene JSON.");
      setScene(sc); setSource(`File · ${f.name}`); setError(null); setZoneId(null);
    } catch (e) { setError(errorMessage(e)); }
  };

  const open = () => {
    if (!scene || !selected) return;
    try {
      const w = WEATHER_DAYS.find((d) => d.id === weatherId);
      setSpec(buildZoneSpec(scene, selected.zone.id, {
        heat, ceiling: ceiling ?? undefined, projectId,
        weather: w ? { label: w.label, T: w.T, SW: w.SW, wGkg: w.wGkg } : undefined,
      }));
      setError(null);
    } catch (e) { setError(errorMessage(e)); }
  };

  if (spec) return <ThermalApp spec={spec} startLive onBack={() => setSpec(null)} />;

  const maxKw = Math.max(1, ...rows.map((r) => r.kw));
  return (
    <div className="ps-root">
      <header className="ps-head">
        <Link href="/" className="tt-back">← VentTwin</Link>
        <div>
          <h1>Simulate your plan</h1>
          <p>Pick a room from an uploaded plan. VentTwin builds it on a 1 m 3D grid — walls, doors, equipment heat, fans —
            and runs live heat and airflow you can change while it runs.</p>
        </div>
      </header>

      <div className="ps-sources">
        <button className={isPlant ? "on" : ""} onClick={usePlant}>Your plant drawing (traced)</button>
        <button className={source.startsWith("Sample") ? "on" : ""} onClick={() => { setScene(SAMPLE_SCENE); setSource("Sample · demo factory (synthetic)"); setZoneId(null); setError(null); }}>
          Use the sample factory
        </button>
        <label className="ps-file">Load a twin / scene JSON
          <input type="file" accept="application/json,.json" onChange={(e) => e.target.files?.[0] && loadFile(e.target.files[0])} />
        </label>
        <Link href="/projects/new" className="ps-link">Upload a new floor plan →</Link>
        <Link href="/projects" className="ps-link">Pick from your projects →</Link>
      </div>
      {loading && <p className="ps-msg">Loading project…</p>}
      {error && <p className="ps-err">{error}</p>}

      {scene && bounds && (
        <div className="ps-grid">
          <section className="ps-plan">
            <div className="tt-h">{source} · {scene.zones.length} rooms — click one</div>
            {isPlant && (
              <label className="ps-toggle"><input type="checkbox" checked={showDrawing} onChange={(e) => setShowDrawing(e.target.checked)} /> Show the original drawing underneath</label>
            )}
            <svg viewBox={`${bounds.x0 - 2} ${bounds.z0 - 2} ${bounds.x1 - bounds.x0 + 4} ${bounds.z1 - bounds.z0 + 4}`} className="ps-svg">
              {isPlant && showDrawing && (
                <image href={PLANT_IMAGE.href} x={PLANT_IMAGE.x} y={PLANT_IMAGE.z} width={PLANT_IMAGE.w} height={PLANT_IMAGE.h}
                  preserveAspectRatio="none" opacity={0.85} style={{ filter: "invert(0.92) hue-rotate(180deg)" }} />
              )}
              {rows.map((r) => {
                const big = r.cells > MAX_CELLS;
                const t = r.kw / maxKw;
                const fill = big ? "rgba(147,164,180,0.08)" : `rgba(232,116,59,${(isPlant && showDrawing ? 0.04 : 0.08) + (isPlant && showDrawing ? 0.4 : 0.6) * t})`;
                const on = r.zone.id === zoneId || r.zone.id === hover;
                return (
                  <polygon key={r.zone.id} points={r.zone.polygon.map((p) => p.join(",")).join(" ")}
                    fill={fill} stroke={on ? "#38d3e2" : "rgba(238,244,249,0.35)"} strokeWidth={on ? 0.6 : 0.2}
                    style={{ cursor: big ? "not-allowed" : "pointer" }}
                    onMouseEnter={() => setHover(r.zone.id)} onMouseLeave={() => setHover(null)}
                    onClick={() => !big && setZoneId(r.zone.id)}>
                    <title>{`${r.zone.name} · ${r.area.toFixed(0)} m² · ${r.kw.toFixed(1)} kW${big ? " · too large for a live pilot" : ""}`}</title>
                  </polygon>
                );
              })}
              {scene.objects.map((o) => (
                <rect key={o.id} x={o.position[0] - o.size[0] / 2} y={o.position[2] - o.size[2] / 2} width={o.size[0]} height={o.size[2]}
                  fill={o.heat === "high" ? "#ff7a2a" : "#93a4b4"} opacity={0.85} pointerEvents="none" />
              ))}
            </svg>
            {isPlant && (
              <p className="tt-note">Traced by hand from your drawing. Scale inferred from the docked trailers (~13.6 m ≈ 60 px → 0.225 m/px, 9 m bays);
                process names are our reading of the symbols and doors sit at the breaks the drawing shows — confirm both on site.</p>
            )}
            <p className="tt-note">Orange shade = default heat load. Grey rooms exceed the live-pilot size ({MAX_CELLS.toLocaleString()} cells at 1 m) — the write-up instruments one pilot zone at a time.</p>
          </section>

          <section className="ps-side">
            <table className="tt-nodes">
              <thead><tr><th>Room</th><th>m²</th><th>kW</th><th /></tr></thead>
              <tbody>
                {rows.slice(0, 14).map((r) => (
                  <tr key={r.zone.id} className={r.zone.id === zoneId ? "hot" : ""}>
                    <td>{r.zone.name}</td><td>{r.area.toFixed(0)}</td><td>{r.kw.toFixed(1)}</td>
                    <td><button className="ps-pick" disabled={r.cells > MAX_CELLS} onClick={() => setZoneId(r.zone.id)}>{r.cells > MAX_CELLS ? "too big" : "select"}</button></td>
                  </tr>
                ))}
              </tbody>
            </table>

            {selected && (
              <div className="tt-measures">
                <div className="tt-h">{selected.zone.name} · heat loads (edit before simulating)</div>
                <label className="ps-weather">Outdoor weather
                  <select value={weatherId} onChange={(e) => setWeatherId(e.target.value)}>
                    {WEATHER_DAYS.map((d) => <option key={d.id} value={d.id}>{d.label} · {d.tMin.toFixed(0)}–{d.tMax.toFixed(0)} °C</option>)}
                    <option value="design">Design hot day · idealised curve, 26–37 °C</option>
                  </select>
                  <small>{weatherId === "design" ? "Smooth textbook day; peak set in the shift report." : `Real hourly outdoor data — ${WEATHER_SOURCE}.`}</small>
                </label>
                <label className="tt-range">Ceiling / eave height: {ceiling} m
                  <input type="range" min={3} max={14} step={1} value={ceiling ?? 6} onChange={(e) => setCeiling(Number(e.target.value))} />
                </label>
                {selected.objects.length === 0 && <p className="tt-note">No equipment drawn in this room.</p>}
                {selected.objects.map((o) => (
                  <div key={o.id} className="ps-heat">
                    <span>{o.label} <small>{o.category} · {o.heat}</small></span>
                    <label>conv kW<input type="number" min={0} step={0.5} value={((heat[o.id]?.convW ?? 0) / 1000).toString()}
                      onChange={(e) => setHeat({ ...heat, [o.id]: { ...(heat[o.id] ?? { radW: 0 }), convW: Number(e.target.value) * 1000 } })} /></label>
                    <label>rad kW<input type="number" min={0} step={0.5} value={((heat[o.id]?.radW ?? 0) / 1000).toString()}
                      onChange={(e) => setHeat({ ...heat, [o.id]: { ...(heat[o.id] ?? { convW: 0 }), radW: Number(e.target.value) * 1000 } })} /></label>
                  </div>
                ))}
                <button className="tt-run" onClick={open}>Open in live 3D →</button>
                <p className="tt-note">Defaults come from equipment category + heat class on the plan. Replace them with nameplate or measured values when known.</p>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
