// Domain + scenario types for the 3D thermal/airflow pilot-zone simulation.
// Coordinates are metres: x along the hall length, y up, z across the width.
// The solver grid uses 1 m cells, so metres == cell units.

export interface Box3 {
  x0: number; x1: number;
  y0: number; y1: number;
  z0: number; z1: number;
}

/** Which boundary a wall opening/fan sits on. "roof" uses (a = x, b = z) ranges. */
export type Side = "x0" | "x1" | "z0" | "z1" | "roof";

/**
 * Rectangle on a boundary. For walls x0/x1: a = z range, b = y range.
 * For walls z0/z1: a = x range, b = y range. For the roof: a = x range, b = z range.
 */
export interface Patch {
  side: Side;
  a0: number; a1: number;
  b0: number; b1: number;
}

export interface Opening extends Patch {
  id: string;
  label: string;
  kind: "door" | "louvre" | "roof-vent" | "window";
  /** Plan-derived zones: SPACE cells (flat indices) that form this opening. */
  cells?: number[];
  /** Plan-derived zones: where the opening leads. */
  leadsTo?: "outdoors" | "adjacent room";
}

/** A fan face in a wall (plan-derived zones): axis 0=x,1=y,2=z face index, out = outward direction along the axis. */
export interface WallFace { axis: 0 | 1 | 2; i: number; j: number; k: number; out: 1 | -1 }

export interface Fan extends Patch {
  id: string;
  label: string;
  kind: "exhaust" | "supply";
  /** Rated volumetric flow, m³/s. */
  flow: number;
  /** Rated electrical power, kW. */
  kw: number;
  /** Only installed in scenarios that enable retrofit additions. */
  retrofit?: boolean;
  /** Visual style. */
  mount: "wall" | "roof";
  /** Plan-derived zones: the wall faces this fan occupies (overrides side/a/b). */
  wallFaces?: WallFace[];
  /** Proposed by the advisor rather than found on the plan. */
  proposed?: boolean;
}

export interface HeatSource {
  id: string;
  label: string;
  kind: "furnace" | "pouring" | "cooling-line" | "machine" | "shotblast";
  box: Box3;
  /** Convective heat into the air, W. */
  convW: number;
  /** Radiant output, W (drives globe temperature / WBGT, not air temperature). */
  radW: number;
}

export interface Obstacle {
  id: string;
  label: string;
  box: Box3;
}

export interface Station {
  id: string;
  label: string;
  x: number;
  z: number;
  /** Metabolic class for the WBGT limit. */
  work: "moderate" | "heavy";
}

export type NodeRole = "worker" | "ceiling" | "heat" | "supply" | "exhaust" | "outdoor";

export interface SensorNode {
  id: string;
  label: string;
  role: NodeRole;
  x: number; y: number; z: number;
  co2?: boolean;
}

export interface ShedSpec {
  name: string;
  subtitle: string;
  /** Interior extents, metres (integers: 1 m grid). */
  L: number; W: number; H: number;
  /** Ridge height above floor (visual only; solver ceiling is H). */
  ridge: number;
  bay: number;
  sources: HeatSource[];
  obstacles: Obstacle[];
  openings: Opening[];
  fans: Fan[];
  stations: Station[];
  sensors: SensorNode[];
  /** Plan-derived zones: per-cell AIR/SOLID/SPACE grid and SPACE excess temperatures. */
  grid?: { cellType: Uint8Array; spaceExcess: Float32Array };
  /** Plan-derived zones: plan origin of the grid and geometry for rendering. */
  plan?: {
    projectId?: string;
    zoneId: string;
    origin: { x: number; z: number };
    polygon: [number, number][];
    openings: { id: string; label: string; kind: string; p: [number, number]; n: [number, number]; width: number; sill: number; height: number; leadsTo: string }[];
    equipment: { id: string; label: string; category: string; box: Box3; heat: string; convW: number; radW: number }[];
    notes: string[];
  };
  climate: {
    tMin: number;
    tMax: number;
    /** Outdoor humidity ratio, g water / kg dry air. */
    wGkg: number;
    /** Peak convective roof heat gain into the top air layer, W/m². */
    roofPeakWm2: number;
    /** Optional real hourly weather (index = clock hour). Overrides tMin/tMax and the sun curve. */
    hourly?: { label: string; T: number[]; SW?: number[] };
  };
}

export type FanMode = "on" | "off" | "relay" | "vfd";

export interface ScenarioConfig {
  id: string;
  name: string;
  /** Mode applied to existing (non-retrofit) fans. */
  existingMode: FanMode;
  /** Mode applied to retrofit fans; null = not installed. */
  retrofitMode: FanMode | null;
  /** Radiant heat shields at furnaces + pouring (assumed effectiveness SHIELD_EFFECTIVENESS). */
  shields: boolean;
  /**
   * Control setpoint, K: mean worker-height temperature MINUS outdoor. Ventilation can only
   * remove heat down to outdoor air, so the controller acts on this excess.
   */
  setpoint: number;
  /** Hysteresis band, K. */
  band: number;
  /** Interlocked minimum fan speed while the shift is occupied (0..1). Never set by the app. */
  minSpeed: number;
  /** Shift start hour (0–23) and length (h). */
  startHour: number;
  hours: number;
  /** Site-approved absolute air-temperature threshold, °C (reported per node). */
  hotspotC: number;
  /** Weather-normalised hotspot: worker-height air this many K above outdoor. */
  hotspotExcess: number;
  /** Outdoor max on the simulated day, °C (overrides spec). */
  tMax: number;
}

export interface FanSample {
  /** 0..1 speed (0 = off). */
  speed: number;
  kw: number;
}

export interface MinuteRow {
  minute: number; // minutes since shift start
  tOut: number;
  /** Per sensor (spec order). */
  T: Float32Array;
  RH: Float32Array;
  CO2: Float32Array;
  V: Float32Array;
  /** WBGT estimate per sensor (NaN for non-worker nodes). */
  WBGT: Float32Array;
  fans: FanSample[];
  ach: number;
  ctrlT: number;
}

export interface Snapshot {
  minute: number;
  T: Float32Array; // NX*NY*NZ cell-centred
  U: Float32Array; // cell-centred velocity x
  V: Float32Array;
  W: Float32Array;
}

export interface ScenarioSummary {
  workerMeanT: number;
  workerMaxT: number;
  workerMeanWBGT: number;
  workerMaxWBGT: number;
  /** Minutes (summed over worker nodes / node count) above the WBGT limit. */
  minutesOverWBGT: number;
  /** % of floor area at 1.5 m that is ≥ hotspotExcess above outdoor for ≥10% of the shift. */
  hotspotAreaPct: number;
  /** Worker/heat nodes classified as hotspots (≥10% of minutes ≥ hotspotExcess above outdoor). */
  hotspotNodes: string[];
  /** Per-node share of minutes ≥ hotspotExcess above outdoor. */
  nodeHotShare: number[];
  /** Per-node share of minutes above the absolute site threshold. */
  nodeOverSite: number[];
  /** Mean worker-height excess over outdoor, K. */
  workerExcess: number;
  meanACH: number;
  fanKWh: number;
  meanCO2: number;
  meanIndoorOutdoorDelta: number;
  workerMeanSpeed: number;
}

export interface ScenarioResult {
  config: ScenarioConfig;
  grid: { NX: number; NY: number; NZ: number };
  rows: MinuteRow[];
  snapshots: Snapshot[];
  /** Per-cell share of snapshots above threshold at 1.5 m (NX*NZ). */
  hotMap: Float32Array;
  summary: ScenarioSummary;
  computeMs: number;
  /** Solver timestep, s. */
  dt: number;
  /** Mean |energy-balance correction − 1| per step (numerical-diffusion indicator; small is good). */
  meanCorrection: number;
}
