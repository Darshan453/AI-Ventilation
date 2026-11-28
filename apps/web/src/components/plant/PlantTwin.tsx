"use client";

// VentTwin — one flow, one 3D scene:
//   1 Plan      upload a drawing (or open the sample) → OpenCV traces walls, rooms, doors, equipment;
//               AI names them; you check it over your own drawing
//   2 3D twin   the whole plant built in 3D, inside and out
//   3 Airflow   a live 3D heat-and-airflow simulation of the whole plant, drawn inside that model
//   4 Fixes     the advisor's recommendations, shown in place, applied live with before / after
//   5 Report    printable summary + the sensor pilot that proves it on site
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PlantView } from "@/components/studio/PlantView";
import { UploadPlan, type BuildArgs } from "@/components/studio/UploadPlan";
import { DAY } from "@/components/studio/factories";
import { FieldLayers, LEGEND_STOPS, EXCESS_MAX, EXCESS_MIN, excessColor, type LayerState } from "@/components/thermal/FieldLayers";
import { Marker, type SceneMarker } from "@/components/thermal/ThermalScene";
import { buildPlantSpec, roomHeat, type PlantSpec, type Rec } from "@/lib/thermal/fromPlant";
import { toPlantInput, type EqLabel, type Extraction } from "@/lib/thermal/fromExtraction";
import { defaultScenarios } from "@/lib/thermal/pilot";
import { buildDomain } from "@/lib/thermal/run";
import { useLiveSim } from "@/lib/thermal/useLiveSim";
import { schedule, SCHEDULE_COLORS, type Schedule, type WorkLoad } from "@/lib/thermal/workrest";
import { useProjectStore } from "@/lib/store";
import { useSensingPolling } from "@/lib/sensing";
import { API_BASE } from "@/lib/api";

const SensingPanel = dynamic(() => import("@/components/SensingPanel"), { ssr: false });

type Stage = "start" | "check" | "twin";
type Mode = "building" | "airflow" | "recs";
type P3 = [number, number, number];

const SETTLE_S = 1800; // 30 simulated minutes before numbers are read
const START_HOUR = 13;
const hh = (h: number) => `${String(h).padStart(2, "0")}:00`;

// ------------------------------------------------------------------ root

export default function PlantTwin() {
  const [stage, setStage] = useState<Stage>("start");
  const [initial, setInitial] = useState<Extraction | null>(null);
  const [build, setBuild] = useState<BuildArgs | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);

  const openSample = async () => {
    setLoadErr(null);
    try {
      const r = await fetch("/samples/ground-floor.json");
      if (!r.ok) throw new Error(`sample not found (${r.status})`);
      setInitial(await r.json());
      setStage("check");
    } catch (e) { setLoadErr(e instanceof Error ? e.message : String(e)); }
  };

  if (stage === "twin" && build) return <Twin key={build.ex.drawing.length + build.widthM} b={build} onPlan={() => setStage("check")} onRestart={() => { setBuild(null); setInitial(null); setStage("start"); }} />;

  return (
    <div className="st-pick">
      <header className="st-top st-top-flat">
        <Link href="/" className="st-brand"><i />VentTwin</Link>
        <Steps at={0} />
        <Link href="/method" className="st-eng">How it works</Link>
      </header>
      {stage === "check"
        ? <UploadPlan initial={initial} onBack={() => { setInitial(null); setStage("start"); }} onBuild={(b) => { setBuild(b); setStage("twin"); }} />
        : (
          <main className="st-pick-in">
            <p className="st-eyebrow">2D plan → 3D twin → airflow → fixes · runs in your browser</p>
            <h1>Turn a floor plan into a live 3D ventilation twin.</h1>
            <p className="st-lede">Computer vision traces the walls, rooms, doors and machines in your drawing; AI names them; VentTwin builds the whole plant in 3D, simulates how heat and air move through it on a real hot day, and shows — in the same model — which fixes cool which workstations.</p>
            <div className="st-cards pt-cards">
              <button className="st-card" onClick={openSample}>
                <span className="st-thumb" style={{ backgroundImage: "url(/samples/ground-floor-thumb.jpg)" }} />
                <span className="st-card-k">Sample · ready instantly</span>
                <span className="st-card-t">Open the team&apos;s ground floor</span>
                <span className="st-card-b">A real 82 × 67 m process plant drawing: production halls, DG sets, boiler house, stores and docks — already traced and labelled.</span>
                <span className="st-card-go">Open the sample →</span>
              </button>
              <button className="st-card st-card-up" onClick={() => { setInitial(null); setStage("check"); }}>
                <span className="st-thumb st-thumb-up"><b>PDF · PNG · JPG</b><i>↑</i></span>
                <span className="st-card-k">Your drawing · about a minute</span>
                <span className="st-card-t">Upload your floor plan</span>
                <span className="st-card-b">OpenCV rebuilds walls, rooms, doors and equipment from your drawing; AI names them; you check and correct them before anything is simulated.</span>
                <span className="st-card-go">Upload a plan →</span>
              </button>
            </div>
            {loadErr && <p className="sk-err">Could not open the sample: {loadErr}</p>}
            <ol className="pt-how">
              <li><b>Plan</b><span>Vision traces, AI labels, you check.</span></li>
              <li><b>3D twin</b><span>The whole plant, inside and out.</span></li>
              <li><b>Airflow &amp; heat</b><span>Live 3D simulation on real 2024 weather.</span></li>
              <li><b>Fixes</b><span>Recommendations applied in the model.</span></li>
              <li><b>Report</b><span>Before / after, costs, and the sensor pilot.</span></li>
            </ol>
          </main>
        )}
    </div>
  );
}

function Steps({ at }: { at: number }) {
  const labels = ["Plan", "3D twin", "Airflow & heat", "Fixes", "Report"];
  return (
    <ol className="st-steps">
      {labels.map((l, i) => <li key={l} className={i < at ? "done" : i === at ? "on" : ""}><span>{i + 1}</span>{l}</li>)}
    </ol>
  );
}

// ------------------------------------------------------------------ metrics

interface Worker { idx: number; label: string; load: WorkLoad; x: number; z: number; room: number }
interface Metrics {
  wbgt: number[]; sched: Schedule[]; productive: number; capacity: number; hottest: number; hottestAt: number;
  rooms: ReturnType<typeof roomHeat>; hotFloor: number; meanExcess: number; kw: number; ach: number; tOut: number;
}

function metricsOf(spec: PlantSpec, workers: Worker[], T: Float32Array, row: { WBGT: Float32Array; tOut: number; fans: { kw: number }[]; ach: number }): Metrics {
  const wbgt = workers.map((w) => row.WBGT[w.idx]);
  const sched = workers.map((w, i) => schedule(wbgt[i], w.load));
  let hottestAt = 0;
  wbgt.forEach((v, i) => { if (v > wbgt[hottestAt]) hottestAt = i; });
  const rooms = roomHeat(spec, T, row.tOut);
  let hot = 0, n = 0, ex = 0;
  for (const r of rooms) { if (!r.cells) continue; hot += (r.hotPct / 100) * r.cells; n += r.cells; ex += r.excess * r.cells; }
  return {
    wbgt, sched, productive: sched.reduce((a, s) => a + s.minutes, 0), capacity: 60 * workers.length,
    hottest: wbgt[hottestAt] ?? NaN, hottestAt, rooms, hotFloor: n ? (100 * hot) / n : 0, meanExcess: n ? ex / n : 0,
    kw: row.fans.reduce((a, f) => a + f.kw, 0), ach: row.ach, tOut: row.tOut,
  };
}

/** Smoothly animated number. */
function Num({ v, d = 1, suffix = "" }: { v: number | undefined; d?: number; suffix?: string }) {
  const [shown, setShown] = useState(v ?? 0);
  const cur = useRef(v ?? 0);
  useEffect(() => {
    if (v === undefined || !Number.isFinite(v)) return;
    let raf = 0;
    const tick = () => {
      const n = cur.current + (v - cur.current) * 0.14;
      cur.current = Math.abs(n - v) < 10 ** -(d + 1) ? v : n;
      setShown(cur.current);
      if (cur.current !== v) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [v, d]);
  if (v === undefined || !Number.isFinite(v)) return <>—</>;
  return <>{shown.toFixed(d)}{suffix}</>;
}

// ------------------------------------------------------------------ 3D objects for recommendations

function RoofFan({ x, z, size, y, state }: { x: number; z: number; size: number; y: number; state: "proposed" | "on" | "off" }) {
  const ring = useRef<import("three").Mesh>(null);
  const blade = useRef<import("three").Group>(null);
  const r = Math.max(0.6, size * 0.45);
  const col = state === "on" ? "#38d3e2" : state === "proposed" ? "#ffb347" : "#8a96a3";
  useFrameSafe((t, dt) => {
    if (ring.current) { const k = 1 + 0.18 * Math.sin(t * 4); ring.current.scale.set(k, k, 1); }
    if (blade.current && state === "on") blade.current.rotation.y += dt * 9;
  });
  return (
    <group position={[x, 0, z]}>
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.07, 0]} renderOrder={6}>
        <ringGeometry args={[r * 1.1, r * 1.45, 40]} />
        <meshBasicMaterial color={col} transparent opacity={0.9} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh position={[0, y / 2, 0]}>
        <cylinderGeometry args={[0.04, 0.04, y, 6]} />
        <meshBasicMaterial color={col} transparent opacity={0.5} toneMapped={false} />
      </mesh>
      <group position={[0, y, 0]}>
        <mesh>
          <cylinderGeometry args={[r, r, 0.7, 24, 1, true]} />
          <meshStandardMaterial color={col} metalness={0.5} roughness={0.35} transparent opacity={state === "proposed" ? 0.75 : 1} side={2} emissive={col} emissiveIntensity={0.25} />
        </mesh>
        <mesh position={[0, 0.65, 0]}>
          <coneGeometry args={[r * 1.25, 0.6, 24]} />
          <meshStandardMaterial color="#d7dde2" metalness={0.6} roughness={0.3} transparent opacity={state === "proposed" ? 0.8 : 1} />
        </mesh>
        <group ref={blade}>
          {[0, 1, 2, 3].map((i) => (
            <mesh key={i} rotation={[0, (i * Math.PI) / 2, 0]} position={[0, 0.05, 0]}>
              <boxGeometry args={[r * 1.7, 0.04, r * 0.32]} />
              <meshStandardMaterial color="#2b3640" />
            </mesh>
          ))}
        </group>
      </group>
    </group>
  );
}

function Louvre({ cells, NX, NY, ox, oz, open }: { cells: number[]; NX: number; NY: number; ox: number; oz: number; open: boolean }) {
  const cols = useMemo(() => {
    const m = new Map<string, { i: number; k: number; top: number }>();
    for (const q of cells) {
      const i = q % NX, j = Math.floor(q / NX) % NY, k = Math.floor(q / (NX * NY));
      const key = `${i},${k}`;
      const e = m.get(key);
      if (!e) m.set(key, { i, k, top: j + 1 }); else e.top = Math.max(e.top, j + 1);
    }
    return [...m.values()];
  }, [cells, NX, NY]);
  return (
    <group>
      {cols.map((c) => (
        <mesh key={`${c.i},${c.k}`} position={[ox + c.i + 0.5, c.top / 2, oz + c.k + 0.5]}>
          <boxGeometry args={[0.96, c.top, 0.96]} />
          <meshStandardMaterial color={open ? "#3ddc97" : "#ffb347"} transparent opacity={open ? 0.55 : 0.4} emissive={open ? "#3ddc97" : "#ffb347"} emissiveIntensity={0.35} />
        </mesh>
      ))}
    </group>
  );
}

// useFrame only exists inside <Canvas>; these objects are always rendered as Canvas children.
import { useFrame } from "@react-three/fiber";
function useFrameSafe(fn: (t: number, dt: number) => void) {
  useFrame(({ clock }, dt) => fn(clock.elapsedTime, dt));
}

// ------------------------------------------------------------------ twin (steps 2–5)

function Twin({ b, onPlan, onRestart }: { b: BuildArgs; onPlan: () => void; onRestart: () => void }) {
  const ex = b.ex, geo = ex.geometry;
  const roomName = useCallback((id: string) => b.names[id] ?? ex.labels.rooms[id]?.name ?? id, [b.names, ex]);
  const roomKind = useCallback((id: string) => ex.labels.rooms[id]?.kind ?? "production", [ex]);
  const eqLab = useCallback((id: string): EqLabel => b.eq[id] ?? ex.labels.equipment[id] ?? { label: id, category: "machine", heat: "low", real: true }, [b.eq, ex]);
  const mpp = b.widthM / geo.building_bbox_px[2];
  const plantName = ex.sample?.name ?? b.fileName.replace(/\.[a-z0-9]+$/i, "");

  const built = useMemo(() => {
    try {
      return { spec: buildPlantSpec(toPlantInput(ex, { widthM: b.widthM, ceiling: b.ceiling, name: plantName, roomName, roomKind, eq: eqLab, excluded: b.excluded, weather: { label: DAY.label, T: DAY.T, SW: DAY.SW, wGkg: DAY.wGkg } })), err: null };
    } catch (e) { return { spec: null, err: e instanceof Error ? e.message : String(e) }; }
  }, [ex, b, plantName, roomName, roomKind, eqLab]);
  const spec = built.spec;

  if (!spec) {
    return (
      <div className="st-pick"><main className="st-pick-in">
        <p className="st-eyebrow">Could not build the plant</p>
        <h1>{built.err}</h1>
        <div className="st-actions"><button className="st-primary" onClick={onPlan}>← Back to the plan</button><button className="st-ghost" onClick={onRestart}>Start over</button></div>
      </main></div>
    );
  }
  return <TwinRun spec={spec} b={b} mpp={mpp} plantName={plantName} roomName={roomName} roomKind={roomKind} eqLab={eqLab} onPlan={onPlan} onRestart={onRestart} />;
}

function TwinRun({ spec, b, mpp, plantName, roomName, roomKind, eqLab, onPlan, onRestart }: {
  spec: PlantSpec; b: BuildArgs; mpp: number; plantName: string;
  roomName: (id: string) => string; roomKind: (id: string) => string; eqLab: (id: string) => EqLabel;
  onPlan: () => void; onRestart: () => void;
}) {
  const geo = b.ex.geometry;
  const { origin, recs } = spec.plant;
  const ox = origin.x, oz = origin.z;

  // live simulation of the whole plant
  const cfg = useMemo(() => defaultScenarios(START_HOUR, DAY.tMax)[1], []);
  const initial = useMemo(() => ({
    hour: START_HOUR, tMax: DAY.tMax, shields: false, closed: [...spec.plant.proposedOpenings],
    speeds: Object.fromEntries(spec.fans.map((f) => [f.id, f.proposed ? 0 : 1])),
  }), [spec]);
  const sim = useLiveSim(spec, initial, cfg);
  const { domain } = useMemo(() => buildDomain(spec, true, sim.controls.shields, new Set(sim.controls.closed)), [spec, sim.controls.shields, sim.controls.closed]);
  const row = sim.live?.rows[0] ?? null;
  const snap = sim.live?.snapshots[0] ?? null;
  const simS = sim.stats?.simSeconds ?? 0;

  const workers: Worker[] = useMemo(() => spec.sensors.map((s, idx) => ({ s, idx })).filter(({ s }) => s.role === "worker").map(({ s, idx }, n) => ({
    idx, label: s.label, load: (spec.stations[n]?.work ?? "moderate") as WorkLoad, x: s.x + ox, z: s.z + oz, room: spec.plant.sensorRoom[n] ?? -1,
  })), [spec, ox, oz]);
  const m = useMemo(() => (row && snap ? metricsOf(spec, workers, snap.T, row) : null), [row, snap, spec, workers]);

  const [mode, setMode] = useState<Mode>("building");
  const [settleFrom, setSettleFrom] = useState(0);
  const settled = simS - settleFrom >= SETTLE_S;
  const firstReady = simS >= SETTLE_S;
  const [roof, setRoof] = useState(true);
  const [labels, setLabels] = useState(true);
  const [view, setView] = useState<{ kind: "iso" | "top" | "exterior"; key: number }>({ kind: "exterior", key: 0 });
  const [goal, setGoal] = useState<{ pos: P3; target: P3; key: number } | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const [layers, setLayers] = useState<LayerState>({ slice: "worker", source: "model", particles: true, hotspots: false, zSlice: spec.W / 2 });
  const [chosen, setChosen] = useState<Record<string, boolean>>(() => Object.fromEntries(recs.map((r) => [r.id, true])));
  const [applied, setApplied] = useState(false);
  const [showBefore, setShowBefore] = useState(false);
  const [before, setBefore] = useState<Metrics | null>(null);
  const [report, setReport] = useState(false);

  const span = Math.max(spec.L, spec.W);
  const flyTo = (x: number, z: number, r = 14) => setGoal({ pos: [x + r * 0.35, r * 1.1 + 4, z + r * 0.9], target: [x, 0, z], key: Date.now() });

  const ramp = useCallback((targets: Record<string, number>) => {
    const from = { ...sim.controls.speeds };
    let k = 0;
    const id = setInterval(() => {
      k++;
      const f = Math.min(1, k / 8);
      for (const [fid, to] of Object.entries(targets)) sim.setFan(fid, Math.round(((from[fid] ?? 0) + (to - (from[fid] ?? 0)) * f) * 100) / 100);
      if (f >= 1) clearInterval(id);
    }, 200);
  }, [sim]);

  const applyRecs = (on: boolean) => {
    const t: Record<string, number> = {};
    for (const f of spec.fans) t[f.id] = f.proposed ? 0 : 1;
    let shields = false;
    const openNow = new Set<string>();
    for (const r of recs) {
      if (!on || !chosen[r.id]) continue;
      if (r.kind === "extract") r.fans.forEach((id) => { t[id] = 1; });
      if (r.kind === "vfd") r.fans.forEach((id) => { t[id] = 0.6; });
      if (r.kind === "shield") shields = true;
      r.openings.forEach((id) => openNow.add(id));
    }
    ramp(t);
    if (sim.controls.shields !== shields) sim.setShields(shields);
    for (const id of spec.plant.proposedOpenings) {
      const isOpen = !sim.controls.closed.includes(id);
      if (openNow.has(id) !== isOpen) sim.setOpening(id, openNow.has(id));
    }
    setSettleFrom(simS);
  };

  const goMode = (md: Mode) => {
    setMode(md);
    setFocus(null);
    if (md === "building") setView({ kind: "exterior", key: Date.now() });
    else setView({ kind: "iso", key: Date.now() });
  };

  const setHour = (h: number) => { sim.setHour(h); setSettleFrom(simS); };

  // markers: worker heat stress at each workstation
  const markers: SceneMarker[] = useMemo(() => {
    if (!m || mode === "building") return [];
    return workers.map((w, i) => ({
      id: `w${i}`, x: w.x, z: w.z, color: m.sched[i].color, title: w.label.length > 22 ? w.label.slice(0, 21) + "…" : w.label,
      value: `${m.wbgt[i].toFixed(1)}°C`, note: m.sched[i].short, pulse: m.sched[i].level >= 4, scale: Math.max(1.4, span / 40), lift: (i % 3) * 1.4,
    }));
  }, [m, workers, mode, span]);

  const hotRooms = m ? [...m.rooms].filter((r) => r.cells > 0).sort((a, c) => c.excess - a.excess) : [];
  const unsafe = m ? m.sched.filter((s) => s.level >= 3).length : 0;
  const stepAt = report ? 4 : mode === "building" ? 1 : mode === "airflow" ? 2 : 3;
  const fanState = (id: string): "proposed" | "on" | "off" => ((sim.controls.speeds[id] ?? 0) > 0.05 ? "on" : applied ? "off" : "proposed");
  const recCost = recs.filter((r) => chosen[r.id]).reduce((a, r) => [a[0] + r.costK[0], a[1] + r.costK[1]], [0, 0]);

  // sensing pilot overlay (report step)
  const sensingOpen = useProjectStore((s) => s.sensingPanel);
  const setSensingOpen = useProjectStore((s) => s.setSensingPanel);
  useSensingPolling(sensingOpen);
  useEffect(() => () => setSensingOpen(false), [setSensingOpen]);

  const area = spec.plant.rooms.reduce((a, r) => a + r.area, 0);
  const nEq = geo.equipment.filter((e) => eqLab(e.id).real && !b.excluded.includes(e.room)).length;

  return (
    <div className="st-root pt-root">
      <div className={`st-stage with-panel pt-stage ${mode}`}>
        <PlantView geo={geo} mpp={mpp} ceiling={b.ceiling} roomName={roomName} roomKind={roomKind} eq={eqLab} excluded={b.excluded}
          selected={focus ? [focus] : []} onSelect={(id) => setFocus(focus === id ? null : id)}
          walls={mode === "building" ? "full" : "cutaway"} roof={mode === "building" && roof} bare muted={mode !== "building"}
          view={view} goal={goal} showLabels={labels} showPeople={mode === "building"}>
          {mode !== "building" && sim.live && (
            <group position={[ox, 0, oz]}>
              <FieldLayers spec={spec} live={sim.live} minute={0} layers={layers} hotspotExcess={2} solid={domain.solid} cellType={domain.cellType} />
            </group>
          )}
          {mode !== "building" && markers.map((mk) => <Marker key={mk.id} m={mk} />)}
          {mode === "recs" && spec.fans.filter((f) => f.proposed).map((f) => {
            const rec = recs.find((r) => r.fans.includes(f.id));
            if (rec && !chosen[rec.id]) return null;
            return <RoofFan key={f.id} x={ox + (f.a0 + f.a1) / 2} z={oz + (f.b0 + f.b1) / 2} size={f.a1 - f.a0} y={b.ceiling} state={fanState(f.id)} />;
          })}
          {mode === "recs" && spec.openings.filter((o) => spec.plant.proposedOpenings.includes(o.id)).map((o) => {
            const rec = recs.find((r) => r.openings.includes(o.id));
            if (rec && !chosen[rec.id]) return null;
            return <Louvre key={o.id} cells={o.cells ?? []} NX={spec.L} NY={spec.H} ox={ox} oz={oz} open={!sim.controls.closed.includes(o.id)} />;
          })}
        </PlantView>
      </div>

      <header className="st-top">
        <button className="st-brand" onClick={onRestart}><i />VentTwin</button>
        <Steps at={stepAt} />
        <button className="st-eng" onClick={onPlan}>← Edit the plan</button>
      </header>

      <nav className="pt-modes" aria-label="View">
        <button className={mode === "building" ? "on" : ""} onClick={() => goMode("building")}><span>2</span>3D twin</button>
        <button className={mode === "airflow" ? "on" : ""} onClick={() => goMode("airflow")}><span>3</span>Airflow &amp; heat</button>
        <button className={mode === "recs" ? "on" : ""} onClick={() => { if (m && !before) setBefore(m); goMode("recs"); }} disabled={!firstReady}><span>4</span>Fixes</button>
        <button onClick={() => setReport(true)} disabled={!firstReady || !m}><span>5</span>Report</button>
      </nav>

      <div className="pt-views">
        {mode === "building" && <button onClick={() => setView({ kind: "exterior", key: Date.now() })}>Outside</button>}
        <button onClick={() => setView({ kind: "iso", key: Date.now() })}>3D</button>
        <button onClick={() => setView({ kind: "top", key: Date.now() })}>Top</button>
        {mode === "building" && <button className={roof ? "on" : ""} onClick={() => setRoof(!roof)}>Roof</button>}
        <button className={labels ? "on" : ""} onClick={() => setLabels(!labels)}>Labels</button>
      </div>

      {mode !== "building" && (
        <div className="st-legend pt-legend">
          <span>{layers.slice === "ceiling" ? "Air under the roof" : "Air at 1.5 m"} vs outdoor</span>
          <div className="st-legend-bar" style={{ background: `linear-gradient(90deg, ${LEGEND_STOPS.map((v) => { const [r, g, bl] = excessColor(v); return `rgb(${r},${g},${bl}) ${((v - EXCESS_MIN) / (EXCESS_MAX - EXCESS_MIN)) * 100}%`; }).join(",")})` }} />
          <div className="st-legend-ticks"><span>cooler</span><span>same</span><span>+4 °C</span><span>+11 °C</span></div>
          <div className="st-legend-key">{SCHEDULE_COLORS.map((c, i) => <i key={c} style={{ background: c }} title={["continuous", "45/15", "30/30", "15/45", "stop"][i]} />)}<span>workstation: safe → stop work</span></div>
        </div>
      )}

      {/* simulation progress — visible until the first 30 simulated minutes are done */}
      {!firstReady && (
        <div className="pt-progress">
          <i className="up-spin" />
          <div>
            <b>Simulating heat &amp; airflow across the whole plant</b>
            <span>{spec.L}×{spec.W}×{spec.H} m grid · {hh(sim.controls.hour)}, {DAY.label.replace("Coimbatore · ", "")} · {Math.min(30, simS / 60).toFixed(0)} of 30 simulated minutes{sim.stats ? ` · ${sim.stats.simMinPerSec.toFixed(1)}× real time` : ""}</span>
            <div className="st-bar"><i style={{ width: `${Math.min(100, (simS / SETTLE_S) * 100)}%` }} /></div>
          </div>
        </div>
      )}

      {/* ---------------- panel: 3D twin */}
      {mode === "building" && (
        <aside className="st-panel pt-panel">
          <p className="st-eyebrow">3D twin · {plantName}</p>
          <h2 className="st-verdict">Your plant, rebuilt from the drawing.</h2>
          <div className="st-kpis">
            <div><b>{spec.plant.rooms.length}</b><span>rooms traced</span></div>
            <div><b>{Math.round(area).toLocaleString("en-IN")}</b><span>m² of floor</span></div>
            <div><b>{nEq}</b><span>machines &amp; fittings</span></div>
          </div>
          <p className="st-fine">{(b.widthM).toFixed(1)} × {(geo.building_bbox_px[3] * mpp).toFixed(1)} m · {b.ceiling} m to the roof · {spec.openings.filter((o) => !spec.plant.proposedOpenings.includes(o.id)).length} doors to outside · {spec.sources.length} heat sources. Drag to orbit, scroll to zoom, click a room.</p>
          <ul className="pt-rooms">
            {[...spec.plant.rooms].sort((a, c) => c.area - a.area).map((r) => (
              <li key={r.id}><button className={focus === r.id ? "on" : ""} onClick={() => setFocus(focus === r.id ? null : r.id)}>
                <span>{r.name}</span><small>{Math.round(r.area)} m² · {r.kind}</small>
              </button></li>
            ))}
          </ul>
          <div className="st-actions">
            <button className="st-primary" onClick={() => goMode("airflow")}>See airflow &amp; heat →</button>
          </div>
          <p className="st-fine">Geometry from OpenCV on your drawing; equipment drawn as generic models of the labelled type. {b.ex.ai.used ? "Names from AI — check them." : b.ex.sample ? "Sample: names prepared in advance." : "AI was unavailable — names are as you entered them."}</p>
        </aside>
      )}

      {/* ---------------- panel: airflow & heat */}
      {mode === "airflow" && (
        <aside className="st-panel pt-panel">
          <p className="st-eyebrow">Airflow &amp; heat · {hh(sim.controls.hour)} · outdoor {m ? m.tOut.toFixed(1) : "—"} °C</p>
          {!m ? <h2 className="st-verdict">Starting the simulation…</h2> : (
            <>
              <h2 className="st-verdict">
                {unsafe > 0 ? <>{unsafe} of {workers.length} workstations need long rest breaks or must stop.</>
                  : <>Hottest room: {hotRooms[0]?.name} at +{hotRooms[0]?.excess.toFixed(1)} °C over outdoor.</>}
              </h2>
              <div className="st-kpis">
                <div><b><Num v={m.capacity ? (100 * m.productive) / m.capacity : 0} d={0} suffix="%" /></b><span>of each hour can be safely worked</span></div>
                <div><b><Num v={m.hottest} suffix="°" /></b><span>hottest WBGT · {workers[m.hottestAt]?.label}</span></div>
                <div><b><Num v={m.hotFloor} d={0} suffix="%" /></b><span>of the floor ≥ 2 °C above outdoor</span></div>
              </div>
              {!settled && <p className="st-settle">Air is settling after the change… {((simS - settleFrom) / 60).toFixed(0)} of 30 simulated minutes</p>}
              <p className="pt-h">Rooms, hottest first</p>
              <RoomBars rooms={hotRooms} onPick={(id) => setFocus(id)} focus={focus} />
              <p className="pt-h">Workstations</p>
              <WorkerList workers={workers} m={m} onFly={(w) => flyTo(w.x, w.z, 10)} />
              <div className="pt-layers">
                <button className={layers.slice === "worker" ? "on" : ""} onClick={() => setLayers({ ...layers, slice: "worker" })}>Heat at 1.5 m</button>
                <button className={layers.slice === "ceiling" ? "on" : ""} onClick={() => setLayers({ ...layers, slice: "ceiling" })}>Under the roof</button>
                <button className={layers.particles ? "on" : ""} onClick={() => setLayers({ ...layers, particles: !layers.particles })}>Moving air</button>
                <button className={layers.hotspots ? "on" : ""} onClick={() => setLayers({ ...layers, hotspots: !layers.hotspots })}>Hotspots</button>
              </div>
              <label className="st-slider">
                <span>Time of day <b>{hh(sim.controls.hour)}</b> · real weather, {DAY.label.replace("Coimbatore · ", "Coimbatore, ")}{!settled && <em> · updating…</em>}</span>
                <input type="range" min={6} max={18} step={1} value={sim.controls.hour} onChange={(e) => setHour(Number(e.target.value))} />
              </label>
              <div className="st-actions">
                <button className="st-primary" disabled={!firstReady} onClick={() => { setBefore(m); goMode("recs"); }}>See the fixes →</button>
              </div>
              <p className="st-fine">3D buoyant airflow + heat on a 1 m grid, real ERA5 weather. Heat loads are typical for each equipment type. Model estimate — not a measurement and not CFD.</p>
            </>
          )}
        </aside>
      )}

      {/* ---------------- panel: recommendations */}
      {mode === "recs" && m && (
        <aside className="st-panel pt-panel">
          <p className="st-eyebrow">Fixes · {recs.length} recommendation{recs.length === 1 ? "" : "s"} · {hh(sim.controls.hour)}</p>
          <h2 className="st-verdict">{applied ? (showBefore ? "Showing the plant as it is today." : "With the fixes — watch the heat drain out.") : "VentTwin proposes:"}</h2>
          {recs.length === 0 && <p className="st-fine">No room carries enough machine heat for a targeted fix. Ventilation is driven by the doors and the roof.</p>}
          <div className="st-fixes">
            {recs.map((r) => (
              <label key={r.id} className={`st-fix ${chosen[r.id] ? "on" : ""}`}>
                <input type="checkbox" checked={!!chosen[r.id]} disabled={applied} onChange={(e) => setChosen({ ...chosen, [r.id]: e.target.checked })} />
                <span>
                  <b>{r.title}</b><small>{r.why}</small><em>{r.cost} · indicative</em>
                  {r.at && <button type="button" className="pt-show" onClick={(e) => { e.preventDefault(); flyTo(r.at![0], r.at![1], 16); }}>show in 3D</button>}
                </span>
              </label>
            ))}
          </div>
          {!applied ? (
            <div className="st-actions">
              <button className="st-primary" disabled={!recs.some((r) => chosen[r.id]) || !settled} onClick={() => { setBefore(m); setApplied(true); setShowBefore(false); applyRecs(true); }}>
                {settled ? "Apply the fixes in the model" : "Waiting for the air to settle…"}
              </button>
            </div>
          ) : before && (
            <>
              <div className="st-toggle" role="group" aria-label="Compare">
                <button className={showBefore ? "on" : ""} onClick={() => { if (!showBefore) { setShowBefore(true); applyRecs(false); } }}>Before</button>
                <button className={!showBefore ? "on" : ""} onClick={() => { if (showBefore) { setShowBefore(false); applyRecs(true); } }}>With fixes</button>
              </div>
              <div className="st-compare">
                <Compare label="Safe working time" unit="%" d={0} a={(100 * before.productive) / Math.max(1, before.capacity)} b={(100 * m.productive) / Math.max(1, m.capacity)} higher />
                <Compare label="Hottest workstation WBGT" unit="°C" a={before.hottest} b={m.hottest} />
                <Compare label="Floor ≥ 2 °C over outdoor" unit="%" d={0} a={before.hotFloor} b={m.hotFloor} />
                <Compare label="Fan power" unit=" kW" d={1} a={before.kw} b={m.kw} neutral />
              </div>
              <p className="st-settle">{settled ? "Settled — 30 simulated minutes since the change." : `Air is settling… ${((simS - settleFrom) / 60).toFixed(0)} of 30 simulated minutes`}</p>
              <p className="pt-h">Rooms — before → now</p>
              <RoomBars rooms={hotRooms} before={before} onPick={(id) => setFocus(id)} focus={focus} />
              <div className="st-actions">
                <button className="st-primary" disabled={!settled || showBefore} onClick={() => setReport(true)}>See the report →</button>
                <button className="st-ghost" onClick={() => { setApplied(false); setShowBefore(false); applyRecs(false); }}>Change the fixes</button>
              </div>
            </>
          )}
          <p className="st-fine">Selected fixes ≈ ₹{recCost[0].toLocaleString("en-IN")}k–{recCost[1].toLocaleString("en-IN")}k, indicative. Fans are sized to hold a ~4 °C rise against each room&apos;s heat load; a site survey confirms positions before anything is bought.</p>
        </aside>
      )}

      {report && m && (
        <Report plantName={plantName} b={b} spec={spec} workers={workers} before={before} after={m} applied={applied && !showBefore}
          recs={recs.filter((r) => chosen[r.id])} cost={recCost} hour={sim.controls.hour}
          onClose={() => setReport(false)} onRestart={onRestart} onSensors={() => setSensingOpen(true)} />
      )}
      {sensingOpen && <SensingPanel />}
    </div>
  );
}

function RoomBars({ rooms, before, onPick, focus }: { rooms: Metrics["rooms"]; before?: Metrics | null; onPick: (id: string) => void; focus: string | null }) {
  const max = Math.max(4, ...rooms.map((r) => r.excess), ...(before?.rooms.map((r) => r.excess) ?? []));
  return (
    <ul className="pt-bars">
      {rooms.slice(0, 9).map((r) => {
        const b0 = before?.rooms.find((x) => x.id === r.id);
        const [cr, cg, cb] = excessColor(r.excess);
        return (
          <li key={r.id}><button className={focus === r.id ? "on" : ""} onClick={() => onPick(r.id)}>
            <span className="n">{r.name}</span>
            <span className="v">{b0 ? <s>+{b0.excess.toFixed(1)}</s> : null} +{r.excess.toFixed(1)} °C</span>
            <span className="bar">
              {b0 && <i className="was" style={{ width: `${Math.max(2, (100 * b0.excess) / max)}%` }} />}
              <i style={{ width: `${Math.max(2, (100 * r.excess) / max)}%`, background: `rgb(${cr},${cg},${cb})` }} />
            </span>
          </button></li>
        );
      })}
    </ul>
  );
}

function WorkerList({ workers, m, before, onFly }: { workers: Worker[]; m: Metrics; before?: Metrics | null; onFly: (w: Worker) => void }) {
  return (
    <ul className="st-workers">
      {workers.map((w, i) => (
        <li key={w.idx}>
          <button onClick={() => onFly(w)} title="Fly the camera here">
            <i style={{ background: m.sched[i].color }} />
            <span className="n">{w.label}<small>{w.load} work</small></span>
            <span className="v">{before ? <><s>{before.wbgt[i].toFixed(1)}</s> → </> : null}{m.wbgt[i].toFixed(1)}°</span>
            <span className="s" style={{ color: m.sched[i].color }}>{m.sched[i].short}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function Compare({ label, a, b, unit, d = 1, higher = false, neutral = false }: { label: string; a: number; b: number; unit: string; d?: number; higher?: boolean; neutral?: boolean }) {
  const diff = b - a;
  const good = neutral ? null : higher ? diff > 0.05 : diff < -0.05;
  return (
    <div className="st-cmp">
      <span>{label}</span>
      <div><s>{a.toFixed(d)}{unit}</s><b><Num v={b} d={d} suffix={unit} /></b>
        <em className={good === null ? "" : good ? "good" : Math.abs(diff) > 0.05 ? "bad" : ""}>{diff >= 0 ? "+" : "−"}{Math.abs(diff).toFixed(d)}</em></div>
    </div>
  );
}

// ------------------------------------------------------------------ step 5: report

function Report({ plantName, b, spec, workers, before, after, applied, recs, cost, hour, onClose, onRestart, onSensors }: {
  plantName: string; b: BuildArgs; spec: PlantSpec; workers: Worker[]; before: Metrics | null; after: Metrics; applied: boolean;
  recs: Rec[]; cost: [number, number]; hour: number; onClose: () => void; onRestart: () => void; onSensors: () => void;
}) {
  const base = before ?? after;
  const fixed = applied && before ? after : null;
  const gained = fixed ? fixed.productive - base.productive : 0;
  const [sensingUp, setSensingUp] = useState<boolean | null>(null);
  useEffect(() => {
    fetch("http://127.0.0.1:8020/api/health").then((r) => setSensingUp(r.ok)).catch(() => setSensingUp(false));
  }, []);
  void API_BASE;
  return (
    <div className="st-report-wrap pt-report">
      <article className="st-report">
        <header>
          <p className="st-eyebrow">VentTwin plant report · model estimate</p>
          <h1>{plantName}</h1>
          <p>{b.widthM.toFixed(1)} m wide · {spec.plant.rooms.length} rooms · {b.ceiling} m to the roof · {hh(hour)} on {DAY.label.replace("Coimbatore · ", "")} (real ERA5 weather, Coimbatore) · outdoor {after.tOut.toFixed(1)} °C</p>
        </header>
        <section className="st-r-hero">
          {fixed ? (
            <>
              <div><b>{gained >= 0 ? "+" : ""}{gained}</b><span>safe working minutes per hour across {workers.length} workstations{gained > 0 ? ` ≈ ${((gained / 60) * 8).toFixed(1)} worker-hours per 8 h shift` : ""}</span></div>
              <div><b>{(fixed.hottest - base.hottest).toFixed(1)}°C</b><span>at the hottest workstation (WBGT {base.hottest.toFixed(1)} → {fixed.hottest.toFixed(1)})</span></div>
              <div><b>{base.hotFloor.toFixed(0)}% → {fixed.hotFloor.toFixed(0)}%</b><span>of the floor ≥ 2 °C above outdoor</span></div>
            </>
          ) : (
            <>
              <div><b>{base.capacity ? Math.round((100 * base.productive) / base.capacity) : 0}%</b><span>of each hour can be safely worked today</span></div>
              <div><b>{base.hottest.toFixed(1)}°C</b><span>hottest workstation WBGT ({workers[base.hottestAt]?.label})</span></div>
              <div><b>{base.hotFloor.toFixed(0)}%</b><span>of the floor ≥ 2 °C above outdoor</span></div>
            </>
          )}
        </section>
        <section>
          <h2>Rooms</h2>
          <table>
            <thead><tr><th>Room</th><th>Area</th><th>Air at 1.5 m vs outdoor{fixed ? " — today" : ""}</th>{fixed && <th>With fixes</th>}<th>Floor ≥ 2 °C hotter{fixed ? " — today → fixed" : ""}</th></tr></thead>
            <tbody>{[...base.rooms].filter((r) => r.cells > 0).sort((a, c) => c.excess - a.excess).map((r) => {
              const f = fixed?.rooms.find((x) => x.id === r.id);
              return <tr key={r.id}><td>{r.name}</td><td>{Math.round(r.area)} m²</td><td>+{r.excess.toFixed(1)} °C</td>{fixed && <td>+{f?.excess.toFixed(1)} °C</td>}<td>{r.hotPct.toFixed(0)}%{f ? ` → ${f.hotPct.toFixed(0)}%` : ""}</td></tr>;
            })}</tbody>
          </table>
        </section>
        <section>
          <h2>Workstations</h2>
          <table>
            <thead><tr><th>Workstation</th><th>Work</th><th>WBGT{fixed ? " today" : ""}</th><th>Safe schedule</th>{fixed && <><th>WBGT with fixes</th><th>Safe schedule</th></>}</tr></thead>
            <tbody>{workers.map((w, i) => (
              <tr key={w.idx}><td>{w.label}</td><td>{w.load}</td><td>{base.wbgt[i].toFixed(1)} °C</td><td style={{ color: base.sched[i].color }}>{base.sched[i].short}</td>
                {fixed && <><td>{fixed.wbgt[i].toFixed(1)} °C</td><td style={{ color: fixed.sched[i].color }}>{fixed.sched[i].short}</td></>}</tr>
            ))}</tbody>
          </table>
        </section>
        <section>
          <h2>Recommended fixes {fixed ? "(tested in the model)" : "(not yet applied)"}</h2>
          <ul>{recs.map((r) => <li key={r.id}><b>{r.title}</b> — {r.why} <em>{r.cost}, indicative.</em></li>)}</ul>
          {recs.length > 0 && <p><b>Total ≈ ₹{cost[0].toLocaleString("en-IN")}k–{cost[1].toLocaleString("en-IN")}k</b>, indicative, before a site survey.</p>}
        </section>
        <section className="st-r-two">
          <div>
            <h2>Next: prove it on site</h2>
            <ol>
              <li>Put 8–12 ESP32 sensor nodes where this model shows the heat (≈ ₹40–60k kit).</li>
              <li>Log 1–2 weeks as the plant runs today: the hotspot rule finds the persistent hot zones.</li>
              <li>Fit the existing fans with temperature-triggered control; mandatory extract stays on in every occupied shift.</li>
              <li>Compare matched shifts, indoor minus outdoor. Count an energy saving only if no workstation got hotter.</li>
            </ol>
            <div className="st-actions pt-noprint">
              <button className="st-primary" onClick={onSensors} disabled={sensingUp === false}>Open the live sensor pilot</button>
            </div>
            {sensingUp === false && <p className="st-fine pt-noprint">The sensing testbed is not running (start it with <code>npm start</code> in <code>sensing/</code>).</p>}
          </div>
          <div>
            <h2>How to read this</h2>
            <p>Every number is from VentTwin&apos;s 3D heat-and-airflow model of the traced plant, not a measurement. Heat loads are typical for each equipment type; fan sizes come from the advisor. Work/rest schedules follow ACGIH heat-stress screening limits for acclimatised workers; the plant&apos;s safety officer sets the real schedule with a WBGT meter.</p>
            {spec.plant.notes.slice(0, 3).map((n) => <p key={n} className="st-fine">{n}</p>)}
          </div>
        </section>
        <footer className="st-r-actions pt-noprint">
          <button className="st-primary" onClick={() => window.print()}>Print / save as PDF</button>
          <button className="st-ghost" onClick={onClose}>← Back to the 3D twin</button>
          <button className="st-ghost" onClick={onRestart}>Check another plant</button>
        </footer>
      </article>
    </div>
  );
}
