// Pilot zone = MILLING SIFTING (zone-019) of the CAD twin.
// Geometry traced from the drawing: 197.5 m² floor, 5.5 m ceiling => 1086 m³.
export const PILOT = {
  project_id: "prj_ddbc7ce812",
  zone_id: "zone-019",
  zone_name: "MILLING SIFTING",
  area_m2: 197.5,
  volume_m3: 1086,
  ceiling_m: 5.5,
  threshold_c: 34.0,
  shift_minutes: 480,
  hot_share: 0.1,
  min_hot_shifts: 2,
  tick_sim_minutes: 30,
  tick_ms: 1000,
  start_day: -2,
  control_from_day: 0,
  // "after" figures use the baseline days plus this many most recent controlled days, so the
  // state query stays constant-time however long the testbed has been running
  recent_days: 6,
  openings_area_m2: 5.4,
  fan: {
    id: "fan-1",
    label: "Sifting extract fan",
    x: 46.7,
    z: 74.9,
    kw: 0.75,
    m3h: 3000,
    on_c: 33.5,
    off_c: 32.0,
    override_ttl_min: 60,
    // Engineering-approved: this extract is mandatory while the zone is occupied.
    mandatory_when_occupied: true,
  },
};

// Ten nodes, placed the way the write-up requires: worker height, ceiling,
// heat sources, supply, exhaust, plus one outdoor reference.
export const NODES = [
  { id: "n-w1", label: "Mill station 1", role: "worker", height_m: 1.2, x: 30.0, z: 77.0 },
  { id: "n-w2", label: "Mill station 2", role: "worker", height_m: 1.2, x: 38.0, z: 77.0 },
  { id: "n-w3", label: "Sifting bench", role: "worker", height_m: 1.2, x: 42.0, z: 77.0 },
  { id: "n-ceil", label: "Ceiling layer", role: "ceiling", height_m: 4.4, x: 35.0, z: 77.5 },
  { id: "n-h1", label: "Scrubber face", role: "heat", height_m: 1.5, x: 45.5, z: 75.6 },
  { id: "n-h2", label: "Tank bank", role: "heat", height_m: 1.5, x: 49.5, z: 76.5 },
  { id: "n-sup1", label: "Supply louvre W", role: "supply", height_m: 2.2, x: 22.5, z: 77.2 },
  { id: "n-sup2", label: "Supply louvre E", role: "supply", height_m: 2.2, x: 53.5, z: 71.0 },
  { id: "n-exh", label: "Extract grille", role: "exhaust", height_m: 2.4, x: 41.0, z: 78.4 },
  { id: "n-out", label: "Outdoor reference", role: "outdoor", height_m: 1.8, x: 35.0, z: 66.0 },
];

// Machine heat centres inside the zone (drawn footprints from the trace).
export const SOURCES = [
  { x: 46.7, z: 74.9, strength: 4.5, sigma: 2.8 },
  { x: 50.7, z: 76.5, strength: 2.2, sigma: 2.6 },
];

export const SHIFTS = [
  { id: "A", label: "A · 06:00–14:00", from: 360, to: 840 },
  { id: "B", label: "B · 14:00–22:00", from: 840, to: 1320 },
];