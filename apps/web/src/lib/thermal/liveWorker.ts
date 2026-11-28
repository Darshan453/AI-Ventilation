/// <reference lib="webworker" />
// Live mode: steps the solver continuously at a fixed clock hour and streams the field ~4×/s.
// Fans, doors, shields and the hour can be changed while it runs; the field responds within seconds.
import { buildDomain, irradianceAt, sampleSensors } from "./run";
import { outdoorAt, roofAt } from "./physics";
import { ThermalSolver } from "./solver";
import type { FanSample, ShedSpec } from "./types";

type Msg =
  | { type: "init"; spec: ShedSpec; hour: number; tMax: number; shields: boolean; speeds: Record<string, number>; closed: string[] }
  | { type: "fan"; id: string; speed: number }
  | { type: "opening"; id: string; open: boolean }
  | { type: "shields"; on: boolean }
  | { type: "hour"; hour: number }
  | { type: "spec"; spec: ShedSpec; speeds: Record<string, number> }
  | { type: "pause" } | { type: "resume" };

const ctx = self as unknown as DedicatedWorkerGlobalScope;
const DT = 10;

let spec: ShedSpec | null = null;
let solver: ThermalSolver | null = null;
let fanIds: string[] = [];
let speeds: Record<string, number> = {};
let closed = new Set<string>();
let shields = false;
let hour = 13, tMax = 37;
let running = false;
let simSeconds = 0;
let irr: number[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

function rebuild(fresh: boolean) {
  if (!spec) return;
  const { domain, fanIds: ids } = buildDomain(spec, true, shields, closed);
  fanIds = ids;
  if (fresh || !solver) {
    solver = new ThermalSolver(domain);
    const t = outdoorAt(spec.climate, hour, tMax);
    solver.init(t + 2, t);
    simSeconds = 0;
  } else solver.rebuild(domain);
  irr = spec.sensors.map((s) => (s.role === "outdoor" ? 0 : irradianceAt(spec!, s.x, s.y, s.z, shields)));
  applyConditions();
}

function applyConditions() {
  if (!solver || !spec) return;
  solver.tOut = outdoorAt(spec.climate, hour, tMax);
  solver.roofWm2 = roofAt(spec.climate, hour);
  fanIds.forEach((id, i) => { solver!.fanSpeed[i] = speeds[id] ?? 0; });
}

function post(stepsPerSec: number) {
  if (!solver || !spec) return;
  const snap = solver.snapshot();
  const { T, RH, CO2, V, WB } = sampleSensors(spec, solver, irr, spec.climate.wGkg);
  const fans: FanSample[] = fanIds.map((id) => {
    const f = spec!.fans.find((x) => x.id === id)!;
    const sp = speeds[id] ?? 0;
    return { speed: sp, kw: sp > 0 ? f.kw * sp ** 3 : 0 };
  });
  const row = {
    minute: 0, tOut: solver.tOut, T, RH, CO2, V, WBGT: WB, fans,
    ach: (solver.outflow * 3600) / solver.fluidVolume, ctrlT: 0,
  };
  ctx.postMessage(
    { type: "frame", snap: { minute: 0, ...snap }, row, simSeconds, simMinPerSec: (stepsPerSec * DT) / 60, envLoss: solver.envLoss, outHeat: solver.outHeat, heatIn: solver.heatIn },
    [snap.T.buffer, snap.U.buffer, snap.V.buffer, snap.W.buffer],
  );
}

function loop() {
  if (!running || !solver) return;
  const t0 = performance.now();
  let n = 0;
  while (performance.now() - t0 < 220) { solver.step(DT); simSeconds += DT; n++; }
  post(n / ((performance.now() - t0) / 1000));
  timer = setTimeout(loop, 0);
}

ctx.onmessage = (ev: MessageEvent<Msg>) => {
  const m = ev.data;
  switch (m.type) {
    case "init":
      spec = m.spec; hour = m.hour; tMax = m.tMax; shields = m.shields; speeds = { ...m.speeds }; closed = new Set(m.closed);
      rebuild(true);
      running = true;
      if (timer) clearTimeout(timer);
      loop();
      break;
    case "fan": speeds[m.id] = m.speed; applyConditions(); break;
    case "opening": if (m.open) closed.delete(m.id); else closed.add(m.id); rebuild(false); break;
    case "shields": shields = m.on; rebuild(false); break;
    case "hour": hour = m.hour; applyConditions(); break;
    // geometry/fans changed while running (e.g. a fan placed by hand): rebuild, keep the current field
    case "spec": spec = m.spec; speeds = { ...speeds, ...m.speeds }; rebuild(false); break;
    case "pause": running = false; break;
    case "resume": if (!running) { running = true; loop(); } break;
  }
};
