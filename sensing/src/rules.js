// Pure rules — the write-up's definitions, testable without a broker or DB.
import { SHIFTS } from "./config.js";

export function shiftOf(minute) {
  for (const s of SHIFTS) {
    if (minute >= s.from && minute < s.to) return s.id;
  }
  return null;
}

export function fmtClock(day, minute) {
  const h = String(Math.floor(minute / 60)).padStart(2, "0");
  const m = String(minute % 60).padStart(2, "0");
  return `D${day} ${h}:${m}`;
}

/**
 * Hotspot = above the site threshold for >= 10% of occupied shift minutes,
 * in at least two shifts. Samples carry sim_day + sim_min so a shift is a
 * concrete (day, shift) pair, not a rolling average.
 */
export function hotspotReport(rows, cfg) {
  const step = cfg.tick_sim_minutes;
  const perNodeShift = new Map(); // node -> Map(shiftKey -> {above, total})
  for (const r of rows) {
    const shift = shiftOf(r.sim_min);
    if (!shift) continue;
    const key = `${r.sim_day}:${shift}`;
    let node = perNodeShift.get(r.node_id);
    if (!node) {
      node = new Map();
      perNodeShift.set(r.node_id, node);
    }
    let cell = node.get(key);
    if (!cell) {
      cell = { above: 0, total: 0, day: r.sim_day, shift, peak: -Infinity };
      node.set(key, cell);
    }
    cell.total += step;
    if (r.temp_c > cfg.threshold_c) cell.above += step;
    cell.peak = Math.max(cell.peak, r.temp_c);
  }

  const list = [];
  for (const [nodeId, shifts] of perNodeShift) {
    let hotShifts = 0;
    let shareSum = 0;
    let peak = -Infinity;
    const hotShare = cfg.hot_share * cfg.shift_minutes;
    for (const cell of shifts.values()) {
      const share = cell.total > 0 ? cell.above / cfg.shift_minutes : 0;
      shareSum += share;
      peak = Math.max(peak, cell.peak);
      if (cell.above >= hotShare) hotShifts += 1;
    }
    list.push({
      node_id: nodeId,
      shifts: shifts.size,
      hot_shifts: hotShifts,
      share_pct: shifts.size ? Math.round((shareSum / shifts.size) * 1000) / 10 : 0,
      peak_c: Math.round(peak * 10) / 10,
      hotspot: hotShifts >= cfg.min_hot_shifts,
    });
  }
  list.sort((a, b) => b.hot_shifts - a.hot_shifts || b.peak_c - a.peak_c);
  return list;
}

/** ACH from measured grid samples. Fewer than 8 usable points => unavailable. */
export function achReport(samples, cfg) {
  const v = (samples ?? []).filter((x) => Number.isFinite(x) && x >= 0);
  if (v.length < 8) {
    return {
      available: false,
      value: null,
      reason: `airflow not reliably established — ${v.length}/8 grid points usable`,
      inputs: { samples: v.length },
    };
  }
  const mean = v.reduce((a, b) => a + b, 0) / v.length;
  const value = (mean * cfg.openings_area_m2 * 3600) / cfg.volume_m3;
  return {
    available: true,
    value: Math.round(value * 10) / 10,
    reason: null,
    inputs: {
      samples: v.length,
      mean_v: Math.round(mean * 1000) / 1000,
      opening_area_m2: cfg.openings_area_m2,
      volume_m3: cfg.volume_m3,
    },
  };
}

/**
 * ACH from a mean velocity already summarised by the anemometer grid.
 * Fewer than 8 usable grid points => airflow cannot be established.
 */
export function achFromMean(mean, usablePoints, cfg) {
  if (!Number.isFinite(mean) || usablePoints < 8) {
    return {
      available: false,
      value: null,
      reason: `airflow not reliably established — ${usablePoints ?? 0}/8 grid points usable`,
      inputs: { samples: usablePoints ?? 0 },
    };
  }
  const value = (mean * cfg.openings_area_m2 * 3600) / cfg.volume_m3;
  return {
    available: true,
    value: Math.round(value * 10) / 10,
    reason: null,
    inputs: {
      samples: usablePoints,
      mean_v: Math.round(mean * 1000) / 1000,
      opening_area_m2: cfg.openings_area_m2,
      volume_m3: cfg.volume_m3,
    },
  };
}

/** Relay control with hysteresis: never chatter around one threshold. */
export function hysteresis(prev, temp, onC, offC) {
  if (temp == null || Number.isNaN(temp)) return prev;
  if (temp >= onC) return true;
  if (temp <= offC) return false;
  return prev;
}

/**
 * Safety interlock: during an occupied shift, mandatory extract cannot be
 * switched off from the application. An override may add ventilation only.
 */
export function overrideDecision(requestedOn, ctx) {
  if (requestedOn) {
    return { allowed: true, reason: "manual boost accepted" };
  }
  if (ctx.occupied && ctx.mandatory) {
    return {
      allowed: false,
      reason: "interlock: mandatory extract stays on during the occupied shift",
    };
  }
  return { allowed: true, reason: "manual stop accepted outside the occupied shift" };
}