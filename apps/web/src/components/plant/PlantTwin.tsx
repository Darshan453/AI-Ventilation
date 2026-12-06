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
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { animate, stagger } from "animejs";
import gsap from "gsap";
import { BlueprintMap, IntroCaption, Letterbox } from "./CinemaUI";
import { AirflowFX, type AirLayers } from "./AirflowFX";
import { PlantView } from "@/components/studio/PlantView";
import { UploadPlan, type BuildArgs } from "@/components/studio/UploadPlan";
import { DAY } from "@/components/studio/factories";
import { FieldLayers, LEGEND_STOPS, EXCESS_MAX, EXCESS_MIN, excessColor, type LayerState } from "@/components/thermal/FieldLayers";
import { Marker, type SceneMarker } from "@/components/thermal/ThermalScene";
import { buildPlantSpec, roomHeat, type PlantSpec, type Rec } from "@/lib/thermal/fromPlant";
import type { Fan } from "@/lib/thermal/types";
import { toPlantInput, type EqLabel, type Extraction } from "@/lib/thermal/fromExtraction";
import { defaultScenarios } from "@/lib/thermal/pilot";
import { buildDomain } from "@/lib/thermal/run";
import { useLiveSim } from "@/lib/thermal/useLiveSim";
import { schedule, SCHEDULE_COLORS, type Schedule, type WorkLoad } from "@/lib/thermal/workrest";
import { useProjectStore } from "@/lib/store";
import { useSensingPolling } from "@/lib/sensing";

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

  useEffect(() => {
    if (stage !== "start" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const a = animate(".pt-cards .st-card", { opacity: [0, 1], translateY: [30, 0], scale: [0.97, 1], duration: 700, ease: "out(4)", delay: stagger(110, { start: 120 }) });
    const h = gsap.fromTo(".pt-hero-h .w > span", { yPercent: 115, rotate: 4, opacity: 0 }, { yPercent: 0, rotate: 0, opacity: 1, duration: 1.1, ease: "expo.out", stagger: 0.055 });
    const e = gsap.fromTo(".st-pick-in .st-eyebrow, .st-pick-in .st-lede", { y: 18, opacity: 0, filter: "blur(6px)" }, { y: 0, opacity: 1, filter: "blur(0px)", duration: 0.9, ease: "power3.out", stagger: 0.12, delay: 0.15 });
    const b2 = animate(".pt-how li", { opacity: [0, 1], translateX: [-14, 0], duration: 500, ease: "out(3)", delay: stagger(70, { start: 420 }) });
    return () => { a.revert(); b2.revert(); h.revert(); e.revert(); };
  }, [stage]);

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
            <h1 className="pt-hero-h">{"Turn a floor plan into a live 3D ventilation twin.".split(" ").map((w, i) => <span key={i} className="w"><span>{w}</span> </span>)}</h1>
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

function Steps({ at, onPick, enabled }: { at: number; onPick?: (i: number) => void; enabled?: boolean[] }) {
  const labels = ["Plan", "3D twin", "Airflow & heat", "Fixes", "Report"];
  return (
    <ol className="st-steps pt-steps">
      {labels.map((l, i) => {
        const can = !!onPick && (enabled?.[i] ?? true) && i !== at;
        return (
          <li key={l} className={`${i < at ? "done" : i === at ? "on" : ""}${can ? " can" : ""}`}>
            {onPick ? <button disabled={!can} onClick={() => onPick(i)}><span>{i + 1}</span>{l}</button> : <><span>{i + 1}</span>{l}</>}
          </li>
        );
      })}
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

function RoofFan({ x, z, size, y, state, user = false, selected = false, onPick }: { x: number; z: number; size: number; y: number; state: "proposed" | "on" | "off"; user?: boolean; selected?: boolean; onPick?: () => void }) {
  const ring = useRef<import("three").Mesh>(null);
  const blade = useRef<import("three").Group>(null);
  const r = Math.max(0.6, size * 0.45);
  const col = selected ? "#ffffff" : user ? "#b18cff" : state === "on" ? "#38d3e2" : state === "proposed" ? "#ffb347" : "#8a96a3";
  useFrameSafe((t, dt) => {
    if (ring.current) { const k = 1 + 0.18 * Math.sin(t * 4); ring.current.scale.set(k, k, 1); }
    if (blade.current && state === "on") blade.current.rotation.y += dt * 9;
  });
  return (
    <group position={[x, 0, z]} onClick={onPick ? (e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); onPick(); } : undefined}
      onPointerOver={onPick ? () => { document.body.style.cursor = "pointer"; } : undefined} onPointerOut={onPick ? () => { document.body.style.cursor = ""; } : undefined}>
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
  const [walk, setWalk] = useState(false);
  // cinematic layer: build-up intro (once per twin), GSAP tour with letterbox + blueprint minimap
  const [introStep, setIntroStep] = useState(0);
  const [tourKey, setTourKey] = useState(0);
  useEffect(() => { const t = setTimeout(() => setIntroStep((x) => Math.max(x, 4)), 9000); return () => clearTimeout(t); }, []);
  const [touring, setTouring] = useState(false);
  const [tourShot, setTourShot] = useState<{ i: number; n: number; fade: "in" | "out"; title: string; sub: string; kind: string } | null>(null);
  // walking in the simulation views: the 1.5 m heat sheet would sit at eye level, so hide it and colour the
  // smoke by temperature instead; restore the previous layers when walking stops
  const saved = useRef<{ slice: LayerState["slice"]; colorBy: AirLayers["colorBy"] } | null>(null);
  useEffect(() => {
    if (walk && mode !== "building") {
      saved.current = { slice: layers.slice, colorBy: air.colorBy };
      setLayers((l) => ({ ...l, slice: "off" }));
      setAir((a) => ({ ...a, trails: true, colorBy: "heat" }));
    } else if (!walk && saved.current) {
      const sv = saved.current; saved.current = null;
      setLayers((l) => ({ ...l, slice: sv.slice }));
      setAir((a) => ({ ...a, colorBy: sv.colorBy }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [walk]);
  const [labels, setLabels] = useState(true);
  const [view, setView] = useState<{ kind: "iso" | "top" | "exterior"; key: number }>({ kind: "exterior", key: 0 });
  const [goal, setGoal] = useState<{ pos: P3; target: P3; key: number } | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const [layers, setLayers] = useState<LayerState>({ slice: "worker", source: "model", particles: false, hotspots: false, zSlice: Math.round(spec.W / 2) });
  const [air, setAir] = useState<AirLayers>({ trails: true, streamlines: true, arrows: false, colorBy: "speed" });
  const [fixTab, setFixTab] = useState<"advisor" | "design">("advisor");
  const [userFans, setUserFans] = useState<Fan[]>([]);
  const [selFan, setSelFan] = useState<string | null>(null);
  const [fanFlow, setFanFlow] = useState(4);
  const [econ, setEcon] = useState<Econ>({ tariff: 8, wage: 300, hours: 16, days: 300 });
  const toast = useToasts();
  // anime.js: panel content staggers in whenever the step or the fixes tab changes
  useEffect(() => {
    const els = document.querySelectorAll(".pt-panel > *");
    if (!els.length || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const an = animate(els, { opacity: [0, 1], translateY: [16, 0], duration: 520, ease: "out(3)", delay: stagger(45) });
    const wipe = gsap.fromTo(".pt-panel", { clipPath: "inset(0 0 100% 0 round 22px)" }, { clipPath: "inset(0 0 0% 0 round 22px)", duration: 0.75, ease: "expo.out", clearProps: "clipPath" });
    return () => { an.revert(); wipe.kill(); };
  }, [mode, fixTab]);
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
    if (touring) { setTouring(false); setTourShot(null); setTourKey(0); }
    setMode(md);
    setFocus(null);
    setLabels(md === "building");
    if (md === "building") setView({ kind: "exterior", key: Date.now() });
    else setView({ kind: "iso", key: Date.now() });
  };

  const setHour = (h: number) => { sim.setHour(h); setSettleFrom(simS); };
  const wasSettled = useRef(true);
  useEffect(() => {
    if (settled && !wasSettled.current && settleFrom > 0) toast("Settled — the numbers now reflect the change");
    wasSettled.current = settled;
  }, [settled, settleFrom, toast]);

  // markers: worker heat stress at each workstation
  const markers: SceneMarker[] = useMemo(() => {
    if (!m || mode === "building") return [];
    return workers.map((w, i) => ({
      id: `w${i}`, x: w.x, z: w.z, color: m.sched[i].color, title: w.label.length > 22 ? w.label.slice(0, 21) + "…" : w.label,
      value: `${m.wbgt[i].toFixed(1)}°C`, note: m.sched[i].short, pulse: m.sched[i].level >= 4, scale: Math.max(1.6, span / 26), lift: (i % 3) * 1.6,
    }));
  }, [m, workers, mode, span]);

  const hotRooms = m ? [...m.rooms].filter((r) => r.cells > 0).sort((a, c) => c.excess - a.excess) : [];
  const unsafe = m ? m.sched.filter((s) => s.level >= 3).length : 0;
  const stepAt = report ? 4 : mode === "building" ? 1 : mode === "airflow" ? 2 : 3;
  // the plant as simulated right now: the advisor's spec plus any fans placed by hand
  const liveSpec = useMemo<PlantSpec>(() => ({ ...spec, fans: [...spec.fans, ...userFans] }), [spec, userFans]);
  const pushFans = (next: Fan[], speeds: Record<string, number>) => {
    setUserFans(next);
    sim.updateSpec({ ...spec, fans: [...spec.fans, ...next] }, speeds);
    setSettleFrom(simS);
  };
  const NXg = spec.L, NYg = spec.H, NZg = spec.W;
  const roofAir = (i: number, k: number) => i >= 0 && k >= 0 && i < NXg && k < NZg && spec.grid!.cellType[i + NXg * (NYg - 1 + NYg * k)] === 0;
  const fanAt = (wx: number, wz: number, flow: number, id: string, label: string): Fan | null => {
    const side = Math.max(1, Math.ceil(Math.sqrt(Math.ceil(flow / 2.5))));
    const gx = Math.floor(wx - ox) - Math.floor(side / 2), gz = Math.floor(wz - oz) - Math.floor(side / 2);
    for (let q = 0; q < side; q++) for (let r = 0; r < side; r++) if (!roofAir(gx + q, gz + r)) return null;
    return { id, label, kind: "exhaust", mount: "roof", side: "roof", a0: gx, a1: gx + side, b0: gz, b1: gz + side, flow, kw: Math.round((0.13 * flow + 0.1) * 100) / 100, retrofit: true };
  };
  const placeOrMove = (wx: number, wz: number) => {
    if (selFan) {
      const f = userFans.find((x) => x.id === selFan);
      if (!f) return;
      const moved = fanAt(wx, wz, f.flow, f.id, f.label);
      if (!moved) { toast("That spot is not under the roof — pick a point inside a room.", "warn"); return; }
      pushFans(userFans.map((x) => (x.id === f.id ? moved : x)), { [f.id]: 1 });
      toast(`${f.label} moved — the air is re-settling`);
      return;
    }
    const n = userFans.length ? Math.max(...userFans.map((f) => Number(f.id.split("-")[1]) || 0)) + 1 : 1;
    const f = fanAt(wx, wz, fanFlow, `user-${n}`, `Your extract fan ${n}`);
    if (!f) { toast("That spot is not under the roof — pick a point inside a room.", "warn"); return; }
    pushFans([...userFans, f], { [f.id]: 1 });
    setSelFan(f.id);
    toast(`${f.label} placed · ${fanFlow} m³/s — watch the air move to it`);
  };
  const resizeSel = (flow: number) => {
    setFanFlow(flow);
    const f = userFans.find((x) => x.id === selFan);
    if (!f) return;
    const next = fanAt(ox + (f.a0 + f.a1) / 2, oz + (f.b0 + f.b1) / 2, flow, f.id, f.label);
    if (next) pushFans(userFans.map((x) => (x.id === f.id ? next : x)), { [f.id]: 1 });
  };
  const deleteSel = () => {
    const f = userFans.find((x) => x.id === selFan);
    if (!f) return;
    pushFans(userFans.filter((x) => x.id !== f.id), {});
    setSelFan(null);
    toast(`${f.label} removed`);
  };
  const ghost = useRef<import("three").Group>(null);

  const fanState = (id: string): "proposed" | "on" | "off" => ((sim.controls.speeds[id] ?? 0) > 0.05 ? "on" : applied ? "off" : "proposed");
  const recCost = recs.filter((r) => chosen[r.id]).reduce<[number, number]>((a, r) => [a[0] + r.costK[0], a[1] + r.costK[1]], [0, 0]);
  const changed = (applied && !showBefore) || userFans.length > 0;
  const capexK: [number, number] = [(applied ? recCost[0] : 0) + userFans.length * 45, (applied ? recCost[1] : 0) + userFans.length * 80];
  const econOut = before && m && changed ? economics(before, m, workers, capexK, econ) : null;

  // sensing pilot overlay (report step)
  const sensingOpen = useProjectStore((s) => s.sensingPanel);
  const setSensingOpen = useProjectStore((s) => s.setSensingPanel);
  useSensingPolling(sensingOpen);
  useEffect(() => () => setSensingOpen(false), [setSensingOpen]);

  // integrated graphics share power with the CPU: the 3D view then slows the simulation a lot
  const [igpu, setIgpu] = useState(false);
  useEffect(() => {
    try {
      const gl = document.createElement("canvas").getContext("webgl2");
      const ext = gl?.getExtension("WEBGL_debug_renderer_info");
      const name = ext && gl ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "";
      setIgpu(/Intel|UHD|Iris|SwiftShader|llvmpipe|Basic Render/i.test(name));
    } catch { /* no WebGL info */ }
  }, []);

  const area = spec.plant.rooms.reduce((a, r) => a + r.area, 0);
  const nEq = geo.equipment.filter((e) => eqLab(e.id).real && !b.excluded.includes(e.room)).length;

  return (
    <div className={`st-root pt-root${touring ? " touring" : ""}${introStep < 4 ? " intro" : ""}`}>
      <div className={`st-stage with-panel pt-stage ${mode}`}>
        <PlantView geo={geo} mpp={mpp} ceiling={b.ceiling} roomName={roomName} roomKind={roomKind} eq={eqLab} excluded={b.excluded}
          selected={focus && !walk ? [focus] : []} onSelect={walk ? undefined : (id) => setFocus(focus === id ? null : id)}
          walls={mode === "building" ? "full" : "cutaway"} roof={mode === "building" && roof} bare muted={mode !== "building"}
          view={view} goal={goal} showLabels={labels && !walk} showPeople={mode === "building"} lite={mode !== "building"} real walk={walk} onWalkExit={() => setWalk(false)}
          drawing={b.ex.drawing} intro onIntro={(st) => { setIntroStep(st); if (st === 3) setTimeout(() => setIntroStep(4), 1900); }}
          tour={tourKey} onTour={(e) => {
            if ("end" in e) { setTouring(false); setTourShot(null); setRoof(true); return; }
            setTourShot({ i: e.i, n: e.n, fade: e.fade, title: e.shot.title, sub: e.shot.sub, kind: e.shot.kind });
          }}>
          {mode !== "building" && sim.live && (
            <group position={[ox, 0, oz]}>
              <FieldLayers spec={spec} live={sim.live} minute={0} layers={layers} hotspotExcess={2} solid={domain.solid} cellType={domain.cellType} />
              <AirflowFX spec={liveSpec} snap={snap} cellType={domain.cellType!} tOut={row?.tOut ?? 30} layers={air} />
            </group>
          )}
          {mode !== "building" && markers.map((mk) => <Marker key={mk.id} m={mk} />)}
          {mode === "recs" && spec.fans.filter((f) => f.proposed).map((f) => {
            const rec = recs.find((r) => r.fans.includes(f.id));
            if (rec && !chosen[rec.id]) return null;
            return <RoofFan key={f.id} x={ox + (f.a0 + f.a1) / 2} z={oz + (f.b0 + f.b1) / 2} size={f.a1 - f.a0} y={b.ceiling} state={fanState(f.id)} />;
          })}
          {mode === "recs" && userFans.map((f) => (
            <RoofFan key={f.id} x={ox + (f.a0 + f.a1) / 2} z={oz + (f.b0 + f.b1) / 2} size={f.a1 - f.a0} y={b.ceiling} state="on" user selected={selFan === f.id}
              onPick={() => { setFixTab("design"); setSelFan(selFan === f.id ? null : f.id); }} />
          ))}
          {mode === "recs" && fixTab === "design" && (
            <>
              <mesh position={[ox + spec.L / 2, 0.09, oz + spec.W / 2]} rotation={[-Math.PI / 2, 0, 0]}
                onClick={(e: ThreeEvent<MouseEvent>) => { if (e.delta > 6) return; e.stopPropagation(); placeOrMove(e.point.x, e.point.z); }}
                onPointerMove={(e: ThreeEvent<PointerEvent>) => { if (ghost.current) { ghost.current.visible = true; ghost.current.position.set(e.point.x, 0, e.point.z); } }}
                onPointerOut={() => { if (ghost.current) ghost.current.visible = false; }}>
                <planeGeometry args={[spec.L, spec.W]} />
                <meshBasicMaterial transparent opacity={0} depthWrite={false} />
              </mesh>
              <group ref={ghost} visible={false}>
                <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.12, 0]}>
                  <ringGeometry args={[0.9, 1.25, 36]} />
                  <meshBasicMaterial color="#b18cff" transparent opacity={0.9} depthWrite={false} toneMapped={false} />
                </mesh>
                <mesh position={[0, b.ceiling / 2, 0]}>
                  <cylinderGeometry args={[0.05, 0.05, b.ceiling, 6]} />
                  <meshBasicMaterial color="#b18cff" transparent opacity={0.6} toneMapped={false} />
                </mesh>
              </group>
            </>
          )}
          {mode === "recs" && spec.openings.filter((o) => spec.plant.proposedOpenings.includes(o.id)).map((o) => {
            const rec = recs.find((r) => r.openings.includes(o.id));
            if (rec && !chosen[rec.id]) return null;
            return <Louvre key={o.id} cells={o.cells ?? []} NX={spec.L} NY={spec.H} ox={ox} oz={oz} open={!sim.controls.closed.includes(o.id)} />;
          })}
        </PlantView>
      </div>

      <BlueprintMap src={b.ex.drawing} mpp={mpp} ox={geo.building_bbox_px[0]} oy={geo.building_bbox_px[1]}
        show={walk || (touring && tourShot?.kind === "interior")} label={touring && tourShot ? tourShot.title : "You are here"} />
      <Letterbox on={touring} shot={tourShot} />
      {introStep < 5 && <IntroCaption step={introStep} lines={[
        "Reading your drawing — walls, rooms, doors",
        `Raising ${spec.plant.rooms.length} rooms from the plan`,
        `Placing ${geo.equipment.filter((e) => eqLab(e.id).real && !b.excluded.includes(e.room)).length} machines & fittings`,
        "Roof on — your 3D twin is ready",
      ]} />}

      <header className="st-top">
        <button className="st-brand" onClick={onRestart}><i />VentTwin</button>
        <Steps at={stepAt} enabled={[true, true, true, firstReady, firstReady && !!m]} onPick={(i) => {
          if (i === 0) { onPlan(); return; }
          setReport(i === 4);
          if (i === 1) goMode("building");
          if (i === 2) goMode("airflow");
          if (i === 3) { if (m && !before) setBefore(m); goMode("recs"); }
        }} />
        <button className="st-eng" onClick={onPlan}>← Edit the plan</button>
      </header>

      <div className="pt-views">
        {mode === "building" && <button onClick={() => { setWalk(false); setView({ kind: "exterior", key: Date.now() }); }}>Outside</button>}
        <button onClick={() => { setWalk(false); setView({ kind: "iso", key: Date.now() }); }}>3D</button>
        <button onClick={() => { setWalk(false); setView({ kind: "top", key: Date.now() }); }}>Top</button>
        {mode === "building" && <button className={roof ? "on" : ""} onClick={() => setRoof(!roof)}>Roof</button>}
        <button className={labels ? "on" : ""} onClick={() => setLabels(!labels)}>Labels</button>
        {mode === "building" && <button className="pt-tour" onClick={() => { setWalk(false); setTouring(true); setTourShot(null); setTourKey(Date.now()); }}>▶ Cinematic tour</button>}
        <button className={walk ? "on pt-walk" : "pt-walk"} onClick={() => { setWalk(!walk); if (!walk) { setRoof(false); toast(mode === "building" ? "Walking inside — WASD or arrows to move, drag to look, Shift to run, Esc to leave" : "Walking inside — the smoke is coloured by temperature: red is hot air, blue is cool"); } }}>{walk ? "Stop walking" : "Walk inside"}</button>
      </div>

      {mode !== "building" && (
        <div className="st-legend pt-legend">
          <span>{layers.slice === "ceiling" ? "Air under the roof" : layers.slice === "vertical" ? "Section through the plant" : layers.slice === "off" ? "Heat map off ·" : "Air at 1.5 m"} vs outdoor</span>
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
            {simS > 120 && (sim.stats?.simMinPerSec ?? 1) < 0.6 && (
              <em className="pt-gpu">
                The simulation is running slowly on this computer.{" "}
                {igpu ? "Your browser is drawing on integrated graphics: set it to the high-performance GPU (Windows: Settings → Display → Graphics → your browser → High performance) and reload. " : ""}
                On a laptop, plug in the charger and close other heavy apps — battery saving throttles the processor.
              </em>
            )}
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
              <LayerControls layers={layers} setLayers={setLayers} air={air} setAir={setAir} maxZ={spec.W - 1} />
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
          <div className="st-toggle pt-tabs" role="tablist" aria-label="Fixes">
            <button className={fixTab === "advisor" ? "on" : ""} onClick={() => { setFixTab("advisor"); setSelFan(null); }}>Advisor&apos;s fixes</button>
            <button className={fixTab === "design" ? "on" : ""} onClick={() => setFixTab("design")}>Design your own{userFans.length ? ` · ${userFans.length}` : ""}</button>
          </div>
          {fixTab === "design" && (
            <div className="pt-design">
              <h2 className="st-verdict">{selFan ? "Click a new spot to move it." : "Click anywhere in the plant to place a roof extract fan."}</h2>
              <p className="st-fine">Each fan pulls air up and out through the roof at its rated flow; the whole plant re-solves live. Drag to orbit as usual — a click (not a drag) places the fan.</p>
              <div className="pt-sizes" role="group" aria-label="Fan size">
                {[2, 4, 6, 8].map((q) => <button key={q} className={fanFlow === q ? "on" : ""} onClick={() => resizeSel(q)}>{q} m³/s<small>{Math.round(q * 3600).toLocaleString("en-IN")} m³/h</small></button>)}
              </div>
              <ul className="pt-userfans">
                {userFans.map((f) => (
                  <li key={f.id}><button className={selFan === f.id ? "on" : ""} onClick={() => { setSelFan(selFan === f.id ? null : f.id); flyTo(ox + (f.a0 + f.a1) / 2, oz + (f.b0 + f.b1) / 2, 14); }}>
                    <i />{f.label}<small>{f.flow} m³/s · {f.kw} kW</small></button></li>
                ))}
                {!userFans.length && <li className="pt-empty">No fans placed yet.</li>}
              </ul>
              {selFan && <div className="st-actions"><button className="st-ghost" onClick={() => setSelFan(null)}>Done</button><button className="st-ghost pt-danger" onClick={deleteSel}>Delete fan</button></div>}
              {userFans.length > 0 && before && (
                <>
                  <div className="st-compare">
                    <Compare label="Safe working time" unit="%" d={0} a={(100 * before.productive) / Math.max(1, before.capacity)} b={(100 * m.productive) / Math.max(1, m.capacity)} higher />
                    <Compare label="Hottest workstation WBGT" unit="°C" a={before.hottest} b={m.hottest} />
                    <Compare label="Floor ≥ 2 °C over outdoor" unit="%" d={0} a={before.hotFloor} b={m.hotFloor} />
                    <Compare label="Fan power" unit=" kW" d={1} a={before.kw} b={m.kw} neutral />
                  </div>
                  <p className="st-settle">{settled ? "Settled — 30 simulated minutes since the last change." : `Air is settling… ${((simS - settleFrom) / 60).toFixed(0)} of 30 simulated minutes`}</p>
                </>
              )}
            </div>
          )}
          {fixTab === "advisor" && <>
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
              <button className="st-primary" disabled={!recs.some((r) => chosen[r.id]) || !settled} onClick={() => { setBefore(m); setApplied(true); setShowBefore(false); applyRecs(true); toast("Fixes applied — fans spinning up, the air is re-settling"); }}>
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
                <button className="st-ghost" onClick={() => { setApplied(false); setShowBefore(false); applyRecs(false); }}>Change the fixes</button>
              </div>
            </>
          )}
          </>}
          {econOut && <EconomicsCard o={econOut} econ={econ} setEcon={setEcon} />}
          {changed && (
            <div className="st-actions">
              <button className="st-primary" disabled={!settled} onClick={() => setReport(true)}>{settled ? "See the report →" : "Report — waiting for the air to settle…"}</button>
            </div>
          )}
          <p className="st-fine">Selected fixes ≈ ₹{recCost[0].toLocaleString("en-IN")}k–{recCost[1].toLocaleString("en-IN")}k, indicative. Fans are sized to hold a ~4 °C rise against each room&apos;s heat load; a site survey confirms positions before anything is bought.</p>
        </aside>
      )}

      {report && m && (
        <Report plantName={plantName} b={b} spec={spec} workers={workers} before={before} after={m} applied={changed}
          recs={applied ? recs.filter((r) => chosen[r.id]) : []} userFans={userFans} cost={capexK} hour={sim.controls.hour} econ={econOut}
          onClose={() => setReport(false)} onRestart={onRestart} onSensors={() => setSensingOpen(true)} />
      )}
      {sensingOpen && <SensingPanel />}
      <ToastHost />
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

function Report({ plantName, b, spec, workers, before, after, applied, recs, userFans, cost, hour, econ, onClose, onRestart, onSensors }: {
  plantName: string; b: BuildArgs; spec: PlantSpec; workers: Worker[]; before: Metrics | null; after: Metrics; applied: boolean;
  recs: Rec[]; userFans: Fan[]; cost: [number, number]; hour: number; econ: EconOut | null; onClose: () => void; onRestart: () => void; onSensors: () => void;
}) {
  const base = before ?? after;
  const fixed = applied && before ? after : null;
  const gained = fixed ? fixed.productive - base.productive : 0;
  const [sensingUp, setSensingUp] = useState<boolean | null>(null);
  useEffect(() => {
    fetch("http://127.0.0.1:8020/api/health").then((r) => setSensingUp(r.ok)).catch(() => setSensingUp(false));
  }, []);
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
          <ul>
            {recs.map((r) => <li key={r.id}><b>{r.title}</b> — {r.why} <em>{r.cost}, indicative.</em></li>)}
            {userFans.map((f) => <li key={f.id}><b>{f.label}</b> — roof extract placed by hand, {f.flow} m³/s ({Math.round(f.flow * 3600).toLocaleString("en-IN")} m³/h), {f.kw} kW. <em>≈ ₹45k–80k installed, indicative.</em></li>)}
          </ul>
          {econ && (
            <div className="pt-r-econ">
              <div><b>₹{fmtL(econ.prodValue)}</b><span>a year of safe working time regained ({Math.round(econ.workerHoursYr).toLocaleString("en-IN")} worker-hours valued at ₹{econ.wage} of output each)</span></div>
              <div><b>{econ.energyCost >= 0 ? "₹" + fmtL(econ.energyCost) : "−₹" + fmtL(-econ.energyCost)}</b><span>a year of fan electricity ({econ.dKw >= 0 ? "+" : ""}{econ.dKw.toFixed(1)} kW at ₹{econ.tariff}/kWh)</span></div>
              <div><b>{econ.paybackMonths ? `${econ.paybackMonths.toFixed(1)} months` : "—"}</b><span>payback on ≈ ₹{Math.round((cost[0] + cost[1]) / 2)}k ({econ.ruleOk ? "no workstation got hotter ✓" : `${econ.hotter} workstation(s) got hotter ✗`})</span></div>
            </div>
          )}
          {(recs.length > 0 || userFans.length > 0) && <p><b>Total ≈ ₹{cost[0].toLocaleString("en-IN")}k–{cost[1].toLocaleString("en-IN")}k</b>, indicative, before a site survey.</p>}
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

// ------------------------------------------------------------------ energy & payback

interface Econ { tariff: number; wage: number; hours: number; days: number }
interface EconOut extends Econ {
  gainedMin: number; workerHoursYr: number; prodValue: number; dKw: number; energyCost: number; net: number;
  capexMid: number; paybackMonths: number | null; ruleOk: boolean; hotter: number;
}

/** Fan energy (₹/yr) vs the value of safe working time regained (₹/yr), payback on the indicative capex.
 *  The result only counts if no workstation got hotter. */
function economics(before: Metrics, now: Metrics, workers: Worker[], capexK: [number, number], e: Econ): EconOut {
  const hoursYr = e.hours * e.days;
  const gainedMin = now.productive - before.productive; // safe minutes per hour, summed over workstations
  const workerHoursYr = Math.max(0, (gainedMin / 60) * hoursYr);
  const prodValue = workerHoursYr * e.wage;
  const dKw = now.kw - before.kw;
  const energyCost = dKw * hoursYr * e.tariff;
  const net = prodValue - energyCost;
  const capexMid = ((capexK[0] + capexK[1]) / 2) * 1000;
  const hotter = workers.filter((_, i) => now.wbgt[i] > before.wbgt[i] + 0.1).length;
  return { ...e, gainedMin, workerHoursYr, prodValue, dKw, energyCost, net, capexMid, paybackMonths: net > 0 && capexMid > 0 ? capexMid / (net / 12) : null, ruleOk: hotter === 0, hotter };
}
const fmtL = (v: number) => (v >= 1e5 ? `${(v / 1e5).toFixed(v >= 1e6 ? 1 : 2)} lakh` : Math.round(v).toLocaleString("en-IN"));

function EconomicsCard({ o, econ, setEcon }: { o: EconOut; econ: Econ; setEcon: (e: Econ) => void }) {
  const field = (key: keyof Econ, label: string, step: number) => (
    <label><span>{label}</span><input type="number" min={0} step={step} value={econ[key]} onChange={(ev) => setEcon({ ...econ, [key]: Math.max(0, Number(ev.target.value) || 0) })} /></label>
  );
  return (
    <section className="pt-econ" aria-label="Energy and payback">
      <p className="pt-h">Energy &amp; payback · indicative</p>
      <div className="pt-econ-grid">
        <div className="good"><b>₹<Num v={o.prodValue / 1e5} d={2} suffix=" L" /></b><span>a year of safe working time regained · {Math.round(o.workerHoursYr).toLocaleString("en-IN")} worker-hours</span></div>
        <div className={o.energyCost > 0 ? "cost" : "good"}><b>{o.energyCost >= 0 ? "₹" : "−₹"}<Num v={Math.abs(o.energyCost) / 1e5} d={2} suffix=" L" /></b><span>a year of fan electricity · {o.dKw >= 0 ? "+" : ""}{o.dKw.toFixed(1)} kW</span></div>
        <div className="pay"><b>{o.paybackMonths ? <><Num v={o.paybackMonths} d={1} /> mo</> : "—"}</b><span>payback on ≈ ₹{Math.round(o.capexMid / 1000).toLocaleString("en-IN")}k installed</span></div>
      </div>
      <p className="st-fine">Regained time is valued at what a productive worker-hour is worth to the plant (output, not wage — Indian manufacturing adds roughly ₹300–500 of value per worker-hour; set your own). Health benefits — fewer heat illnesses — are not counted.</p>
      <p className={`pt-rule ${o.ruleOk ? "ok" : "bad"}`}>{o.ruleOk ? "✓ No workstation got hotter — the result counts." : `✗ ${o.hotter} workstation(s) got hotter — this layout does not count as an improvement.`}</p>
      <div className="pt-econ-in">
        {field("tariff", "₹ / kWh", 0.5)}{field("wage", "₹ value / worker-hour", 25)}{field("hours", "hours / day", 1)}{field("days", "days / year", 10)}
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ layer controls

function LayerControls({ layers, setLayers, air, setAir, maxZ }: {
  layers: LayerState; setLayers: (l: LayerState) => void; air: AirLayers; setAir: (a: AirLayers) => void; maxZ: number;
}) {
  return (
    <div className="pt-lc">
      <p className="pt-h">Heat</p>
      <div className="pt-layers">
        <button className={layers.slice === "worker" ? "on" : ""} onClick={() => setLayers({ ...layers, slice: "worker" })}>At 1.5 m</button>
        <button className={layers.slice === "ceiling" ? "on" : ""} onClick={() => setLayers({ ...layers, slice: "ceiling" })}>Under the roof</button>
        <button className={layers.slice === "vertical" ? "on" : ""} onClick={() => setLayers({ ...layers, slice: "vertical" })}>Section</button>
        <button className={layers.slice === "off" ? "on" : ""} onClick={() => setLayers({ ...layers, slice: "off" })}>Off</button>
        <button className={layers.hotspots ? "on" : ""} onClick={() => setLayers({ ...layers, hotspots: !layers.hotspots })}>Hotspots</button>
      </div>
      {layers.slice === "vertical" && (
        <label className="st-slider"><span>Section position <b>{Math.round(layers.zSlice)} m</b> from the top of the plan</span>
          <input type="range" min={1} max={maxZ} step={1} value={Math.round(layers.zSlice)} onChange={(e) => setLayers({ ...layers, zSlice: Number(e.target.value) + 0.5 })} />
        </label>
      )}
      <p className="pt-h">Air</p>
      <div className="pt-layers">
        <button className={air.trails ? "on" : ""} onClick={() => setAir({ ...air, trails: !air.trails })}>Smoke trails</button>
        <button className={air.streamlines ? "on" : ""} onClick={() => setAir({ ...air, streamlines: !air.streamlines })}>Streamlines</button>
        <button className={air.arrows ? "on" : ""} onClick={() => setAir({ ...air, arrows: !air.arrows })}>Arrows</button>
        <button className={air.colorBy === "heat" ? "on" : ""} onClick={() => setAir({ ...air, colorBy: air.colorBy === "speed" ? "heat" : "speed" })}>Colour: {air.colorBy === "speed" ? "speed" : "heat"}</button>
      </div>
      <p className="pt-key"><i className="in" />air coming in <i className="out" />air leaving / into fans · dashes flow with the air, faster where it is faster</p>
    </div>
  );
}

// ------------------------------------------------------------------ toasts (anime.js)

type ToastMsg = { id: number; text: string; tone: "ok" | "warn" };
let toastSeq = 0;
const toastListeners = new Set<(t: ToastMsg) => void>();
function useToasts() {
  return useCallback((text: string, tone: "ok" | "warn" = "ok") => { const t = { id: ++toastSeq, text, tone }; toastListeners.forEach((l) => l(t)); }, []);
}
function ToastHost() {
  const [items, setItems] = useState<ToastMsg[]>([]);
  useEffect(() => {
    const on = (t: ToastMsg) => {
      setItems((x) => [...x.slice(-2), t]);
      setTimeout(() => {
        const el = document.getElementById(`toast-${t.id}`);
        const done = () => setItems((x) => x.filter((y) => y.id !== t.id));
        if (el) animate(el, { opacity: [1, 0], translateY: [0, 12], duration: 380, ease: "in(2)", onComplete: done }); else done();
      }, 3400);
    };
    toastListeners.add(on);
    return () => { toastListeners.delete(on); };
  }, []);
  useEffect(() => {
    const last = items[items.length - 1];
    const el = last && document.getElementById(`toast-${last.id}`);
    if (el && !el.dataset.in) { el.dataset.in = "1"; animate(el, { opacity: [0, 1], translateY: [18, 0], scale: [0.96, 1], duration: 520, ease: "outBack(1.6)" }); }
  }, [items]);
  return <div className="pt-toasts" aria-live="polite">{items.map((t) => <div key={t.id} id={`toast-${t.id}`} className={`pt-toast ${t.tone}`}>{t.text}</div>)}</div>;
}
