import type { ScenarioConfig, ShedSpec } from "./types";

/**
 * REPRESENTATIVE pilot zone — a foundry-style melt / pour / fettling bay.
 * Dimensions, heat loads and fan ratings are typical values, NOT a survey of
 * Plant 4/5. Replace this object with the surveyed zone (dimensions, heat
 * sources, worker stations, fans, inlets, exhausts) before quoting any number.
 *
 * x = 0..48 m along the hall, z = 0..24 m across (z0 = south wall), y up.
 */
export const PILOT_ZONE: ShedSpec = {
  name: "Pilot zone · Melt & pour bay",
  subtitle: "Representative layout — replace with surveyed Plant 4/5 zone",
  L: 48,
  W: 24,
  H: 10,
  ridge: 12.5,
  bay: 6,
  climate: { tMin: 26, tMax: 37, wGkg: 16, roofPeakWm2: 45 },

  sources: [
    { id: "if1", label: "Induction furnace 1", kind: "furnace",
      box: { x0: 6, x1: 8, y0: 0, y1: 2, z0: 17, z1: 19 }, convW: 40000, radW: 25000 },
    { id: "if2", label: "Induction furnace 2", kind: "furnace",
      box: { x0: 10, x1: 12, y0: 0, y1: 2, z0: 17, z1: 19 }, convW: 40000, radW: 25000 },
    { id: "pour", label: "Pouring station", kind: "pouring",
      box: { x0: 14, x1: 18, y0: 0, y1: 2, z0: 16, z1: 18 }, convW: 20000, radW: 15000 },
    { id: "cool", label: "Mould cooling line", kind: "cooling-line",
      box: { x0: 18, x1: 34, y0: 0, y1: 2, z0: 17, z1: 19 }, convW: 55000, radW: 12000 },
    { id: "mould", label: "Moulding machine", kind: "machine",
      box: { x0: 36, x1: 42, y0: 3, y1: 4, z0: 16, z1: 20 }, convW: 8000, radW: 0 },
    { id: "blast", label: "Shot blast", kind: "shotblast",
      box: { x0: 39, x1: 44, y0: 4, y1: 5, z0: 2, z1: 7 }, convW: 6000, radW: 0 },
    { id: "fettle", label: "Fettling grinders", kind: "machine",
      box: { x0: 10, x1: 30, y0: 0, y1: 1, z0: 4, z1: 5 }, convW: 6000, radW: 0 },
  ],

  obstacles: [
    { id: "mould-body", label: "Moulding machine", box: { x0: 36, x1: 42, y0: 0, y1: 3, z0: 16, z1: 20 } },
    { id: "blast-body", label: "Shot blast cabinet", box: { x0: 39, x1: 44, y0: 0, y1: 4, z0: 2, z1: 7 } },
  ],

  openings: [
    { id: "door-w", label: "Roller door W", kind: "door", side: "x0", a0: 3, a1: 8, b0: 0, b1: 5 },
    { id: "door-e", label: "Roller door E", kind: "door", side: "x1", a0: 3, a1: 8, b0: 0, b1: 5 },
    { id: "louvre-1", label: "Louvre S1", kind: "louvre", side: "z0", a0: 6, a1: 12, b0: 1, b1: 3 },
    { id: "louvre-2", label: "Louvre S2", kind: "louvre", side: "z0", a0: 18, a1: 24, b0: 1, b1: 3 },
    { id: "louvre-3", label: "Louvre S3", kind: "louvre", side: "z0", a0: 30, a1: 36, b0: 1, b1: 3 },
    { id: "tv-1", label: "Turbo vent 1", kind: "roof-vent", side: "roof", a0: 8, a1: 9, b0: 12, b1: 13 },
    { id: "tv-2", label: "Turbo vent 2", kind: "roof-vent", side: "roof", a0: 18, a1: 19, b0: 12, b1: 13 },
    { id: "tv-3", label: "Turbo vent 3", kind: "roof-vent", side: "roof", a0: 28, a1: 29, b0: 12, b1: 13 },
    { id: "tv-4", label: "Turbo vent 4", kind: "roof-vent", side: "roof", a0: 38, a1: 39, b0: 12, b1: 13 },
  ],

  fans: [
    { id: "ef1", label: "Wall exhaust EF-1", kind: "exhaust", mount: "wall", side: "z1", a0: 8, a1: 10, b0: 6, b1: 8, flow: 9, kw: 1.1 },
    { id: "ef2", label: "Wall exhaust EF-2", kind: "exhaust", mount: "wall", side: "z1", a0: 18, a1: 20, b0: 6, b1: 8, flow: 9, kw: 1.1 },
    { id: "ef3", label: "Wall exhaust EF-3", kind: "exhaust", mount: "wall", side: "z1", a0: 28, a1: 30, b0: 6, b1: 8, flow: 9, kw: 1.1 },
    { id: "ef4", label: "Wall exhaust EF-4", kind: "exhaust", mount: "wall", side: "z1", a0: 38, a1: 40, b0: 6, b1: 8, flow: 9, kw: 1.1 },
    // Retrofit: targeted roof extract over melt/pour + low make-up air at the furnace operators.
    { id: "rx1", label: "Roof extract RX-1 (melt)", kind: "exhaust", mount: "roof", side: "roof", a0: 8, a1: 10, b0: 16, b1: 18, flow: 7, kw: 2.2, retrofit: true },
    { id: "rx2", label: "Roof extract RX-2 (pour)", kind: "exhaust", mount: "roof", side: "roof", a0: 15, a1: 17, b0: 15, b1: 17, flow: 7, kw: 2.2, retrofit: true },
    { id: "ma1", label: "Make-up air MA-1", kind: "supply", mount: "wall", side: "x0", a0: 12, a1: 15, b0: 1, b1: 3, flow: 5, kw: 1.5, retrofit: true },
  ],

  stations: [
    { id: "st-melt", label: "Furnace operator", x: 9, z: 15, work: "heavy" },
    { id: "st-pour", label: "Pourer", x: 16, z: 14, work: "heavy" },
    { id: "st-line", label: "Mould line", x: 26, z: 15, work: "moderate" },
    { id: "st-mould", label: "Moulding m/c", x: 39, z: 14, work: "moderate" },
    { id: "st-fet1", label: "Fettler 1", x: 14, z: 7, work: "heavy" },
    { id: "st-fet2", label: "Fettler 2", x: 24, z: 7, work: "heavy" },
    { id: "st-blast", label: "Shot blast", x: 36, z: 9, work: "moderate" },
  ],

  // 10 indoor nodes + outdoor reference, placed per the write-up.
  sensors: [
    { id: "N1", label: "Furnace operator", role: "worker", x: 9, y: 1.5, z: 15, co2: true },
    { id: "N2", label: "Pouring", role: "worker", x: 16, y: 1.5, z: 14 },
    { id: "N3", label: "Mould line", role: "worker", x: 26, y: 1.5, z: 15 },
    { id: "N4", label: "Fettling bay", role: "worker", x: 19, y: 1.5, z: 7, co2: true },
    { id: "N5", label: "Shot blast", role: "worker", x: 36, y: 1.5, z: 10 },
    { id: "N6", label: "Ceiling over melt", role: "ceiling", x: 10, y: 8.5, z: 16 },
    { id: "N7", label: "Ceiling mid-bay", role: "ceiling", x: 28, y: 8.5, z: 12 },
    { id: "N8", label: "Furnace IF-2 side", role: "heat", x: 13, y: 1.5, z: 20 },
    { id: "N9", label: "Louvre S2 inlet", role: "supply", x: 21, y: 2, z: 0.6 },
    { id: "N10", label: "Exhaust EF-2", role: "exhaust", x: 19, y: 7, z: 23.4 },
    { id: "OUT", label: "Outdoor reference", role: "outdoor", x: -3, y: 1.8, z: 12 },
  ],
};

export const SHIFTS = [
  { id: "A", label: "Shift A · 06–14", startHour: 6 },
  { id: "B", label: "Shift B · 14–22", startHour: 14 },
  { id: "C", label: "Shift C · 22–06", startHour: 22 },
] as const;

export function defaultScenarios(startHour = 6, tMax = 37): [ScenarioConfig, ScenarioConfig] {
  const common = { setpoint: 0.8, band: 1.0, minSpeed: 0.4, startHour, hours: 8, hotspotC: 35, hotspotExcess: 2, tMax };
  return [
    { id: "baseline", name: "Baseline · fans always on", existingMode: "on", retrofitMode: null, shields: false, ...common },
    { id: "retrofit", name: "Retrofit · VFD + targeted extract + radiant shields", existingMode: "vfd", retrofitMode: "vfd", shields: true, ...common },
  ];
}
