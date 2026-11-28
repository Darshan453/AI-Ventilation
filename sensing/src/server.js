// Testbed backbone: real MQTT broker, Node ingestion service, Postgres engine,
// REST for the UI. This is the write-up's pipeline with simulated ESP32 nodes;
// nothing here is claimed as plant measurement.
import { createServer } from "node:net";
import Aedes from "aedes";
import mqtt from "mqtt";
import express from "express";
import cors from "cors";
import { NODES, PILOT, SHIFTS } from "./config.js";
import {
  countReadings,
  insertReadings,
  latestReadings,
  lastClock,
  loadFanSamples,
  loadReadings,
  recentFanEvents,
  resetAll,
} from "./db.js";
import { achFromMean, hotspotReport, shiftOf } from "./rules.js";
import { Controller } from "./controller.js";
import { Simulator } from "./sim.js";

const REST_PORT = Number(process.env.SENSING_PORT ?? 8020);
const MQTT_PORT = Number(process.env.MQTT_PORT ?? 1883);
const OCCUPIED_ROLES = new Set(["worker", "heat"]);

const broker = await Aedes.createBroker();
const mqttServer = createServer(broker.handle);
await new Promise((resolve, reject) => {
  mqttServer.once("error", reject);
  mqttServer.listen(MQTT_PORT, "127.0.0.1", resolve);
});
console.log(`[mqtt] broker listening on ${MQTT_PORT}`);

const app = express();
app.use(cors({ origin: true }));
app.use(express.json());

const controller = new Controller();
const simulator = new Simulator();

// --- ingestion -------------------------------------------------------------
const buffer = [];
let ingestCount = 0;
let lastIngestTs = null;

const ingest = await mqtt.connectAsync("mqtt://127.0.0.1:1883", {
  clientId: "venttwin-ingest",
  reconnectPeriod: 1000,
});
await ingest.subscribeAsync("venttwin/pilot/+/reading", { qos: 0 });
ingest.on("message", (_topic, payload) => {
  try {
    const r = JSON.parse(payload.toString());
    if (!r.node_id || typeof r.temp_c !== "number") return;
    buffer.push({ ...r, ts: new Date().toISOString() });
    lastIngestTs = new Date().toISOString();
  } catch {
    /* malformed reading dropped */
  }
});

async function flush() {
  if (!buffer.length) return;
  const rows = buffer.splice(0, buffer.length);
  try {
    await insertReadings(rows);
    ingestCount += rows.length;
  } catch (err) {
    console.error("[ingest] write failed:", err.message);
  }
}
setInterval(flush, 500);

// --- startup ---------------------------------------------------------------
await controller.connect();

const existing = await lastClock();
if (!existing) {
  console.log("[db] seeding baseline days D-2, D-1 (fan off)");
  await simulator.seed(PILOT.start_day, PILOT.control_from_day);
  simulator.seek(PILOT.control_from_day, 0);
} else {
  console.log(`[db] resuming at D${existing.sim_day} ${existing.sim_min}`);
  simulator.seek(existing.sim_day, existing.sim_min + PILOT.tick_sim_minutes);
}
await simulator.connect();
simulator.start();

// --- reporting -------------------------------------------------------------
function shiftSlices(rows, samples) {
  const slices = new Map();
  const touch = (key, day, shift) => {
    if (!slices.has(key)) {
      slices.set(key, { day, shift, temps: [], above: 0, total: 0, kwh: 0 });
    }
    return slices.get(key);
  };
  for (const r of rows) {
    const shift = shiftOf(r.sim_min);
    if (!shift) continue;
    const s = touch(`${r.sim_day}:${shift}`, r.sim_day, shift);
    s.temps.push(r.temp_c);
    s.total += PILOT.tick_sim_minutes;
    if (r.temp_c > PILOT.threshold_c) s.above += PILOT.tick_sim_minutes;
  }
  for (const smp of samples) {
    const shift = shiftOf(smp.sim_min);
    if (!shift) continue;
    const s = touch(`${smp.sim_day}:${shift}`, smp.sim_day, shift);
    s.kwh += (smp.kw * PILOT.tick_sim_minutes) / 60;
  }
  return [...slices.values()]
    .sort((a, b) => a.day - b.day || a.shift.localeCompare(b.shift))
    .map((s) => ({
      day: s.day,
      shift: s.shift,
      mean_c: s.temps.length
        ? Math.round((s.temps.reduce((a, b) => a + b, 0) / s.temps.length) * 10) / 10
        : null,
      peak_c: s.temps.length ? Math.round(Math.max(...s.temps) * 10) / 10 : null,
      hot_share_pct: s.total ? Math.round((s.above / s.total) * 1000) / 10 : 0,
      kwh: Math.round(s.kwh * 100) / 100,
    }));
}

function rangeReport(rows) {
  const before = hotspotReport(
    rows.filter((r) => r.sim_day < PILOT.control_from_day),
    PILOT,
  );
  const after = hotspotReport(
    rows.filter((r) => r.sim_day >= PILOT.control_from_day),
    PILOT,
  );
  return { before, after };
}

app.get("/api/health", async (_req, res) => {
  const n = await countReadings();
  res.json({
    ok: true,
    mqtt: { port: MQTT_PORT, broker: "aedes" },
    db: { engine: "PGlite (Postgres)", path: "sensing/data/pg", rows: n },
    ingest: { count: ingestCount, last_ts: lastIngestTs },
    clock: simulator.clock(),
  });
});

app.get("/api/state", async (_req, res) => {
  // baseline days + a rolling window of recent controlled days (bounded, however long it has run)
  const recentFrom = Math.max(PILOT.control_from_day, simulator.clock().day - PILOT.recent_days);
  const rows = [
    ...(await loadReadings(PILOT.start_day, PILOT.control_from_day)),
    ...(await loadReadings(recentFrom)),
  ];
  const samples = [
    ...(await loadFanSamples(PILOT.start_day, PILOT.control_from_day)),
    ...(await loadFanSamples(recentFrom)),
  ];
  const latest = await latestReadings();
  const events = await recentFanEvents(10);
  const byId = new Map(NODES.map((n) => [n.id, n]));
  const { before, after } = rangeReport(rows);
  const beforeMap = new Map(before.map((b) => [b.node_id, b]));
  const afterMap = new Map(after.map((b) => [b.node_id, b]));
  const latestMap = new Map(latest.map((l) => [l.node_id, l]));
  const lastSample = samples[samples.length - 1];

  const nodes = NODES.map((n) => {
    const b = beforeMap.get(n.id);
    const a = afterMap.get(n.id);
    const l = latestMap.get(n.id);
    return {
      id: n.id,
      label: n.label,
      role: n.role,
      height_m: n.height_m,
      x: n.x,
      z: n.z,
      temp_c: l?.temp_c ?? null,
      rh: l?.rh ?? null,
      share_before_pct: b?.share_pct ?? null,
      share_after_pct: a?.share_pct ?? null,
      hot_shifts_before: b?.hot_shifts ?? 0,
      hot_shifts_after: a?.hot_shifts ?? 0,
      hotspot_before: Boolean(b?.hotspot),
      hotspot_after: Boolean(a?.hotspot),
    };
  });

  const liveTemps = latest
    .filter((l) => OCCUPIED_ROLES.has(byId.get(l.node_id)?.role))
    .map((l) => l.temp_c);
  const zoneMean = liveTemps.length
    ? Math.round((liveTemps.reduce((a, b) => a + b, 0) / liveTemps.length) * 10) / 10
    : null;
  const outdoor = latestMap.get("n-out");

  const clockMin = simulator.clock().minute;
  const day = simulator.clock().day;
  const shift = shiftOf(clockMin);

  res.json({
    clock: {
      day,
      minute: clockMin,
      label: `D${day} ${String(Math.floor(Math.max(clockMin, 0) / 60)).padStart(2, "0")}:${String(Math.max(clockMin, 0) % 60).padStart(2, "0")}`,
      shift,
      sim_minutes_per_second: PILOT.tick_sim_minutes * (1000 / PILOT.tick_ms),
      running: Boolean(simulator.timer),
      simulated: true,
    },
    pilot: {
      project_id: PILOT.project_id,
      zone_id: PILOT.zone_id,
      zone_name: PILOT.zone_name,
      area_m2: PILOT.area_m2,
      volume_m3: PILOT.volume_m3,
      threshold_c: PILOT.threshold_c,
      shift_minutes: PILOT.shift_minutes,
      hot_share: PILOT.hot_share,
      min_hot_shifts: PILOT.min_hot_shifts,
      shifts: SHIFTS,
    },
    outdoor: outdoor ? { temp_c: outdoor.temp_c, rh: outdoor.rh } : null,
    zone_mean_c: zoneMean,
    ach: achFromMean(lastSample?.mean_v ?? null, lastSample?.usable_points ?? 0, PILOT),
    fan: {
      id: PILOT.fan.id,
      label: PILOT.fan.label,
      x: PILOT.fan.x,
      z: PILOT.fan.z,
      on: controller.fanOn,
      kw: controller.fanOn ? PILOT.fan.kw : 0,
      m3h: PILOT.fan.m3h,
      on_c: PILOT.fan.on_c,
      off_c: PILOT.fan.off_c,
      mandatory_extract: true,
      decision: controller.lastDecision,
      override: controller.override
        ? {
            on: controller.override.on,
            until_abs: controller.override.untilAbs,
            active: controller.overrideActive(controller.clock.day, controller.clock.minute),
          }
        : null,
      energy_shift_kwh: (() => {
        const s = shiftSlices(rows, samples).find(
          (x) => x.day === day && x.shift === shift,
        );
        return s?.kwh ?? 0;
      })(),
    },
    nodes,
    hotspots: {
      before: before.filter((b) => b.hotspot),
      after: after.filter((b) => b.hotspot),
    },
    history: shiftSlices(rows, samples).slice(-8),
    history_chart: (() => {
      const all = shiftSlices(rows, samples);
      const base = all.filter((x) => x.day < PILOT.control_from_day);
      const ctrl = all.filter((x) => x.day >= PILOT.control_from_day);
      return [...base, ...ctrl.slice(-12)];
    })(),
    events,
    ingest: {
      readings: await countReadings(),
      buffered: buffer.length,
      last_ts: lastIngestTs,
      mqtt_port: MQTT_PORT,
      broker: "aedes",
    },
  });
});

app.get("/api/readings", async (req, res) => {
  const limit = Math.min(Number(req.query.limit ?? 50), 500);
  const rows = await loadReadings(Math.max(PILOT.start_day, simulator.clock().day - 2));
  res.json(rows.slice(-limit));
});

app.post("/api/fan", async (req, res) => {
  const on = Boolean(req.body?.on);
  const minutes = Number(req.body?.minutes ?? PILOT.fan.override_ttl_min);
  if (!Number.isFinite(minutes)) {
    res.status(400).json({ ok: false, reason: "minutes must be a number" });
    return;
  }
  const result = await controller.request(on, minutes);
  res.status(result.allowed ? 200 : 409).json(result);
});

app.post("/api/sim", async (req, res) => {
  const action = req.body?.action;
  if (action === "pause") {
    simulator.stop();
  } else if (action === "start") {
    if (!simulator.timer) simulator.start();
  } else if (action === "reset") {
    simulator.stop();
    await flush();
    await resetAll();
    controller.clearOverride();
    controller.latest.clear();
    await simulator.seed(PILOT.start_day, PILOT.control_from_day);
    simulator.seek(PILOT.control_from_day, 0);
    simulator.start();
  } else {
    res.status(400).json({ ok: false, reason: "action must be start, pause or reset" });
    return;
  }
  res.json({ ok: true, action, clock: simulator.clock() });
});

app.listen(REST_PORT, "127.0.0.1", () => {
  console.log(`[api] sensing REST on http://127.0.0.1:${REST_PORT}`);
  console.log(`[pilot] ${PILOT.zone_name} · ${NODES.length} nodes · threshold ${PILOT.threshold_c} °C`);
});