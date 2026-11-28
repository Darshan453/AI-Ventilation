// Testbed node simulator. Payload format is the one the ESP32 firmware
// publishes (see ../firmware/node.ino); only the transport layer is shared.
import mqtt from "mqtt";
import { NODES, PILOT } from "./config.js";
import { insertFanSample, insertReadings } from "./db.js";
import { meanVelocity, rhAt, tempAt } from "./physics.js";
import { relayAccepts, shiftOf } from "./rules.js";

const TOPIC = "venttwin/pilot";

export { meanVelocity, rhAt, tempAt };

export class Simulator {
  constructor() {
    this.day = 0;
    this.minute = -PILOT.tick_sim_minutes;
    this.fanOn = false;
    this.client = null;
    this.timer = null;
    this.busy = false;
  }

  async connect() {
    this.client = await mqtt.connectAsync("mqtt://127.0.0.1:1883", {
      clientId: "venttwin-node-sim",
      reconnectPeriod: 1000,
    });
    await this.client.subscribeAsync(`${TOPIC}/fan/cmd`, { qos: 0 });
    this.client.on("message", (topic, payload) => {
      if (topic !== `${TOPIC}/fan/cmd`) return;
      try {
        const want = Boolean(JSON.parse(payload.toString()).on);
        // Same local interlock as firmware/node.ino: the relay refuses a stop
        // while the shift contact reports occupied.
        const ok = relayAccepts(want, {
          occupied: shiftOf(Math.max(this.minute, 0)) !== null,
          mandatory: PILOT.fan.mandatory_when_occupied !== false,
        });
        if (ok) this.fanOn = want;
        this.client.publish(
          `${TOPIC}/fan/state`,
          JSON.stringify({
            on: this.fanOn,
            kw: this.fanOn ? PILOT.fan.kw : 0,
            ts: Date.now(),
            ...(ok ? {} : { refused: true, reason: "relay interlock: stop refused during occupied shift" }),
          }),
        );
      } catch {
        /* malformed command ignored */
      }
    });
  }

  seek(day, minute) {
    this.day = day;
    this.minute = minute - PILOT.tick_sim_minutes;
  }

  /** Replay baseline days straight into the database with the fan off. */
  async seed(fromDay, toDay) {
    const rows = [];
    const step = PILOT.tick_sim_minutes;
    for (let day = fromDay; day < toDay; day++) {
      for (let minute = 0; minute < 1440; minute += step) {
        for (const node of NODES) {
          const temp = tempAt(node, minute, false);
          rows.push({
            node_id: node.id,
            node_label: node.label,
            zone: PILOT.zone_name,
            role: node.role,
            height_m: node.height_m,
            temp_c: Math.round(temp * 10) / 10,
            rh: rhAt(temp),
            sim_day: day,
            sim_min: minute,
          });
        }
        await insertFanSample({
          sim_day: day,
          sim_min: minute,
          on: false,
          kw: 0,
          mean_v: meanVelocity(false),
          usable_points: 12,
        });
      }
    }
    await insertReadings(rows);
  }

  publishTick() {
    for (const node of NODES) {
      const temp = Math.round(tempAt(node, this.minute, this.fanOn) * 10) / 10;
      const payload = {
        node_id: node.id,
        node_label: node.label,
        zone: PILOT.zone_name,
        role: node.role,
        height_m: node.height_m,
        temp_c: temp,
        rh: rhAt(temp),
        sim_day: this.day,
        sim_min: this.minute,
      };
      this.client?.publish(`${TOPIC}/${node.id}/reading`, JSON.stringify(payload), { qos: 0 });
    }
  }

  start() {
    const step = PILOT.tick_sim_minutes;
    this.timer = setInterval(() => {
      if (this.busy) return;
      this.busy = true;
      this.minute += step;
      if (this.minute >= 1440) {
        this.minute = 0;
        this.day += 1;
      }
      this.publishTick();
      insertFanSample({
        sim_day: this.day,
        sim_min: this.minute,
        on: this.fanOn,
        kw: this.fanOn ? PILOT.fan.kw : 0,
        mean_v: meanVelocity(this.fanOn),
        usable_points: 12,
      })
        .catch((err) => console.error("[sim] fan sample write failed:", err.message))
        .finally(() => {
          this.busy = false;
        });
    }, PILOT.tick_ms);
    return this;
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  clock() {
    return { day: this.day, minute: this.minute };
  }
}