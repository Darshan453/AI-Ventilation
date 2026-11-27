"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EXCESS_MAX, EXCESS_MIN, LEGEND_STOPS, excessColor, type LayerState } from "@/components/thermal/FieldLayers";
import { ThermalScene, type CamGoal, type SceneMarker, type WalkerProbe } from "@/components/thermal/ThermalScene";
import { defaultScenarios } from "@/lib/thermal/pilot";
import { buildDomain } from "@/lib/thermal/run";
import type { MinuteRow, ShedSpec } from "@/lib/thermal/types";
import { useLiveSim } from "@/lib/thermal/useLiveSim";
import { schedule, SCHEDULE_COLORS, type Schedule, type WorkLoad } from "@/lib/thermal/workrest";
import { DAY, FACTORIES } from "./factories";
import { SketchRoom } from "./SketchRoom";
import { UploadPlan } from "./UploadPlan";

type Stage = "pick" | "sketch" | "upload" | "scan" | "heat" | "fix" | "report";
type FixId = "fans" | "shields" | "smart";
interface Fix { id: FixId; title: string; why: string; cost: string }
interface Worker { idx: number; id: string; label: string; load: WorkLoad; x: number; z: number }
interface Metrics {
  wbgt: number[]; sched: Schedule[]; productive: number; capacity: number;
  hottest: number; hottestAt: number; excess: number; ach: number; kw: number; tOut: number;
}

const SETTLE_S = 1800; // 30 simulated minutes before numbers are read
const START_HOUR = 10;
const hh = (h: number) => `${String(h).padStart(2, "0")}:00`;

function workersOf(spec: ShedSpec): Worker[] {
  return spec.sensors.map((s, idx) => ({ s, idx })).filter(({ s }) => s.role === "worker").map(({ s, idx }) => {
    let best = spec.stations[0], bd = Infinity;
    for (const st of spec.stations) { const d = Math.hypot(st.x - s.x, st.z - s.z); if (d < bd) { bd = d; best = st; } }
    return { idx, id: s.id, label: s.label.replace(/^At /, ""), load: (best?.work ?? "moderate") as WorkLoad, x: s.x, z: s.z };
  });
}

function metricsOf(workers: Worker[], row: MinuteRow): Metrics {
  const wbgt = workers.map((w) => row.WBGT[w.idx]);
  const sched = workers.map((w, i) => schedule(wbgt[i], w.load));
  let hottestAt = 0;
  wbgt.forEach((v, i) => { if (v > wbgt[hottestAt]) hottestAt = i; });
  const meanT = workers.reduce((a, w) => a + row.T[w.idx], 0) / Math.max(1, workers.length);
  return {
    wbgt, sched, productive: sched.reduce((a, s) => a + s.minutes, 0), capacity: 60 * workers.length,
    hottest: wbgt[hottestAt], hottestAt, excess: meanT - row.tOut, ach: row.ach,
    kw: row.fans.reduce((a, f) => a + f.kw, 0), tOut: row.tOut,
  };
}

function fixesFor(spec: ShedSpec): Fix[] {
  const out: Fix[] = [];
  const added = spec.fans.filter((f) => f.retrofit || f.proposed);
  if (added.length) out.push({
    id: "fans", title: `${added.length} extract fan${added.length > 1 ? "s" : ""} at the hottest equipment`,
    why: "Pulls hot air out where it rises, before it spreads to the workstations.",
    cost: `≈ ₹${(added.length * 40).toLocaleString("en-IN")}k–${(added.length * 70).toLocaleString("en-IN")}k installed`,
  });
  const hot = spec.sources.filter((s) => (s.kind === "furnace" || s.kind === "pouring") && s.radW > 0);
  if (hot.length) out.push({
    id: "shields", title: `Radiant heat shields at ${hot.length} hot source${hot.length > 1 ? "s" : ""}`,
    why: "Much of what a worker beside a furnace or oven feels is radiant heat. Moving air can't stop it — a shield can.",
    cost: `≈ ₹${(hot.length * 15).toLocaleString("en-IN")}k–${(hot.length * 30).toLocaleString("en-IN")}k`,
  });
  const existing = spec.fans.filter((f) => !f.retrofit && !f.proposed);
  if (existing.length && added.length) out.push({
    id: "smart", title: `Smart speed control on the ${existing.length} existing fans`,
    why: "With extraction at the source, the old fans can run at 60% — about a fifth of the power.",
    cost: `≈ ₹${(existing.length * 12).toLocaleString("en-IN")}k–${(existing.length * 20).toLocaleString("en-IN")}k (VFDs)`,
  });
  return out;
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

function Steps({ stage }: { stage: Stage }) {
  const order: [Stage[], string][] = [[["pick", "sketch", "upload"], "Pick a floor"], [["scan", "heat"], "See the heat"], [["fix"], "Fix it"], [["report"], "Report"]];
  const at = order.findIndex(([s]) => s.includes(stage));
  return (
    <ol className="st-steps">
      {order.map(([, label], i) => <li key={label} className={i < at ? "done" : i === at ? "on" : ""}><span>{i + 1}</span>{label}</li>)}
    </ol>
  );
}

export default function Studio() {
  const [stage, setStage] = useState<Stage>("pick");
  const [factoryId, setFactoryId] = useState<string | null>(null);
  const [spec, setSpec] = useState<ShedSpec | null>(null);
  const [runKey, setRunKey] = useState(0);
  const factory = FACTORIES.find((f) => f.id === factoryId) ?? null;

  const open = (id: string) => { const f = FACTORIES.find((x) => x.id === id)!; setFactoryId(id); setSpec(f.build()); setRunKey((k) => k + 1); setStage("scan"); };
  const openSketch = (s: ShedSpec) => { setFactoryId("sketch"); setSpec(s); setRunKey((k) => k + 1); setStage("scan"); };

  if (stage === "pick" || stage === "sketch" || stage === "upload" || !spec)
    return <Picker onPick={open} mode={stage === "sketch" || stage === "upload" ? stage : "pick"} setMode={(m) => setStage(m)} onSketchDone={openSketch} />;
  return <Run key={runKey} spec={spec} name={factory?.name ?? spec.name} engineerHref={factory?.engineerHref ?? "/simulate"} stage={stage} setStage={setStage} onRestart={() => { setSpec(null); setFactoryId(null); setStage("pick"); }} />;
}

// ---------------------------------------------------------------- step 1: pick

function Picker({ onPick, mode, setMode, onSketchDone }: {
  onPick: (id: string) => void; mode: "pick" | "sketch" | "upload"; setMode: (m: "pick" | "sketch" | "upload") => void; onSketchDone: (s: ShedSpec) => void;
}) {
  return (
    <div className="st-pick">
      <header className="st-top st-top-flat">
        <Link href="/" className="st-brand"><i />VentTwin</Link>
        <Steps stage={mode} />
        <Link href="/method" className="st-eng">For engineers</Link>
      </header>
      {mode === "sketch" ? <SketchRoom onDone={onSketchDone} onBack={() => setMode("pick")} />
        : mode === "upload" ? <UploadPlan onDone={onSketchDone} onBack={() => setMode("pick")} /> : (
        <main className="st-pick-in">
          <p className="st-eyebrow">Heat check · real physics in your browser · no sign-up</p>
          <h1>Which shop floor shall we check?</h1>
          <p className="st-lede">Pick one, and in about a minute you&apos;ll see the heat your workers feel, how long they can safely work, and what fixes it — on the real weather of a hot Coimbatore day.</p>
          <div className="st-cards">
            {FACTORIES.map((f) => (
              <button key={f.id} className="st-card" onClick={() => onPick(f.id)}>
                <span className="st-thumb" style={{ backgroundImage: `url(${f.thumb})` }} />
                <span className="st-card-k">{f.kicker}</span>
                <span className="st-card-t">{f.name}</span>
                <span className="st-card-b">{f.blurb}</span>
                <span className="st-card-go">Check this floor →</span>
              </button>
            ))}
            <button className="st-card st-card-up" onClick={() => setMode("upload")}>
              <span className="st-thumb st-thumb-up"><b>PDF · PNG · JPG</b><i>↑</i></span>
              <span className="st-card-k">Your drawing · about a minute</span>
              <span className="st-card-t">Upload your floor plan</span>
              <span className="st-card-b">Computer vision rebuilds walls, rooms, doors and equipment from your drawing; AI names them; you check it, then simulate any room.</span>
              <span className="st-card-go">Upload a plan →</span>
            </button>
            <button className="st-card st-card-sketch" onClick={() => setMode("sketch")}>
              <span className="st-thumb st-thumb-sketch"><svg viewBox="0 0 120 70" aria-hidden><rect x="6" y="6" width="108" height="58" rx="2" /><rect x="20" y="18" width="16" height="12" className="h" /><rect x="70" y="36" width="22" height="12" className="h" /><rect x="50" y="16" width="10" height="10" /><line x1="6" y1="40" x2="6" y2="52" className="d" /><line x1="80" y1="6" x2="96" y2="6" className="d" /></svg></span>
              <span className="st-card-k">Your own floor · 30 seconds</span>
              <span className="st-card-t">Sketch your shop floor</span>
              <span className="st-card-b">Set the size, drop in furnaces, ovens and machines, mark the doors. VentTwin builds and simulates it on the spot.</span>
              <span className="st-card-go">Start sketching →</span>
            </button>
          </div>
          <p className="st-foot">Already have a VentTwin plant file (JSON)? <Link href="/simulate">Open it in the plan simulator</Link>.</p>
        </main>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- steps 2–4: run

function Run({ spec, name, engineerHref, stage, setStage, onRestart }: {
  spec: ShedSpec; name: string; engineerHref: string; stage: Stage; setStage: (s: Stage) => void; onRestart: () => void;
}) {
  const workers = useMemo(() => workersOf(spec), [spec]);
  const fixes = useMemo(() => fixesFor(spec), [spec]);
  const cfg = useMemo(() => defaultScenarios(START_HOUR, DAY.tMax)[1], []);
  const initial = useMemo(() => ({
    hour: START_HOUR, tMax: DAY.tMax, shields: false, closed: [] as string[],
    speeds: Object.fromEntries(spec.fans.map((f) => [f.id, f.retrofit || f.proposed ? 0 : 1])),
  }), [spec]);
  const sim = useLiveSim(spec, initial, cfg);
  const { domain } = useMemo(() => buildDomain(spec, true, sim.controls.shields, new Set(sim.controls.closed)), [spec, sim.controls.shields, sim.controls.closed]);
  const row = sim.live?.rows[0] ?? null;
  const simS = sim.stats?.simSeconds ?? 0;
  const m = useMemo(() => (row ? metricsOf(workers, row) : null), [row, workers]);

  const [settleFrom, setSettleFrom] = useState(0);
  const settled = simS - settleFrom >= SETTLE_S;
  const [chosen, setChosen] = useState<Record<FixId, boolean>>({ fans: true, shields: true, smart: true });
  const [applied, setApplied] = useState(false);
  const [before, setBefore] = useState<Metrics | null>(null);
  const [camGoal, setCamGoal] = useState<CamGoal | null>(null);
  const probe = useRef<WalkerProbe>({ x: 0, z: 0 });
  const home = useMemo<CamGoal>(() => {
    const span = Math.max(spec.L, spec.W), mid = (spec.L + spec.W) / 2;
    const r = Math.max(26, mid * 1.05);
    return { pos: [spec.L / 2 + r * 0.62, spec.H + r * 0.85, spec.W / 2 - r * 0.78 - (span - mid) * 0.15], target: [spec.L / 2, 0, spec.W / 2], key: 0 };
  }, [spec]);
  const layers: LayerState = { slice: "worker", source: "model", particles: true, hotspots: false, zSlice: spec.W / 2 };

  // scan → heat once the first 30 simulated minutes are done
  const ready = stage === "scan" && settled && !!m;
  useEffect(() => { if (ready) { const t = setTimeout(() => setStage("heat"), 700); return () => clearTimeout(t); } }, [ready, setStage]);

  const setHour = (h: number) => { sim.setHour(h); setSettleFrom(simS); };

  const ramp = useCallback((targets: Record<string, number>) => {
    const from = { ...sim.controls.speeds };
    let k = 0;
    const id = setInterval(() => {
      k++;
      const f = Math.min(1, k / 8);
      for (const [fid, to] of Object.entries(targets)) sim.setFan(fid, Math.round(((from[fid] ?? 0) + (to - (from[fid] ?? 0)) * f) * 100) / 100);
      if (f >= 1) clearInterval(id);
    }, 220);
  }, [sim]);

  const [showBefore, setShowBefore] = useState(false);
  const applyFixes = (on: boolean, keepApplied = false) => {
    const t: Record<string, number> = {};
    for (const f of spec.fans) {
      const added = f.retrofit || f.proposed;
      if (added) t[f.id] = on && chosen.fans ? 1 : 0;
      else t[f.id] = on && chosen.smart && chosen.fans ? 0.6 : 1;
    }
    ramp(t);
    if (fixes.some((f) => f.id === "shields")) sim.setShields(on && chosen.shields);
    if (!keepApplied) setApplied(on);
    setSettleFrom(simS);
  };

  const flyTo = (w: Worker) => setCamGoal({ pos: [w.x + 7, 6, w.z - 8], target: [w.x, 1, w.z], key: Date.now() });

  const markers: SceneMarker[] = useMemo(() => {
    if (!m || stage === "scan") return [];
    return workers.map((w, i) => ({
      id: w.id, x: w.x, z: w.z, color: m.sched[i].color, title: w.label,
      value: `${m.wbgt[i].toFixed(1)}°C`, note: m.sched[i].short, pulse: m.sched[i].level >= 4, scale: Math.max(1.6, Math.max(spec.L, spec.W) / 19), lift: (i % 3) * 1.5,
    }));
  }, [m, workers, stage, spec]);

  const unsafe = m ? m.sched.filter((s) => s.level >= 3).length : 0;
  // minutes of rest per hour for the average workstation (capacity is 60 min × workstations)
  const lost = m && m.capacity ? Math.round((60 * (m.capacity - m.productive)) / m.capacity) : 0;

  return (
    <div className="st-root">
      <div className={`st-stage ${stage === "heat" || stage === "fix" ? "with-panel" : ""}`}>
        <ThermalScene spec={spec} domain={domain} live={sim.live} minute={0} layers={layers} cutaway view="orbit"
          retrofit={applied && chosen.fans} shields={sim.controls.shields} hotspotExcess={2} hotNodes={new Set()} probe={probe}
          camGoal={camGoal} home={home} xray autoRotate={stage === "scan"} markers={markers} showPods={false} />
      </div>

      <header className="st-top">
        <button className="st-brand" onClick={onRestart}><i />VentTwin</button>
        <Steps stage={stage} />
        <Link href={engineerHref} className="st-eng">Engineer mode</Link>
      </header>

      <div className="st-legend">
        <span>Air at 1.5 m vs outdoor</span>
        <div className="st-legend-bar" style={{ background: `linear-gradient(90deg, ${LEGEND_STOPS.map((v) => { const [r, g, b] = excessColor(v); return `rgb(${r},${g},${b}) ${((v - EXCESS_MIN) / (EXCESS_MAX - EXCESS_MIN)) * 100}%`; }).join(",")})` }} />
        <div className="st-legend-ticks"><span>cooler</span><span>same</span><span>+4 °C</span><span>+11 °C</span></div>
        <div className="st-legend-key">{SCHEDULE_COLORS.map((c, i) => <i key={c} style={{ background: c }} title={["continuous", "45/15", "30/30", "15/45", "stop"][i]} />)}<span>worker rings: safe → stop work</span></div>
      </div>

      {stage === "scan" && (
        <div className="st-scan">
          <div className="st-sweep" />
          <div className="st-scan-card">
            <p className="st-eyebrow">{name}</p>
            <h2>Reading the heat…</h2>
            <ul>
              <li className={simS > 0 ? "ok" : ""}>Building a 1 m 3D grid of walls, doors and equipment</li>
              <li className={simS > SETTLE_S * 0.3 ? "ok" : ""}>Simulating heat and airflow — {hh(sim.controls.hour)}, {DAY.label.replace("Coimbatore · ", "")}</li>
              <li className={simS > SETTLE_S * 0.75 ? "ok" : ""}>Checking every workstation against heat-stress limits</li>
            </ul>
            <div className="st-bar"><i style={{ width: `${Math.min(100, (simS / SETTLE_S) * 100)}%` }} /></div>
            <small>{Math.min(30, simS / 60).toFixed(0)} of 30 simulated minutes · {sim.stats ? `${sim.stats.simMinPerSec.toFixed(0)}× real time` : "starting"}</small>
          </div>
        </div>
      )}

      {stage === "heat" && m && (
        <aside className="st-panel">
          <p className="st-eyebrow">See the heat · {name}</p>
          <h2 className="st-verdict">
            {unsafe > 0
              ? <>{unsafe} of {workers.length} workstations need long rest breaks or must stop.</>
              : lost > 0 ? <>Workers here lose {lost} minutes of every hour to rest breaks.</> : <>All workstations are within safe limits right now.</>}
          </h2>
          <div className="st-kpis">
            <div><b><Num v={m.capacity ? (100 * m.productive) / m.capacity : 0} d={0} suffix="%" /></b><span>of each hour can be safely worked</span></div>
            <div><b><Num v={m.hottest} suffix="°" /></b><span>hottest WBGT · {workers[m.hottestAt]?.label}</span></div>
            <div><b>+<Num v={m.excess} /></b><span>°C above outdoor at worker height</span></div>
          </div>
          <WorkerList workers={workers} m={m} onFly={flyTo} />
          <label className="st-slider">
            <span>Time of day <b>{hh(sim.controls.hour)}</b> · outdoor <b>{m.tOut.toFixed(1)} °C</b>{!settled && <em> · updating…</em>}</span>
            <input type="range" min={6} max={18} step={1} value={sim.controls.hour} onChange={(e) => setHour(Number(e.target.value))} />
          </label>
          <div className="st-actions">
            <button className="st-primary" disabled={!settled} onClick={() => { setBefore(m); setStage("fix"); }}>Fix it →</button>
            <button className="st-ghost" onClick={() => flyTo(workers[m.hottestAt])}>Fly to the hottest spot</button>
          </div>
          <p className="st-fine">Real hourly weather for {DAY.label.replace("Coimbatore · ", "Coimbatore, ")} (ERA5). WBGT is a model estimate; work/rest per ACGIH heat-stress screening limits for acclimatised workers.</p>
        </aside>
      )}

      {stage === "fix" && m && before && (
        <aside className="st-panel">
          <p className="st-eyebrow">Fix it · {hh(sim.controls.hour)}</p>
          <h2 className="st-verdict">{applied ? "Watch the heat drain out." : "VentTwin proposes:"}</h2>
          {applied && (
            <>
              <div className="st-toggle" role="group" aria-label="Compare">
                <button className={!showBefore ? "" : "on"} onClick={() => { if (!showBefore) { setShowBefore(true); applyFixes(false, true); } }}>Before</button>
                <button className={showBefore ? "" : "on"} onClick={() => { if (showBefore) { setShowBefore(false); applyFixes(true, true); } }}>With fixes</button>
              </div>
              <div className="st-compare">
                <Compare label="Safe working time" unit="%" d={0} a={(100 * before.productive) / before.capacity} b={(100 * m.productive) / m.capacity} higher />
                <Compare label="Hottest workstation WBGT" unit="°C" a={before.hottest} b={m.hottest} />
                <Compare label="Air changes per hour" unit="" a={before.ach} b={m.ach} higher />
                <Compare label="Fan power" unit=" kW" d={2} a={before.kw} b={m.kw} neutral />
              </div>
              <p className="st-settle">{settled ? "Settled — 30 simulated minutes since the change." : `Air is settling… ${((simS - settleFrom) / 60).toFixed(0)} of 30 simulated minutes`}</p>
              <WorkerList workers={workers} m={m} before={before} onFly={flyTo} />
              <div className="st-actions">
                <button className="st-primary" disabled={!settled || showBefore} onClick={() => setStage("report")}>See the report →</button>
              </div>
            </>
          )}
          <div className={`st-fixes ${applied ? "small" : ""}`}>
            {applied && <p className="st-fixes-h">Fixes in this test</p>}
            {fixes.map((f) => (
              <label key={f.id} className={`st-fix ${chosen[f.id] ? "on" : ""}`}>
                <input type="checkbox" checked={chosen[f.id]} disabled={applied || (f.id === "smart" && !chosen.fans)} onChange={(e) => setChosen({ ...chosen, [f.id]: e.target.checked })} />
                <span><b>{f.title}</b><small>{f.why}</small><em>{f.cost} · indicative</em></span>
              </label>
            ))}
          </div>
          {!applied && (
            <div className="st-actions">
              <button className="st-primary" disabled={!Object.values(chosen).some(Boolean)} onClick={() => applyFixes(true)}>Apply the fixes</button>
              <button className="st-ghost" onClick={() => setStage("heat")}>← Back</button>
            </div>
          )}
        </aside>
      )}

      {stage === "report" && m && before && (
        <Report name={name} spec={spec} workers={workers} before={before} after={m} hour={sim.controls.hour}
          fixes={fixes.filter((f) => chosen[f.id] && (f.id !== "smart" || chosen.fans))}
          onBack={() => setStage("fix")} onRestart={onRestart} engineerHref={engineerHref} />
      )}
    </div>
  );
}

function WorkerList({ workers, m, before, onFly }: { workers: Worker[]; m: Metrics; before?: Metrics; onFly: (w: Worker) => void }) {
  return (
    <ul className="st-workers">
      {workers.map((w, i) => (
        <li key={w.id}>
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

// ---------------------------------------------------------------- step 4: report

function Report({ name, spec, workers, before, after, hour, fixes, onBack, onRestart, engineerHref }: {
  name: string; spec: ShedSpec; workers: Worker[]; before: Metrics; after: Metrics; hour: number; fixes: Fix[];
  onBack: () => void; onRestart: () => void; engineerHref: string;
}) {
  const gained = after.productive - before.productive;
  const shiftHours = (gained / 60) * 8;
  return (
    <div className="st-report-wrap">
      <article className="st-report">
        <header>
          <p className="st-eyebrow">VentTwin heat check · model estimate</p>
          <h1>{name}</h1>
          <p>{spec.L} × {spec.W} m, {spec.H} m high · {hh(hour)} on {DAY.label.replace("Coimbatore · ", "")} (real ERA5 weather, Coimbatore) · outdoor {after.tOut.toFixed(1)} °C</p>
        </header>
        <section className="st-r-hero">
          <div><b>{gained >= 0 ? "+" : ""}{gained}</b><span>safe working minutes per hour across {workers.length} workstations{gained > 0 ? ` ≈ ${shiftHours.toFixed(1)} worker-hours per 8 h shift` : ""}</span></div>
          <div><b>{(after.hottest - before.hottest).toFixed(1)}°C</b><span>at the hottest workstation (WBGT {before.hottest.toFixed(1)} → {after.hottest.toFixed(1)})</span></div>
          <div><b>{after.kw.toFixed(1)} kW</b><span>fan power after the fixes (was {before.kw.toFixed(1)} kW)</span></div>
        </section>
        <section>
          <h2>Workstations</h2>
          <table>
            <thead><tr><th>Workstation</th><th>Work</th><th>WBGT before</th><th>Safe schedule before</th><th>WBGT after</th><th>Safe schedule after</th></tr></thead>
            <tbody>{workers.map((w, i) => (
              <tr key={w.id}><td>{w.label}</td><td>{w.load}</td><td>{before.wbgt[i].toFixed(1)} °C</td><td style={{ color: before.sched[i].color }}>{before.sched[i].short}</td>
                <td>{after.wbgt[i].toFixed(1)} °C</td><td style={{ color: after.sched[i].color }}>{after.sched[i].short}</td></tr>
            ))}</tbody>
          </table>
        </section>
        <section>
          <h2>Fixes tested</h2>
          <ul>{fixes.map((f) => <li key={f.id}><b>{f.title}</b> — {f.why} <em>{f.cost}, indicative.</em></li>)}</ul>
        </section>
        <section className="st-r-two">
          <div>
            <h2>Next: prove it on site</h2>
            <ol>
              <li>Place 8–10 wireless sensors where this model says the heat is (≈ ₹40–60k kit).</li>
              <li>Log one to two weeks with the fans as they are today.</li>
              <li>Calibrate the model to those readings, then trial the fixes on alternate days.</li>
              <li>Count the energy saving only if no workstation got hotter.</li>
            </ol>
          </div>
          <div>
            <h2>How to read this</h2>
            <p>Every number is from VentTwin&apos;s 3D heat-and-airflow model, not a measurement. Heat loads are typical values for the equipment type. Work/rest schedules follow ACGIH heat-stress screening limits for acclimatised workers; the plant&apos;s safety officer sets the actual schedule with a WBGT meter.</p>
          </div>
        </section>
        <footer className="st-r-actions">
          <button className="st-primary" onClick={() => window.print()}>Print / save as PDF</button>
          <button className="st-ghost" onClick={onBack}>← Back to the 3D view</button>
          <button className="st-ghost" onClick={onRestart}>Check another floor</button>
          <Link className="st-ghost" href={engineerHref}>Open in engineer mode</Link>
        </footer>
      </article>
    </div>
  );
}
