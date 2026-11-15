// Pure node physics for the testbed. No broker, no database: the tests and the
// simulator both use these functions.
import { SOURCES } from "./config.js";

export function outdoorAt(minute) {
  return 28 + 4.5 * Math.sin((2 * Math.PI * (minute - 360)) / 1440);
}

function baseOffset(role) {
  switch (role) {
    case "worker":
      return 2.0;
    case "ceiling":
      return 3.6;
    case "heat":
      return 1.0;
    case "supply":
      return 0.5;
    case "exhaust":
      return 2.6;
    default:
      return 0;
  }
}

function fanGain(role) {
  switch (role) {
    case "worker":
      return -1.4;
    case "ceiling":
      return -2.4;
    case "heat":
      return -2.6;
    case "exhaust":
      return -1.5;
    case "supply":
      return 0.1;
    default:
      return 0;
  }
}

export function tempAt(node, minute, fanOn, rnd = Math.random) {
  if (node.role === "outdoor") return outdoorAt(minute) + (rnd() - 0.5) * 0.6;
  let heat = 0;
  for (const s of SOURCES) {
    const d = Math.hypot(node.x - s.x, node.z - s.z);
    heat += s.strength * Math.exp(-d / s.sigma);
  }
  let t = outdoorAt(minute) + baseOffset(node.role) + heat;
  if (fanOn) t += fanGain(node.role);
  return t + (rnd() - 0.5) * 0.5;
}

export function rhAt(temp, rnd = Math.random) {
  return Math.max(35, Math.min(80, Math.round(58 - (temp - 28) * 2 + (rnd() - 0.5) * 4)));
}

/** Simulated anemometer grid: 12 fixed points, summarised to one mean. */
export function velocityGrid(fanOn) {
  const base = [0.09, 0.1, 0.11, 0.12, 0.13, 0.12, 0.11, 0.1, 0.12, 0.13, 0.11, 0.1];
  const lift = fanOn ? 0.33 : 0;
  return base.map((v, i) => Math.round((v + lift + (i % 3) * 0.01) * 1000) / 1000);
}

export function meanVelocity(fanOn) {
  const g = velocityGrid(fanOn);
  return Math.round((g.reduce((a, b) => a + b, 0) / g.length) * 1000) / 1000;
}