import { AIR, OPEN, SOLID, SPACE, ThermalSolver, WALL, type FaceFan, type SolverDomain } from "./solver";
import { WBGT_LIMIT, globeRise, outdoorAt, rhFromW, roofAt, wbgtEstimate } from "./physics";
import type {
  FanMode, FanSample, MinuteRow, Patch, ScenarioConfig, ScenarioResult, ScenarioSummary, ShedSpec, Snapshot,
} from "./types";

export const DEFAULT_DT = 20; // s
const SPINUP_MIN = 60;
const SNAPSHOT_EVERY = 10; // minutes
/** CO₂ exhaled per worker at heavy work, m³/s. */
const CO2_PER_WORKER = 9e-6;
/** Indoor moisture pick-up over outdoor (people, quench), g/kg. */
const INDOOR_W_GAIN = 0.6;
/** Share of radiant output absorbed by floor/equipment near the source and re-released as convection at floor level. */
const RADIANT_TO_FLOOR = 0.5;
const RADIANT_RADIUS = 7;
/** Share of roof solar gain radiated down and re-released at floor level. */
const ROOF_TO_FLOOR = 0.35;
/** Assumed share of radiant output a furnace/pour heat shield intercepts (typical 0.5–0.8; verify on site). */
export const SHIELD_EFFECTIVENESS = 0.6;
const SHIELDED_KINDS = new Set(["furnace", "pouring"]);

/** Radiant output that still reaches the work zone, W. */
export function effectiveRadiant(src: ShedSpec["sources"][number], shields: boolean): number {
  return shields && SHIELDED_KINDS.has(src.kind) ? src.radW * (1 - SHIELD_EFFECTIVENESS) : src.radW;
}

interface FanRuntime {
  mode: FanMode;
  running: boolean;
  speed: number;
}

/** Rasterise the spec onto the 1 m grid. Retrofit fans exist only when the scenario installs them. */
export function buildDomain(spec: ShedSpec, installRetrofit: boolean, shields = false, closed: Set<string> = new Set()):
  { domain: SolverDomain; fanIds: string[] } {
  const NX = spec.L, NY = spec.H, NZ = spec.W;
  const solid = new Uint8Array(NX * NY * NZ);
  const cellType = spec.grid ? new Uint8Array(spec.grid.cellType) : new Uint8Array(NX * NY * NZ);
  const spaceExcess = spec.grid ? new Float32Array(spec.grid.spaceExcess) : new Float32Array(NX * NY * NZ);
  for (const o of spec.openings) if (o.cells && closed.has(o.id)) for (const q of o.cells) cellType[q] = SOLID;
  const heat = new Float32Array(NX * NY * NZ);
  const co2 = new Float32Array(NX * NY * NZ);
  const c = (i: number, j: number, k: number) => i + NX * (j + NY * k);

  for (const o of spec.obstacles) {
    for (let k = Math.max(0, o.box.z0); k < Math.min(NZ, o.box.z1); k++)
      for (let j = Math.max(0, o.box.y0); j < Math.min(NY, o.box.y1); j++)
        for (let i = Math.max(0, o.box.x0); i < Math.min(NX, o.box.x1); i++) if (cellType[c(i, j, k)] === AIR) cellType[c(i, j, k)] = SOLID;
  }
  for (let q = 0; q < solid.length; q++) solid[q] = cellType[q] === SOLID ? 1 : 0;
  for (const s of spec.sources) {
    // A shield absorbs part of the radiant output and convects ~half of it into the plume at the source.
    const shieldConv = shields && SHIELDED_KINDS.has(s.kind) ? 0.5 * s.radW * SHIELD_EFFECTIVENESS : 0;
    let cells: number[] = [];
    const collect = (b: { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number }, skipInner: boolean) => {
      const out: number[] = [];
      for (let k = Math.max(0, b.z0); k < Math.min(NZ, b.z1); k++)
        for (let j = Math.max(0, b.y0); j < Math.min(NY, b.y1); j++)
          for (let i = Math.max(0, b.x0); i < Math.min(NX, b.x1); i++) {
            if (skipInner && i >= s.box.x0 && i < s.box.x1 && k >= s.box.z0 && k < s.box.z1 && j < s.box.y1) continue;
            if (cellType[c(i, j, k)] === AIR) out.push(c(i, j, k));
          }
      return out;
    };
    cells = collect(s.box, false);
    // Solid equipment body: release the heat into the 1-cell air shell around (and above) it.
    if (!cells.length) cells = collect({ x0: s.box.x0 - 1, x1: s.box.x1 + 1, y0: s.box.y0, y1: s.box.y1 + 1, z0: s.box.z0 - 1, z1: s.box.z1 + 1 }, true);
    for (const cell of cells) heat[cell] += (s.convW + shieldConv) / Math.max(1, cells.length);
  }
  // Radiant output warms the floor and nearby equipment, which release it as convection at floor level.
  for (const s of spec.sources) {
    const radW = effectiveRadiant(s, shields);
    if (radW <= 0) continue;
    const cx = (s.box.x0 + s.box.x1) / 2, cz = (s.box.z0 + s.box.z1) / 2;
    const cells: { cell: number; w: number }[] = [];
    let wsum = 0;
    for (let k = 0; k < NZ; k++)
      for (let i = 0; i < NX; i++) {
        const dx = Math.max(0, Math.abs(i + 0.5 - cx) - (s.box.x1 - s.box.x0) / 2);
        const dz = Math.max(0, Math.abs(k + 0.5 - cz) - (s.box.z1 - s.box.z0) / 2);
        const d2 = dx * dx + dz * dz;
        if (d2 > RADIANT_RADIUS * RADIANT_RADIUS || cellType[c(i, 0, k)] !== AIR) continue;
        const w = 1 / (1 + d2);
        cells.push({ cell: c(i, 0, k), w }); wsum += w;
      }
    for (const q of cells) heat[q.cell] += (RADIANT_TO_FLOOR * radW * q.w) / wsum;
  }
  for (const st of spec.stations) {
    const i = Math.min(NX - 1, Math.floor(st.x)), k = Math.min(NZ - 1, Math.floor(st.z));
    if (cellType[c(i, 1, k)] !== AIR) continue;
    co2[c(i, 1, k)] += CO2_PER_WORKER;
    heat[c(i, 1, k)] += 180; // metabolic + local
  }

  const bx0 = new Int16Array(NY * NZ).fill(WALL);
  const bx1 = new Int16Array(NY * NZ).fill(WALL);
  const bz0 = new Int16Array(NX * NY).fill(WALL);
  const bz1 = new Int16Array(NX * NY).fill(WALL);
  const broof = new Int16Array(NX * NZ).fill(WALL);

  const paint = (p: Patch, code: number): number => {
    let n = 0;
    const a0 = Math.round(p.a0), a1 = Math.round(p.a1), b0 = Math.round(p.b0), b1 = Math.round(p.b1);
    for (let a = a0; a < a1; a++)
      for (let b = b0; b < b1; b++) {
        if (p.side === "x0" || p.side === "x1") {
          if (a < 0 || a >= NZ || b < 0 || b >= NY) continue;
          (p.side === "x0" ? bx0 : bx1)[b + NY * a] = code; n++;
        } else if (p.side === "z0" || p.side === "z1") {
          if (a < 0 || a >= NX || b < 0 || b >= NY) continue;
          (p.side === "z0" ? bz0 : bz1)[a + NX * b] = code; n++;
        } else {
          if (a < 0 || a >= NX || b < 0 || b >= NZ) continue;
          broof[a + NX * b] = code; n++;
        }
      }
    return n;
  };

  for (const o of spec.openings) if (!o.cells && !closed.has(o.id)) paint(o, OPEN);
  const fans: SolverDomain["fans"] = [];
  const fanIds: string[] = [];
  const faceFans: FaceFan[] = [];
  for (const f of spec.fans) {
    if (f.retrofit && !installRetrofit) continue;
    const idx = fans.length;
    let faces = 0;
    if (f.wallFaces?.length) {
      for (const wf of f.wallFaces) faceFans.push({ fan: idx, ...wf });
      faces = f.wallFaces.length;
    } else faces = paint(f, idx);
    fans.push({ kind: f.kind, faces: Math.max(1, faces), flow: f.flow });
    fanIds.push(f.id);
  }
  return {
    domain: { NX, NY, NZ, solid, cellType, spaceExcess, bx0, bx1, bz0, bz1, broof, fans, faceFans, heat, co2, roofToFloor: ROOF_TO_FLOOR },
    fanIds,
  };
}

/** Radiant irradiance at a point from all radiant sources (isotropic point-source approximation), W/m². */
/** Read every sensor node from the current solver state (WBGT estimated at worker nodes). */
export function sampleSensors(spec: ShedSpec, solver: ThermalSolver, sensorIrr: number[], wOut: number) {
  const n = spec.sensors.length;
  const T = new Float32Array(n), RH = new Float32Array(n), CO2 = new Float32Array(n);
  const V = new Float32Array(n), WB = new Float32Array(n).fill(NaN);
  const roofExcess = solver.roofWm2 / 5; // roof underside excess over air, K (rough)
  spec.sensors.forEach((s, i) => {
    if (s.role === "outdoor") {
      T[i] = solver.tOut; RH[i] = rhFromW(solver.tOut, wOut); CO2[i] = solver.cOut; V[i] = 0;
      return;
    }
    T[i] = solver.temperatureAt(s.x, s.y, s.z);
    RH[i] = rhFromW(T[i], wOut + INDOOR_W_GAIN);
    CO2[i] = solver.co2At(s.x, s.y, s.z);
    V[i] = solver.speedAt(s.x, s.y, s.z);
    if (s.role === "worker") {
      // Roof radiant contribution: upper hemisphere sees the hot sheet roof (view ≈ 0.5).
      const eRoof = 0.5 * 4 * 5.67e-8 * (T[i] + 273.15) ** 3 * roofExcess * 4;
      const tg = T[i] + globeRise(sensorIrr[i] + eRoof, V[i]);
      WB[i] = wbgtEstimate(T[i], RH[i], tg, V[i]);
    }
  });
  return { T, RH, CO2, V, WB };
}

export function irradianceAt(spec: ShedSpec, x: number, y: number, z: number, shields: boolean): number {
  let e = 0;
  for (const s of spec.sources) {
    const radW = effectiveRadiant(s, shields);
    if (radW <= 0) continue;
    const cx = Math.max(s.box.x0, Math.min(s.box.x1, x));
    const cy = Math.max(s.box.y0, Math.min(s.box.y1, y));
    const cz = Math.max(s.box.z0, Math.min(s.box.z1, z));
    const d2 = Math.max(1, (x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2);
    e += radW / (4 * Math.PI * d2);
  }
  return e;
}

export type Progress = (fraction: number, label: string) => void;

export interface RunOptions {
  dt?: number;
  onProgress?: Progress;
  /** Called with each new snapshot + the rows so far, so playback can start before the run ends. */
  onPartial?: (snap: Snapshot, rows: MinuteRow[]) => void;
}

export function runScenario(spec: ShedSpec, cfg: ScenarioConfig, opts: RunOptions = {}): ScenarioResult {
  const { onProgress, onPartial } = opts;
  const DT = opts.dt ?? DEFAULT_DT;
  const STEPS_PER_MIN = Math.max(1, Math.round(60 / DT));
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const installRetrofit = cfg.retrofitMode !== null;
  const { domain, fanIds } = buildDomain(spec, installRetrofit, cfg.shields);
  const solver = new ThermalSolver(domain);
  const { NX, NY, NZ } = domain;
  const fanSpecs = fanIds.map((id) => spec.fans.find((f) => f.id === id)!);
  const runtime: FanRuntime[] = fanSpecs.map((f) => ({
    mode: f.retrofit ? (cfg.retrofitMode ?? "off") : cfg.existingMode,
    running: false,
    speed: 0,
  }));

  const workerIdx = spec.sensors.map((s, i) => (s.role === "worker" ? i : -1)).filter((i) => i >= 0);
  const sensorWork = spec.sensors.map((s) => {
    if (s.role !== "worker") return null;
    let best = spec.stations[0];
    let bd = Infinity;
    for (const st of spec.stations) {
      const d = (st.x - s.x) ** 2 + (st.z - s.z) ** 2;
      if (d < bd) { bd = d; best = st; }
    }
    return best.work;
  });
  const sensorIrr = spec.sensors.map((s) => (s.role === "outdoor" ? 0 : irradianceAt(spec, s.x, s.y, s.z, cfg.shields)));

  const hour = (minuteFromStart: number) => cfg.startHour + minuteFromStart / 60;
  const wOut = spec.climate.wGkg;

  const tStart = outdoorAt(spec.climate, hour(-SPINUP_MIN), cfg.tMax);
  solver.init(tStart + 3, tStart);

  /** Mean worker-height temperature minus outdoor (the controlled variable), K. */
  const controlT = () => {
    let s = 0;
    for (const i of workerIdx) {
      const n = spec.sensors[i];
      s += solver.temperatureAt(n.x, n.y, n.z);
    }
    return s / workerIdx.length - solver.tOut;
  };

  const updateFans = (ctrl: number): FanSample[] => {
    const lo = cfg.setpoint - cfg.band / 2, hi = cfg.setpoint + cfg.band / 2;
    return runtime.map((rt, idx) => {
      const f = fanSpecs[idx];
      let speed = 0;
      const floor = cfg.minSpeed;
      if (rt.mode === "on") speed = 1;
      else if (rt.mode === "off") speed = 0;
      else {
        if (!rt.running && ctrl >= hi) rt.running = true;
        else if (rt.running && ctrl <= lo) rt.running = false;
        if (rt.mode === "relay") speed = rt.running ? 1 : 0;
        else speed = rt.running ? Math.min(1, floor + ((1 - floor) * (ctrl - lo)) / (2 * cfg.band)) : floor;
        // Safety interlock: occupied-shift minimum ventilation, enforced below the app.
        if (rt.mode === "relay" && !rt.running && floor > 0) speed = 0;
        speed = Math.max(speed, rt.mode === "vfd" ? floor : 0);
      }
      // Smooth VFD ramp (no step changes faster than ~20%/min).
      if (rt.mode === "vfd" && Math.abs(speed - rt.speed) > 0.2 && speed > 0 && rt.speed > 0) {
        speed = rt.speed + Math.sign(speed - rt.speed) * 0.2;
      }
      rt.speed = speed;
      solver.fanSpeed[idx] = speed;
      const drive = rt.mode === "vfd" ? 1 / 0.96 : 1;
      return { speed, kw: speed > 0 ? f.kw * speed ** 3 * drive : 0 };
    });
  };

  const rows: MinuteRow[] = [];
  const snapshots: Snapshot[] = [];
  const totalMin = cfg.hours * 60;
  const hotCount = new Float32Array(NX * NZ);
  let fans: FanSample[] = updateFans(controlT());
  let corrSum = 0, corrN = 0;

  for (let m = -SPINUP_MIN; m < totalMin; m++) {
    const h = hour(m);
    solver.tOut = outdoorAt(spec.climate, h, cfg.tMax);
    solver.roofWm2 = roofAt(spec.climate, h);
    const ctrl = controlT();
    fans = updateFans(ctrl);
    let outSum = 0, corr = 0;
    for (let s = 0; s < STEPS_PER_MIN; s++) {
      solver.step(DT);
      outSum += solver.outflow;
      corr += Math.abs(solver.correction - 1);
    }
    corrSum += corr / STEPS_PER_MIN; corrN++;
    if (m < 0) {
      if (onProgress && m % 10 === 0) onProgress(((m + SPINUP_MIN) / (SPINUP_MIN + totalMin)), "spin-up");
      continue;
    }

    const { T, RH, CO2, V, WB } = sampleSensors(spec, solver, sensorIrr, wOut);
    rows.push({
      minute: m, tOut: solver.tOut, T, RH, CO2, V, WBGT: WB, fans,
      ach: ((outSum / STEPS_PER_MIN) * 3600) / solver.fluidVolume, ctrlT: ctrl,
    });

    // Worker-height (1.5 m = cell j=1 centre) hotspot accounting.
    for (let k = 0; k < NZ; k++)
      for (let i = 0; i < NX; i++) {
        if (domain.cellType ? domain.cellType[i + NX * (1 + NY * k)] !== AIR : domain.solid[i + NX * (1 + NY * k)]) continue;
        if (solver.T[solver.pi(i, 1, k)] - solver.tOut >= cfg.hotspotExcess) hotCount[i + NX * k] += 1;
      }

    if (m % SNAPSHOT_EVERY === 0 || m === totalMin - 1) {
      const snap = { minute: m, ...solver.snapshot() };
      snapshots.push(snap);
      onPartial?.(snap, rows);
    }
    if (onProgress && m % 10 === 0) onProgress((m + SPINUP_MIN) / (SPINUP_MIN + totalMin), "simulating shift");
  }

  const hotMap = new Float32Array(NX * NZ);
  for (let q = 0; q < hotMap.length; q++) hotMap[q] = hotCount[q] / totalMin;

  const summary = summarise(spec, cfg, rows, hotMap, domain, sensorWork);
  const t1 = typeof performance !== "undefined" ? performance.now() : Date.now();
  onProgress?.(1, "done");
  return { config: cfg, grid: { NX, NY, NZ }, rows, snapshots, hotMap, summary, computeMs: t1 - t0, dt: DT, meanCorrection: corrSum / Math.max(1, corrN) };
}

function summarise(
  spec: ShedSpec, cfg: ScenarioConfig, rows: MinuteRow[], hotMap: Float32Array,
  domain: SolverDomain, sensorWork: ("moderate" | "heavy" | null)[],
): ScenarioSummary {
  const workers = spec.sensors.map((s, i) => (s.role === "worker" ? i : -1)).filter((i) => i >= 0);
  const outdoor = spec.sensors.findIndex((s) => s.role === "outdoor");
  let sumT = 0, maxT = -Infinity, sumWB = 0, maxWB = -Infinity, over = 0, sumV = 0, sumCO2 = 0, nCO2 = 0, sumDelta = 0;
  for (const r of rows) {
    for (const i of workers) {
      sumT += r.T[i]; if (r.T[i] > maxT) maxT = r.T[i];
      sumWB += r.WBGT[i]; if (r.WBGT[i] > maxWB) maxWB = r.WBGT[i];
      const lim = WBGT_LIMIT[sensorWork[i] ?? "moderate"];
      if (r.WBGT[i] > lim) over++;
      sumV += r.V[i];
      sumDelta += r.T[i] - (outdoor >= 0 ? r.T[outdoor] : r.tOut);
    }
    spec.sensors.forEach((s, i) => { if (s.co2) { sumCO2 += r.CO2[i]; nCO2++; } });
  }
  const nw = rows.length * workers.length;
  const nodeHotShare = spec.sensors.map((_, i) => rows.filter((r) => r.T[i] - r.tOut >= cfg.hotspotExcess).length / rows.length);
  const nodeOverSite = spec.sensors.map((_, i) => rows.filter((r) => r.T[i] > cfg.hotspotC).length / rows.length);
  const hotspotNodes = spec.sensors
    .filter((s, i) => (s.role === "worker" || s.role === "heat") && nodeHotShare[i] >= 0.1)
    .map((s) => s.id);
  let floor = 0, hot = 0;
  const { NX, NY, NZ } = domain;
  for (let k = 0; k < NZ; k++)
    for (let i = 0; i < NX; i++) {
      if (domain.cellType ? domain.cellType[i + NX * (1 + NY * k)] !== AIR : domain.solid[i + NX * (1 + NY * k)]) continue;
      floor++;
      if (hotMap[i + NX * k] >= 0.1) hot++;
    }
  const fanKWh = rows.reduce((a, r) => a + r.fans.reduce((b, f) => b + f.kw, 0) / 60, 0);
  return {
    workerMeanT: sumT / nw,
    workerMaxT: maxT,
    workerMeanWBGT: sumWB / nw,
    workerMaxWBGT: maxWB,
    minutesOverWBGT: over / workers.length,
    hotspotAreaPct: (100 * hot) / floor,
    hotspotNodes,
    nodeHotShare,
    nodeOverSite,
    workerExcess: sumDelta / nw,
    meanACH: rows.reduce((a, r) => a + r.ach, 0) / rows.length,
    fanKWh,
    meanCO2: nCO2 ? sumCO2 / nCO2 : NaN,
    meanIndoorOutdoorDelta: sumDelta / nw,
    workerMeanSpeed: sumV / nw,
  };
}
