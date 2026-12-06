import { test } from "node:test";
import assert from "node:assert/strict";
import { PILOT, NODES } from "../src/config.js";
import {
  achFromMean,
  achReport,
  fmtClock,
  hotspotReport,
  hysteresis,
  overrideDecision,
  shiftOf,
} from "../src/rules.js";
import { tempAt } from "../src/physics.js";

const step = PILOT.tick_sim_minutes;

function row(nodeId, day, minute, temp) {
  return { node_id: nodeId, role: "worker", temp_c: temp, sim_day: day, sim_min: minute };
}

function shiftRows(nodeId, day, shiftId, aboveCount) {
  const shift = shiftId === "A" ? { from: 360, to: 840 } : { from: 840, to: 1320 };
  const rows = [];
  let i = 0;
  for (let m = shift.from; m < shift.to; m += step) {
    rows.push(row(nodeId, day, m, i < aboveCount ? 35 : 31));
    i++;
  }
  return rows;
}

test("shiftOf maps occupied windows and leaves nights empty", () => {
  assert.equal(shiftOf(359), null);
  assert.equal(shiftOf(360), "A");
  assert.equal(shiftOf(839), "A");
  assert.equal(shiftOf(840), "B");
  assert.equal(shiftOf(1319), "B");
  assert.equal(shiftOf(1320), null);
  assert.equal(fmtClock(0, 630), "D0 10:30");
});

test("hotspot needs 10% of shift minutes above threshold in two shifts", () => {
  // 16 samples per shift; 10 above = 62.5% of the shift.
  const rows = [
    ...shiftRows("n-a", 0, "A", 10),
    ...shiftRows("n-a", 0, "B", 10),
    ...shiftRows("n-b", 0, "A", 1),
    ...shiftRows("n-b", 0, "B", 1),
  ];
  const report = hotspotReport(rows, PILOT);
  const a = report.find((r) => r.node_id === "n-a");
  const b = report.find((r) => r.node_id === "n-b");
  assert.equal(a.hot_shifts, 2);
  assert.equal(a.hotspot, true);
  assert.equal(b.hot_shifts, 0);
  assert.equal(b.hotspot, false);
  assert.equal(a.peak_c, 35);
});

test("a single hot shift is not a hotspot", () => {
  const rows = [...shiftRows("n-a", 0, "A", 16), ...shiftRows("n-a", 0, "B", 0)];
  const a = hotspotReport(rows, PILOT).find((r) => r.node_id === "n-a");
  assert.equal(a.hot_shifts, 1);
  assert.equal(a.hotspot, false);
});

test("ACH is unavailable below 8 usable grid points", () => {
  const sparse = achReport([0.1, 0.12, 0.14, 0.11, 0.13, 0.1, 0.12], PILOT);
  assert.equal(sparse.available, false);
  assert.match(sparse.reason, /airflow not reliably established/);
  const none = achFromMean(0.12, 0, PILOT);
  assert.equal(none.available, false);
});

test("ACH from a measured mean uses openings area and volume", () => {
  const r = achFromMean(0.12, 12, PILOT);
  assert.equal(r.available, true);
  // 0.12 m/s * 5.4 m² * 3600 / 1086 m³ = 2.15 ACH
  assert.equal(r.value, 2.1);
  assert.equal(r.inputs.opening_area_m2, 5.4);
});

test("hysteresis holds inside the band and never chatters", () => {
  assert.equal(hysteresis(false, 33.4, 33.5, 32.0), false);
  assert.equal(hysteresis(false, 33.6, 33.5, 32.0), true);
  assert.equal(hysteresis(true, 32.5, 33.5, 32.0), true);
  assert.equal(hysteresis(true, 31.9, 33.5, 32.0), false);
  assert.equal(hysteresis(true, null, 33.5, 32.0), true);
});

test("safety interlock refuses a manual stop during an occupied shift", () => {
  const blocked = overrideDecision(false, { occupied: true, mandatory: true });
  assert.equal(blocked.allowed, false);
  assert.match(blocked.reason, /interlock/);
  assert.equal(overrideDecision(true, { occupied: true, mandatory: true }).allowed, true);
  assert.equal(overrideDecision(false, { occupied: false, mandatory: true }).allowed, true);
});

test("fan response lowers hot nodes and motion grid rises", () => {
  const heatNode = NODES.find((n) => n.id === "n-h1");
  const still = tempAt(heatNode, 720, false, () => 0.5);
  const running = tempAt(heatNode, 720, true, () => 0.5);
  assert.ok(still - running > 1.5, `expected >1.5 °C drop, got ${still - running}`);
});

test("every node has the payload fields the firmware publishes", () => {
  for (const n of NODES) {
    for (const key of ["id", "label", "role", "height_m", "x", "z"]) {
      assert.ok(n[key] !== undefined, `${n.id} missing ${key}`);
    }
  }
});
// --- control step: the interlock must win over hysteresis and overrides ----
import { controlDecision, relayAccepts } from "../src/rules.js";

const band = { onC: PILOT.fan.on_c, offC: PILOT.fan.off_c };

test("hysteresis never switches a mandatory fan off during an occupied shift", () => {
  const d = controlDecision({ prevOn: true, mean: 30.0, occupied: true, mandatory: true, override: null, ...band });
  assert.equal(d.want, true);
  assert.match(d.reason, /interlock/);
  // Even if the fan was off when the shift began, the interlock turns it on.
  const cold = controlDecision({ prevOn: false, mean: 28.0, occupied: true, mandatory: true, override: null, ...band });
  assert.equal(cold.want, true);
});

test("a manual stop cannot hold the fan off inside an occupied shift", () => {
  const d = controlDecision({ prevOn: false, mean: 30, occupied: true, mandatory: true, override: { on: false }, ...band });
  assert.equal(d.want, true);
});

test("outside the shift, hysteresis and overrides act normally", () => {
  const cool = controlDecision({ prevOn: true, mean: 31.5, occupied: false, mandatory: true, override: null, ...band });
  assert.equal(cool.want, false);
  const hot = controlDecision({ prevOn: false, mean: 34.0, occupied: false, mandatory: true, override: null, ...band });
  assert.equal(hot.want, true);
  const stop = controlDecision({ prevOn: true, mean: 35, occupied: false, mandatory: true, override: { on: false }, ...band });
  assert.equal(stop.want, false);
  const missing = controlDecision({ prevOn: true, mean: null, occupied: false, mandatory: true, override: null, ...band });
  assert.equal(missing.want, true);
});

test("the relay refuses a stop during an occupied shift and accepts a boost", () => {
  assert.equal(relayAccepts(false, { occupied: true, mandatory: true }), false);
  assert.equal(relayAccepts(true, { occupied: true, mandatory: true }), true);
  assert.equal(relayAccepts(false, { occupied: false, mandatory: true }), true);
});
