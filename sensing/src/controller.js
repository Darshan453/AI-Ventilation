// Ventilation controller: hysteresis, manual override with TTL, safety
// interlock. Runs off the MQTT stream, exactly as it would on site.
import mqtt from "mqtt";
import { PILOT } from "./config.js";
import { hysteresis, overrideDecision, shiftOf, fmtClock } from "./rules.js";
import { insertFanEvent } from "./db.js";

const TOPIC = "venttwin/pilot";
const OCCUPIED_ROLES = new Set(["worker"]);

export function occupiedMean(readings) {
  const vals = [...readings.values()]
    .filter((r) => OCCUPIED_ROLES.has(r.role))
    .map((r) => r.temp_c);
  if (!vals.length) return null;
  return Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10;
}

export class Controller {
  constructor() {
    this.client = null;
    this.latest = new Map();
    this.fanOn = false;
    this.override = null; // { on, untilAbs, by }
    this.clock = { day: 0, minute: 0 };
    this.occupied = false;
    this.lastDecision = null;
    this.busy = false;
  }

  async connect() {
    this.client = await mqtt.connectAsync("mqtt://127.0.0.1:1883", {
      clientId: "venttwin-controller",
      reconnectPeriod: 1000,
    });
    await this.client.subscribeAsync(`${TOPIC}/+/reading`, { qos: 0 });
    await this.client.subscribeAsync(`${TOPIC}/fan/state`, { qos: 0 });
    this.client.on("message", (topic, payload) => {
      let msg;
      try {
        msg = JSON.parse(payload.toString());
      } catch {
        return;
      }
      if (topic.endsWith("/state")) {
        const on = Boolean(msg.on);
        if (this.busy || on === this.fanOn) return;
        this.fanOn = on;
        return;
      }
      this.latest.set(msg.node_id, msg);
      this.clock = { day: msg.sim_day, minute: msg.sim_min };
      this.occupied = shiftOf(msg.sim_min) !== null;
      this.evaluate();
    });
  }

  overrideActive(day, minute) {
    if (!this.override) return false;
    if (day * 1440 + minute >= this.override.untilAbs) return false;
    return true;
  }

  evaluate() {
    if (this.busy) return;
    const { day, minute } = this.clock;
    const mean = occupiedMean(this.latest);
    if (mean == null) return;
    const wasActive = this.overrideActive(day, minute);
    if (this.override && !wasActive) {
      this.log("override_expired", `manual ${this.override.on ? "on" : "off"} released`, "system");
      this.override = null;
    }

    let want;
    let reason;
    if (this.overrideActive(day, minute)) {
      want = this.override.on;
      reason = `override until ${fmtClock(Math.floor(this.override.untilAbs / 1440), this.override.untilAbs % 1440)}`;
    } else {
      want = hysteresis(this.fanOn, mean, PILOT.fan.on_c, PILOT.fan.off_c);
      reason =
        mean >= PILOT.fan.on_c
          ? `hysteresis: zone ${mean.toFixed(1)} °C ≥ ${PILOT.fan.on_c} °C`
          : mean <= PILOT.fan.off_c
            ? `hysteresis: zone ${mean.toFixed(1)} °C ≤ ${PILOT.fan.off_c} °C`
            : `hysteresis: zone ${mean.toFixed(1)} °C inside band`;
    }

    this.lastDecision = { mean, want, reason, at: fmtClock(day, minute) };
    if (want === this.fanOn) return;

    this.busy = true;
    this.publishCommand(want);
    this.log(want ? "fan_on" : "fan_off", reason, "controller");
  }

  publishCommand(on) {
    this.fanOn = on;
    this.client?.publish(
      `${TOPIC}/fan/cmd`,
      JSON.stringify({ on, by: "controller", ts: Date.now() }),
      { qos: 0 },
    );
    setTimeout(() => {
      this.busy = false;
    }, 250);
  }

  async log(action, reason, actor) {
    const { day, minute } = this.clock;
    try {
      await insertFanEvent({ sim_day: day, sim_min: minute, action, reason, actor });
    } catch (err) {
      console.error("[controller] event write failed:", err.message);
    }
  }

  /**
   * Manual request from the UI. A stop is refused while a shift is occupied:
   * the extract is mandatory then. A boost is always accepted.
   */
  async request(on, minutes = PILOT.fan.override_ttl_min) {
    const { day, minute } = this.clock;
    const decision = overrideDecision(on, { occupied: this.occupied, mandatory: true });
    const untilAbs = day * 1440 + minute + Math.max(5, Math.min(720, minutes));
    if (!decision.allowed) {
      await this.log("override_blocked", decision.reason, "operator");
      return { allowed: false, reason: decision.reason, clock: fmtClock(day, minute) };
    }
    this.override = { on, untilAbs, by: "operator" };
    this.publishCommand(on);
    await this.log(
      on ? "override_on" : "override_off",
      `${decision.reason} · ${minutes} min`,
      "operator",
    );
    return {
      allowed: true,
      reason: decision.reason,
      until: fmtClock(Math.floor(untilAbs / 1440), untilAbs % 1440),
    };
  }

  clearOverride() {
    this.override = null;
  }
}