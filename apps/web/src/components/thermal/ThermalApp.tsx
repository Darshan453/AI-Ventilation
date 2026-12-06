"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { computeKpis, fanKwSeries, workerMaxWbgtSeries, workerMeanSeries, type Kpis } from "@/lib/thermal/kpi";
import { PILOT_ZONE, SHIFTS, defaultScenarios } from "@/lib/thermal/pilot";
import { buildDomain, SHIELD_EFFECTIVENESS } from "@/lib/thermal/run";
import type { ScenarioConfig, ShedSpec } from "@/lib/thermal/types";
import { useLiveSim } from "@/lib/thermal/useLiveSim";
import { LivePanel } from "./LivePanel";
import { sampleCell, snapshotPair, useThermalSim } from "@/lib/thermal/useThermalSim";
import { EXCESS_MAX, EXCESS_MIN, LEGEND_STOPS, excessColor, hotShare, type LayerState } from "./FieldLayers";
import { ShiftChart } from "./ShiftChart";
import { ThermalScene, type CamGoal, type WalkerProbe } from "./ThermalScene";

const C_BASE = "#c97a12";
const C_RETRO = "#1f9fae";
const C_OUT = "#6b7c8c";

interface Settings {
  startHour: number;
  tMax: number;
  setpoint: number;
  vfd: boolean;
  extract: boolean;
  shields: boolean;
  dt: number;
}

const DEFAULT_SETTINGS: Settings = { startHour: 6, tMax: 37, setpoint: 0.8, vfd: true, extract: true, shields: true, dt: 20 };

function configsFor(s: Settings): ScenarioConfig[] {
  const [base, retro] = defaultScenarios(s.startHour, s.tMax);
  retro.setpoint = s.setpoint;
  retro.existingMode = s.vfd ? "vfd" : "on";
  retro.retrofitMode = s.extract ? (s.vfd ? "vfd" : "on") : null;
  retro.shields = s.shields;
  const parts = [s.vfd && "VFD control", s.extract && "targeted extract", s.shields && "radiant shields"].filter(Boolean);
  retro.name = `Retrofit · ${parts.length ? parts.join(" + ") : "no measures"}`;
  return [base, retro];
}

function clock(startHour: number, m: number) {
  const t = (startHour * 60 + m) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
}

const signed = (v: number, d = 1) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(d)}`;
const fmt = (v: number | undefined, d = 1) => (v === undefined || !Number.isFinite(v) ? "—" : v.toFixed(d));

function Delta({ a, b, d = 1, lowerIsBetter = true, unit = "", pct = false }: {
  a?: number; b?: number; d?: number; lowerIsBetter?: boolean; unit?: string; pct?: boolean;
}) {
  if (a === undefined || b === undefined || !Number.isFinite(a) || !Number.isFinite(b)) return <span className="tt-delta">—</span>;
  const diff = b - a;
  const better = lowerIsBetter ? diff < -1e-9 : diff > 1e-9;
  const worse = lowerIsBetter ? diff > 1e-9 : diff < -1e-9;
  const txt = pct && Math.abs(a) > 1e-6 ? `${diff > 0 ? "+" : ""}${((100 * diff) / a).toFixed(0)}%` : `${diff > 0 ? "+" : ""}${diff.toFixed(d)}${unit}`;
  return <span className={`tt-delta ${better ? "good" : worse ? "bad" : ""}`}>{diff < -1e-9 ? "▼ " : diff > 1e-9 ? "▲ " : ""}{txt}</span>;
}

export default function ThermalApp({ spec = PILOT_ZONE, startLive = false, onBack }: {
  spec?: ShedSpec; startLive?: boolean; onBack?: () => void;
}) {
  const SPEC = spec;
  const isPilot = spec === PILOT_ZONE;
  const [mode, setMode] = useState<"report" | "live">(startLive ? "live" : "report");
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [draft, setDraft] = useState<Settings>(DEFAULT_SETTINGS);
  const configs = useMemo(() => configsFor(settings), [settings]);
  const { scenarios, run, load } = useThermalSim(SPEC);
  const [viewIdx, setViewIdx] = useState(1);
  const [minute, setMinute] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(12);
  const [view, setView] = useState<"orbit" | "walk">("orbit");
  const [layers, setLayers] = useState<LayerState>({ slice: "worker", source: "model", particles: true, hotspots: true, zSlice: 17.5 });
  const probe = useRef<WalkerProbe>({ x: 4, z: 11.5 });
  const [probeRead, setProbeRead] = useState<{ T: number; ex: number; v: number; x: number; z: number } | null>(null);
  const [camGoal, setCamGoal] = useState<CamGoal | null>(null);
  const [tour, setTour] = useState<number | null>(null);

  useEffect(() => {
    if (mode !== "report") return;
    let cancelled = false;
    setMinute(0);
    (isPilot ? load(configs, settings.dt) : Promise.resolve(false)).then((ok) => { if (!ok && !cancelled) run(configs, settings.dt); });
    return () => { cancelled = true; };
  }, [configs, settings.dt, run, load, mode, isPilot]);

  const initialLive = useMemo(() => ({
    hour: 13, tMax: settings.tMax, shields: false, closed: [] as string[],
    speeds: Object.fromEntries(SPEC.fans.map((f) => [f.id, f.retrofit ? 0 : 1])),
  }), [SPEC, settings.tMax]);
  const liveSim = useLiveSim(mode === "live" ? SPEC : null, initialLive, configs[1]);

  const live = mode === "live" ? liveSim.live : scenarios[viewIdx] ?? null;
  const base = scenarios[0], retro = scenarios[1];
  const available = live ? Math.max(0, live.rows.length - 1) : 0;
  const shiftMin = settings ? 8 * 60 : 480;

  // playback
  const minuteRef = useRef(minute);
  minuteRef.current = minute;
  const availRef = useRef(available);
  availRef.current = available;
  useEffect(() => {
    if (!playing) return;
    let raf = 0, last = performance.now();
    const tick = (now: number) => {
      const dt = (now - last) / 1000; last = now;
      const next = Math.min(availRef.current, minuteRef.current + dt * speed);
      if (next !== minuteRef.current) setMinute(next);
      if (next >= shiftMin - 1) setPlaying(false);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, shiftMin]);

  // walker probe readout
  useEffect(() => {
    if (view !== "walk") { setProbeRead(null); return; }
    const id = setInterval(() => {
      if (!live) return;
      const pair = snapshotPair(live.snapshots, minuteRef.current);
      if (!pair) return;
      const { L: NX, W: NZ, H: NY } = SPEC;
      const { x, z } = probe.current;
      const T = sampleCell(pair.a.T, NX, NY, NZ, x, 1.5, z);
      const u = sampleCell(pair.a.U, NX, NY, NZ, x, 1.5, z), v = sampleCell(pair.a.V, NX, NY, NZ, x, 1.5, z), w = sampleCell(pair.a.W, NX, NY, NZ, x, 1.5, z);
      const row = live.rows[Math.min(live.rows.length - 1, Math.round(minuteRef.current))];
      setProbeRead({ T, ex: T - (row?.tOut ?? T), v: Math.hypot(u, v, w), x, z });
    }, 250);
    return () => clearInterval(id);
  }, [view, live]);

  const liveClosedKey = liveSim.controls.closed.join(",");
  const domain = useMemo(() => mode === "live"
    ? buildDomain(SPEC, true, liveSim.controls.shields, new Set(liveSim.controls.closed)).domain
    : buildDomain(SPEC, live?.config.retrofitMode != null, live?.config.shields ?? false).domain,
    // eslint-disable-next-line react-hooks/exhaustive-deps
  [SPEC, mode, live?.config.retrofitMode, live?.config.shields, liveSim.controls.shields, liveClosedKey]);

  // like-for-like KPIs over the minutes both scenarios have computed
  const common = Math.min(base?.rows.length ?? 0, retro?.rows.length ?? 0);
  const kBase: Kpis | null = useMemo(() => base ? computeKpis(SPEC, base.rows, common, base.config.hotspotExcess, shiftMin) : null, [base, common, shiftMin]);
  const kRetro: Kpis | null = useMemo(() => retro ? computeKpis(SPEC, retro.rows, common, retro.config.hotspotExcess, shiftMin) : null, [retro, common, shiftMin]);
  const hotArea = (sc: typeof base) => {
    if (!sc || !common) return undefined;
    const share = hotShare(SPEC, sc, common - 1, sc.config.hotspotExcess);
    const { L: NX, W: NZ, H: NY } = SPEC;
    const solid = domain.solid;
    let floor = 0, hot = 0;
    for (let k = 0; k < NZ; k++) for (let i = 0; i < NX; i++) {
      if (solid[i + NX * (1 + NY * k)]) continue;
      floor++; if (share[i + NX * k] >= 0.1) hot++;
    }
    return (100 * hot) / floor;
  };
  const snapKey = `${base?.snapshots.length}-${retro?.snapshots.length}-${common}`;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const areas = useMemo(() => [hotArea(base), hotArea(retro)], [snapKey]);

  const done = base?.status === "done" && retro?.status === "done";
  const thermalOk = kBase && kRetro &&
    kRetro.workerMeanWBGT <= kBase.workerMeanWBGT + 0.05 &&
    kRetro.workerExcess <= kBase.workerExcess + 0.05 &&
    (areas[1] ?? 0) <= (areas[0] ?? 0) + 0.5;
  const energySaved = kBase && kRetro ? kBase.fanKWh - kRetro.fanKWh : 0;

  const hotNodes = useMemo(() => {
    if (!live) return new Set<string>();
    const n = Math.max(1, Math.round(minute) + 1);
    const k = computeKpis(SPEC, live.rows, n, live.config.hotspotExcess, shiftMin);
    return new Set(k?.hotspotNodes ?? []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, Math.floor(minute / 5)]);

  const row = live?.rows[Math.min(available, Math.round(minute))];
  const outIdx = SPEC.sensors.findIndex((s) => s.role === "outdoor");

  const seriesT = [
    { id: "b", label: "Baseline", color: C_BASE, values: base ? workerMeanSeries(SPEC, base.rows) : [] },
    { id: "r", label: "Retrofit", color: C_RETRO, values: retro ? workerMeanSeries(SPEC, retro.rows) : [] },
    { id: "o", label: "Outdoor", color: C_OUT, dashed: true, values: base ? base.rows.map((r) => r.tOut) : [] },
  ];
  const seriesWB = [
    { id: "b", label: "Baseline", color: C_BASE, values: base ? workerMaxWbgtSeries(SPEC, base.rows) : [] },
    { id: "r", label: "Retrofit", color: C_RETRO, values: retro ? workerMaxWbgtSeries(SPEC, retro.rows) : [] },
  ];
  const seriesKW = [
    { id: "b", label: "Baseline", color: C_BASE, values: base ? fanKwSeries(base.rows) : [] },
    { id: "r", label: "Retrofit", color: C_RETRO, values: retro ? fanKwSeries(retro.rows) : [] },
  ];

  // ---------------------------------------------------------------- guided tour (captions read live KPIs)
  const OVERVIEW: CamGoal["pos"] = [41, 18.5, -9.5], OVERVIEW_T: CamGoal["target"] = [21, 1.0, 13.5];
  const MELT: CamGoal["pos"] = [21, 6.5, 5], MELT_T: CamGoal["target"] = [11, 0.8, 16.5];
  const SECTION: CamGoal["pos"] = [17, 5.5, -7], SECTION_T: CamGoal["target"] = [17, 4.2, 17.5];
  const pctE = kBase && kRetro ? (100 * (kRetro.fanKWh - kBase.fanKWh)) / Math.max(1e-6, kBase.fanKWh) : 0;
  const tourSteps = [
    { scn: 0, slice: "worker" as const, cam: [OVERVIEW, OVERVIEW_T], minute: 420,
      text: `Baseline — four wall exhaust fans run flat-out all shift. Shift A on a ${settings.tMax} °C day, simulated minute by minute on a 1 m 3D grid of the melt & pour bay.` },
    { scn: 0, slice: "worker" as const, cam: [MELT, MELT_T], minute: 420,
      text: `Red squares are hotspots: ≥ ${base?.config.hotspotExcess ?? 2} K above outdoor for ≥ 10% of the shift. Nodes ${kBase?.hotspotNodes.join(", ") || "—"} — furnace operator and pourer. Peak WBGT ${fmt(kBase?.workerMaxWBGT)} °C.` },
    { scn: 0, slice: "vertical" as const, cam: [SECTION, SECTION_T], minute: 420,
      text: "Section through the furnaces: the plume rises and pools under the roof. In this model, extra air changes barely reach the work zone — most of the heat load on the operators is radiant." },
    { scn: 1, slice: "vertical" as const, cam: [SECTION, SECTION_T], minute: 420,
      text: "Retrofit: aluminium radiant shields at furnace + pour, targeted roof extract over the melt, make-up air at the operators, and VFD control on worker-zone excess (40% interlocked minimum)." },
    { scn: 1, slice: "worker" as const, cam: [MELT, MELT_T], minute: 420,
      text: `Hotspot nodes now: ${kRetro?.hotspotNodes.join(", ") || "none"}. Peak WBGT ${fmt(kRetro?.workerMaxWBGT)} °C (was ${fmt(kBase?.workerMaxWBGT)}).` },
    { scn: 1, slice: "worker" as const, cam: [OVERVIEW, OVERVIEW_T], minute: 479,
      text: `Shift result: fan energy ${pctE >= 0 ? "+" : "−"}${Math.abs(pctE).toFixed(0)}% · peak WBGT ${signed((kRetro?.workerMaxWBGT ?? 0) - (kBase?.workerMaxWBGT ?? 0))} °C · hotspot floor ${fmt(areas[0], 0)}% → ${fmt(areas[1], 0)}%. ${thermalOk ? "The saving counts — no thermal metric got worse." : "The saving does not count — a thermal metric worsened."}` },
    { scn: 1, slice: "worker" as const, cam: [OVERVIEW, OVERVIEW_T], minute: 479,
      text: "Every number here is modelled on a representative layout. On site, the same pipeline reads real ESP32 nodes and calibrates this model before any before/after is claimed." },
  ];
  useEffect(() => {
    if (tour === null) return;
    if (tour >= tourSteps.length) { setTour(null); return; }
    const st = tourSteps[tour];
    setView("orbit");
    setPlaying(false);
    setViewIdx(st.scn);
    setLayers((l) => ({ ...l, slice: st.slice, source: "model", hotspots: true, particles: true, zSlice: 17.5 }));
    setMinute(Math.min(st.minute, Math.max(0, (scenarios[st.scn]?.rows.length ?? 1) - 1)));
    setCamGoal({ pos: st.cam[0] as CamGoal["pos"], target: st.cam[1] as CamGoal["target"], key: Date.now() });
    const id = setTimeout(() => setTour((t) => (t === null ? null : t + 1)), 8500);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tour]);

  const progress = (sc: typeof base) => sc
    ? (sc.status === "done" ? (sc.source === "precomputed" ? "precomputed" : "done") : sc.status === "error" ? "error" : `simulating ${Math.round(sc.progress * 100)}%`)
    : "";
  const dirty = JSON.stringify(draft) !== JSON.stringify(settings);

  return (
    <div className="tt-root">
      <div className="tt-stage">
        <ThermalScene spec={SPEC} domain={domain} live={live} minute={minute} layers={layers}
          cutaway={view === "orbit"} view={view} retrofit={live?.config.retrofitMode != null}
          shields={live?.config.shields ?? false} hotspotExcess={live?.config.hotspotExcess ?? 2}
          hotNodes={hotNodes} probe={probe} camGoal={camGoal} />

        <header className="tt-top">
          {onBack ? <button className="tt-back" onClick={onBack}>← Zones</button> : <Link href="/" className="tt-back">← VentTwin</Link>}
          <div>
            <div className="tt-title">{SPEC.name}</div>
            <div className="tt-sub">3D thermal twin · {SPEC.L}×{SPEC.W}×{SPEC.H} m · {SPEC.sensors.length - 1} nodes + outdoor · {SPEC.subtitle}</div>
          </div>
          <span className="tt-badge" title={SPEC.subtitle}>SIMULATION · {SPEC.plan ? "FROM YOUR PLAN" : "REPRESENTATIVE LAYOUT"}</span>
          <div className="tt-mode">
            <button className={mode === "live" ? "on" : ""} onClick={() => { setTour(null); setMode("live"); }}>Live</button>
            <button className={mode === "report" ? "on" : ""} onClick={() => setMode("report")}>Shift report</button>
          </div>
          {isPilot && mode === "report" && (
            <button className="tt-tour" disabled={!done} onClick={() => setTour(tour === null ? 0 : null)}>
              {tour === null ? "▶ Demo tour" : "■ Stop tour"}
            </button>
          )}
        </header>
        {tour !== null && tourSteps[tour] && (
          <div className="tt-caption">
            <span className="tt-caption-step">{tour + 1}/{tourSteps.length}</span>
            {tourSteps[tour].text}
          </div>
        )}

        <div className="tt-scn" hidden={mode === "live"}>
          {scenarios.map((sc, i) => (
            <button key={sc.config.id} className={`tt-scn-btn ${viewIdx === i ? "on" : ""}`} onClick={() => setViewIdx(i)}
              style={{ borderColor: viewIdx === i ? (i === 0 ? C_BASE : C_RETRO) : undefined }}>
              <i style={{ background: i === 0 ? C_BASE : C_RETRO }} />
              {sc.config.name}
              <small>{progress(sc)}</small>
            </button>
          ))}
        </div>

        <div className="tt-layers" hidden={tour !== null}>
          <div className="tt-row">
            {(["worker", "ceiling", "vertical", "off"] as const).map((m) => (
              <button key={m} className={layers.slice === m ? "on" : ""} onClick={() => setLayers({ ...layers, slice: m })}>
                {m === "worker" ? "1.5 m slice" : m === "ceiling" ? "8.5 m slice" : m === "vertical" ? "section" : "no slice"}
              </button>
            ))}
          </div>
          {layers.slice === "worker" && (
            <div className="tt-row">
              <button className={layers.source === "model" ? "on" : ""} onClick={() => setLayers({ ...layers, source: "model" })}>model field</button>
              <button className={layers.source === "sensors" ? "on" : ""} onClick={() => setLayers({ ...layers, source: "sensors" })}>sensors only (IDW)</button>
            </div>
          )}
          {layers.slice === "vertical" && (
            <div className="tt-row">
              <label className="tt-range">section z = {layers.zSlice.toFixed(1)} m
                <input type="range" min={0.5} max={SPEC.W - 0.5} step={0.5} value={layers.zSlice}
                  onChange={(e) => setLayers({ ...layers, zSlice: Number(e.target.value) })} />
              </label>
            </div>
          )}
          <div className="tt-row">
            <button className={layers.particles ? "on" : ""} onClick={() => setLayers({ ...layers, particles: !layers.particles })}>airflow</button>
            <button className={layers.hotspots ? "on" : ""} onClick={() => setLayers({ ...layers, hotspots: !layers.hotspots })}>hotspots</button>
            <button className={view === "walk" ? "on" : ""} onClick={() => setView(view === "walk" ? "orbit" : "walk")}>{view === "walk" ? "exit walk" : "walk in"}</button>
          </div>
          <div className="tt-scale">
            <div className="tt-scale-bar" style={{
              background: `linear-gradient(90deg, ${LEGEND_STOPS.map((k) => {
                const [r, g, b] = excessColor(k);
                return `rgb(${r},${g},${b}) ${(100 * (k - EXCESS_MIN)) / (EXCESS_MAX - EXCESS_MIN)}%`;
              }).join(",")})`,
            }} />
            <div className="tt-scale-lab">
              <span>−2</span><span>= outdoor</span><span>+4</span><span>+11 K</span>
            </div>
            <div className="tt-scale-cap">
              {layers.source === "sensors" && layers.slice === "worker"
                ? "Air minus outdoor · interpolated from worker-height nodes only"
                : "Air minus outdoor · model field (1 m grid)"} · red squares = hotspot ≥ {live?.config.hotspotExcess ?? 2} K for ≥ 10% of shift · airflow is simulated, 2× speed
            </div>
          </div>
        </div>

        {view === "walk" && (
          <div className="tt-walkhud">
            <div className="tt-k">AT YOU · 1.5 m · MODEL</div>
            {probeRead ? (
              <>
                <div className="tt-big">{probeRead.T.toFixed(1)}<small>°C</small></div>
                <div className="tt-line">{probeRead.ex >= 0 ? "+" : ""}{probeRead.ex.toFixed(1)} K vs outdoor · air {probeRead.v.toFixed(2)} m/s</div>
                <div className="tt-line faint">x {probeRead.x.toFixed(1)} · z {probeRead.z.toFixed(1)} m — WASD to move, drag to look, Shift to run</div>
              </>
            ) : <div className="tt-line">waiting for field…</div>}
          </div>
        )}

        <div className="tt-timeline" hidden={mode === "live"}>
          <button className="tt-play" onClick={() => {
            if (minute >= shiftMin - 1) setMinute(0);
            setPlaying(!playing);
          }}>{playing ? "❚❚" : "▶"}</button>
          <div className="tt-clock">
            <b>{clock(settings.startHour, minute)}</b>
            <span>outdoor {row ? row.tOut.toFixed(1) : "—"} °C</span>
          </div>
          <div className="tt-scrub">
            <div className="tt-scrub-avail" style={{ width: `${(100 * available) / (shiftMin - 1)}%` }} />
            <input type="range" min={0} max={shiftMin - 1} step={1} value={minute}
              onChange={(e) => { setMinute(Math.min(available, Number(e.target.value))); }} />
          </div>
          <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))} aria-label="Playback speed">
            {[4, 12, 30, 60].map((s) => <option key={s} value={s}>{s} min/s</option>)}
          </select>
        </div>
      </div>

      <aside className="tt-panel">
        {mode === "live" ? (
          <LivePanel spec={SPEC} live={liveSim.live} stats={liveSim.stats} controls={liveSim.controls} running={liveSim.running}
            setFan={liveSim.setFan} setOpening={liveSim.setOpening} setShields={liveSim.setShields} setHour={liveSim.setHour} pause={liveSim.pause} />
        ) : (<>
        <section className="tt-verdict">
          <div className="tt-k">PILOT RESULT · {SHIFTS.find((s) => s.startHour === settings.startHour)?.label ?? "shift"} · {SPEC.climate.hourly ? SPEC.climate.hourly.label : `hot day ${settings.tMax} °C`}</div>
          {kBase && kRetro ? (
            <>
              <div className="tt-hero">
                <div>
                  <span className="tt-hero-num">{energySaved >= 0 ? "−" : "+"}{Math.abs((100 * energySaved) / Math.max(1e-6, kBase.fanKWh)).toFixed(0)}%</span>
                  <span className="tt-hero-lab">fan energy</span>
                </div>
                <div>
                  <span className="tt-hero-num">{(kRetro.workerMaxWBGT - kBase.workerMaxWBGT >= 0 ? "+" : "−")}{Math.abs(kRetro.workerMaxWBGT - kBase.workerMaxWBGT).toFixed(1)}</span>
                  <span className="tt-hero-lab">peak WBGT, °C</span>
                </div>
                <div>
                  <span className="tt-hero-num">{fmt(areas[1], 0)}%</span>
                  <span className="tt-hero-lab">hotspot floor (was {fmt(areas[0], 0)}%)</span>
                </div>
              </div>
              <div className={`tt-rule ${thermalOk ? "ok" : "no"}`}>
                {thermalOk
                  ? `Energy saving counts — thermal conditions did not worsen (WBGT, excess heat, hotspot area all ≤ baseline).`
                  : `Energy saving does NOT count — at least one thermal metric worsened. Tighten the setpoint or add measures.`}
                {!done && <em> Provisional: {common} of {shiftMin} min simulated.</em>}
              </div>
            </>
          ) : <div className="tt-rule">Simulating both scenarios in parallel…</div>}
        </section>

        <section>
          <table className="tt-kpi">
            <thead><tr><th /><th style={{ color: C_BASE }}>Baseline</th><th style={{ color: C_RETRO }}>Retrofit</th><th>Δ</th></tr></thead>
            <tbody>
              <tr><td>Worker-zone air − outdoor</td><td>{fmt(kBase?.workerExcess)} K</td><td>{fmt(kRetro?.workerExcess)} K</td><td><Delta a={kBase?.workerExcess} b={kRetro?.workerExcess} unit=" K" /></td></tr>
              <tr><td>Worker-zone mean air</td><td>{fmt(kBase?.workerMeanT)} °C</td><td>{fmt(kRetro?.workerMeanT)} °C</td><td><Delta a={kBase?.workerMeanT} b={kRetro?.workerMeanT} /></td></tr>
              <tr><td>Mean WBGT (est.)</td><td>{fmt(kBase?.workerMeanWBGT)}</td><td>{fmt(kRetro?.workerMeanWBGT)}</td><td><Delta a={kBase?.workerMeanWBGT} b={kRetro?.workerMeanWBGT} /></td></tr>
              <tr><td>Peak WBGT (est.)</td><td>{fmt(kBase?.workerMaxWBGT)}</td><td>{fmt(kRetro?.workerMaxWBGT)}</td><td><Delta a={kBase?.workerMaxWBGT} b={kRetro?.workerMaxWBGT} /></td></tr>
              <tr><td>Hotspot floor area</td><td>{fmt(areas[0])}%</td><td>{fmt(areas[1])}%</td><td><Delta a={areas[0]} b={areas[1]} unit=" pt" /></td></tr>
              <tr><td>Hotspot nodes</td><td>{kBase?.hotspotNodes.join(" ") || "none"}</td><td>{kRetro?.hotspotNodes.join(" ") || "none"}</td><td /></tr>
              <tr><td>Mean ACH</td><td>{fmt(kBase?.meanACH)}</td><td>{fmt(kRetro?.meanACH)}</td><td><Delta a={kBase?.meanACH} b={kRetro?.meanACH} lowerIsBetter={false} /></td></tr>
              <tr><td>Fan energy so far</td><td>{fmt(kBase?.fanKWh, 1)} kWh</td><td>{fmt(kRetro?.fanKWh, 1)} kWh</td><td><Delta a={kBase?.fanKWh} b={kRetro?.fanKWh} pct /></td></tr>
              <tr><td>Mean CO₂ (N1, N4)</td><td>{fmt(kBase?.meanCO2, 0)} ppm</td><td>{fmt(kRetro?.meanCO2, 0)} ppm</td><td><Delta a={kBase?.meanCO2} b={kRetro?.meanCO2} d={0} /></td></tr>
            </tbody>
          </table>
        </section>

        <section>
          <ShiftChart title="Worker-zone mean air temperature" unit="°C" series={seriesT} minutes={shiftMin}
            cursor={minute} startHour={settings.startHour} onSeek={(m) => setMinute(Math.min(available, m))} />
          <ShiftChart title="Peak WBGT at workstations (estimate)" unit="°C" series={seriesWB} minutes={shiftMin}
            cursor={minute} startHour={settings.startHour} height={120} onSeek={(m) => setMinute(Math.min(available, m))} />
          <ShiftChart title="Fan power" unit="kW" series={seriesKW} minutes={shiftMin}
            cursor={minute} startHour={settings.startHour} height={110} onSeek={(m) => setMinute(Math.min(available, m))} />
        </section>

        <section className="tt-measures">
          <div className="tt-h">Retrofit measures</div>
          <label><input type="checkbox" checked={draft.vfd} onChange={(e) => setDraft({ ...draft, vfd: e.target.checked })} />
            VFD control of existing fans <small>on worker-zone excess over outdoor · 40% interlocked minimum</small></label>
          <label><input type="checkbox" checked={draft.extract} onChange={(e) => setDraft({ ...draft, extract: e.target.checked })} />
            {SPEC.plan
              ? <>Proposed high-level extracts <small>{SPEC.fans.filter((f) => f.proposed).map((f) => f.id).join(", ") || "none"} · sized by the advisor</small></>
              : <>Targeted roof extract over melt/pour + make-up air <small>RX-1, RX-2, MA-1</small></>}</label>
          <label><input type="checkbox" checked={draft.shields} onChange={(e) => setDraft({ ...draft, shields: e.target.checked })} />
            Radiant shields at furnaces + pour <small>assumed {Math.round(SHIELD_EFFECTIVENESS * 100)}% interception — verify on site</small></label>
          <label className="tt-range">Control setpoint: {draft.setpoint.toFixed(1)} K above outdoor
            <input type="range" min={0.4} max={2.5} step={0.1} value={draft.setpoint} onChange={(e) => setDraft({ ...draft, setpoint: Number(e.target.value) })} />
          </label>
          <div className="tt-row2">
            <label>Shift
              <select value={draft.startHour} onChange={(e) => setDraft({ ...draft, startHour: Number(e.target.value) })}>
                {SHIFTS.map((s) => <option key={s.id} value={s.startHour}>{s.label}</option>)}
              </select>
            </label>
            <label>{SPEC.climate.hourly ? "Weather (real, hourly)" : "Hot-day max"}
              <select value={draft.tMax} disabled={!!SPEC.climate.hourly} onChange={(e) => setDraft({ ...draft, tMax: Number(e.target.value) })}>
                {[32, 35, 37, 40, 42].map((t) => <option key={t} value={t}>{t} °C</option>)}
              </select>
            </label>
            <label>Fidelity
              <select value={draft.dt} onChange={(e) => setDraft({ ...draft, dt: Number(e.target.value) })}>
                <option value={20}>fast · dt 20 s</option>
                <option value={10}>fine · dt 10 s</option>
              </select>
            </label>
          </div>
          <button className="tt-run" disabled={!dirty} onClick={() => { setSettings(draft); setPlaying(true); }}>
            {dirty ? "Re-run both scenarios" : "Up to date"}
          </button>
        </section>

        <section>
          <div className="tt-h">Nodes at {clock(settings.startHour, minute)} · {live?.config.id === "baseline" ? "baseline" : "retrofit"}</div>
          <table className="tt-nodes">
            <thead><tr><th>Node</th><th>Role</th><th>°C</th><th>Δout</th><th>RH</th><th>m/s</th><th>WBGT</th></tr></thead>
            <tbody>
              {SPEC.sensors.map((s, i) => (
                <tr key={s.id} className={hotNodes.has(s.id) ? "hot" : ""}>
                  <td title={s.label}>{s.id}</td>
                  <td>{s.role}</td>
                  <td>{row ? row.T[i].toFixed(1) : "—"}</td>
                  <td>{row && i !== outIdx ? `${row.T[i] - row.tOut >= 0 ? "+" : ""}${(row.T[i] - row.tOut).toFixed(1)}` : "—"}</td>
                  <td>{row ? row.RH[i].toFixed(0) : "—"}</td>
                  <td>{row && i !== outIdx ? row.V[i].toFixed(2) : "—"}</td>
                  <td>{row && Number.isFinite(row.WBGT[i]) ? row.WBGT[i].toFixed(1) : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="tt-notes">
          <div className="tt-h">What this is — and is not</div>
          <p>A coarse 3D buoyant-airflow and heat model (1 m grid, Boussinesq, pressure projection, stack effect through openings,
            fans as fixed-flux boundaries, global energy balance enforced each step). It is a <b>screening model, not validated CFD</b>,
            and the zone is a <b>representative layout</b> until the Plant 4/5 survey replaces it.</p>
          <p>Every number here is modelled. On site the same pipeline reads real ESP32 nodes and the twin is calibrated against them
            (heat-source powers and opening coefficients fitted to measured temperatures) before any before/after is claimed.</p>
          {done && (
            <p className="faint">Compute: baseline {fmt((base.computeMs ?? 0) / 1000, 0)} s, retrofit {fmt((retro.computeMs ?? 0) / 1000, 0)} s ·
              dt {base.dt} s · mean energy-balance correction {fmt(((base.meanCorrection ?? 0) * 100), 1)}% / {fmt(((retro.meanCorrection ?? 0) * 100), 1)}% per step.</p>
          )}
        </section>
        </>)}
      </aside>
    </div>
  );
}
