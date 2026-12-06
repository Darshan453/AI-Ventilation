export type Vec2 = [number, number];
export type Vec3 = [number, number, number];

export interface Project {
  id: string;
  name: string;
  facility_type: string;
  width_m: number;
  ceiling_m: number;
  status: "draft" | "running" | "ready" | "error" | string;
  created_at: number;
  has_twin?: boolean;
  asset_count?: number;
  stats?: SceneStats | null;
}

export interface VideoZoneCut {
  name: string;
  start_s: number;
  end_s: number;
  zone_id: string;
  frames: number;
}

export interface Asset {
  id: string;
  kind: "floorplan" | "photo" | "video";
  filename: string;
  url: string;
  mime: string;
  area_label?: string;
  zone_id?: string;
  video_id?: string;
  duration_s?: number;
  poster_url?: string;
  zones?: VideoZoneCut[];
  probe_error?: string;
}

export interface WorldOpening {
  type: "door" | "window" | "vent" | "opening";
  start: number;
  width: number;
  height: number;
  sill: number;
  /** Links the wall cut to the door that can be opened and closed. */
  door_id?: string;
}

/** A doorway traced from the drawing: a hole in a wall with a leaf. */
export interface TwinDoor {
  id: string;
  mid: Vec2;
  /** Unit normal across the wall. */
  n: Vec2;
  width: number;
  height: number;
  kind: "door" | "passage";
  wall_id: string | null;
  zone_a: string | null;
  zone_b: string | null;
  name: string;
}

export interface WorldWall {
  id: string;
  a: Vec2;
  b: Vec2;
  height: number;
  thickness: number;
  openings: WorldOpening[];
}

export interface WorldZone {
  id: string;
  name: string;
  kind: string;
  polygon: Vec2[];
  ceiling: number;
}

export interface WorldObject {
  id: string;
  label: string;
  category: string;
  position: Vec3;
  rotation_y: number;
  size: Vec3;
  color: string;
  heat: "low" | "medium" | "high";
  confidence: number;
  source?: string | null;
}

export interface VentCandidate {
  id: string;
  position: Vec3;
  facing: number;
  reason: string;
}

export interface WalkBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface ZoneAlign {
  x: number;
  z: number;
  y?: number;
  rot_y: number;
  scale: number;
  saved_at?: number;
}

export interface ZoneTwin {
  id: string;
  name: string;
  splat_url?: string | null;
  spawn?: { position: Vec3; yaw: number } | null;
  track?: Vec2[] | null;
  bounds?: WalkBounds | null;
  walk_radius?: number;
  photo_count?: number;
  frames?: number | null;
  align?: ZoneAlign | null;
  gated?: boolean;
  note?: string | null;
  error?: string;
}

export interface ZonePortal {
  a_zone: string;
  b_zone: string;
  x: number;
  z: number;
  yaw: number;
}

export interface WorldModelInfo {
  provider: string;
  status?: string;
  splat_url?: string;
  splat_bytes?: number;
  frames?: number;
  bounds?: WalkBounds;
  note?: string | null;
  error?: string;
  zones?: ZoneTwin[] | null;
  portals?: ZonePortal[] | null;
  gated_zones?: number;
  /** Survey solved in the captured world's own frame. */
  twin_frame?: boolean;
  source_project?: string;
}

export interface SceneStats {
  zones: number;
  walls: number;
  objects: number;
  openings: number;
  vent_candidates: number;
}

export interface SceneGraph {
  version: string;
  units: string;
  footprint: Vec2[];
  ceiling_height: number;
  walls: WorldWall[];
  zones: WorldZone[];
  doors?: TwinDoor[];
  objects: WorldObject[];
  existing_ventilation: WorldObject[];
  vent_candidates: VentCandidate[];
  spawn: { position: Vec3; yaw: number };
  stats: SceneStats;
  meta: Record<string, unknown>;
}

export interface PipelineEvent {
  id: number;
  type: "stage" | "team" | "warning" | "error" | "scene" | string;
  data: Record<string, any>;
  ts: number;
}

export interface ProjectDetail {
  project: Project;
  assets: Asset[];
  scene: SceneGraph | null;
  run: {
    id: string;
    status: string;
    source?: string | null;
    error?: string | null;
    created_at: number;
  } | null;
}

export interface Health {
  status: string;
  gemini: boolean;
  openai: boolean;
  gemini_model: string;
  openai_model: string;
  world_model_provider: string;
}

// ---------- Ventilation analytics (modelled MVP) ----------

export interface VentReading {
  temp_c: number;
  airspeed_ms: number;
  pm25: number;
  co2: number;
  exposure: number;
}

export interface VentSensor {
  id: string;
  name: string;
  zone: string;
  position: Vec3;
  baseline: VentReading;
  post: VentReading;
  reduction: number;
}

export interface VentHotspot {
  rank: number;
  sensor: string;
  label: string;
  zone: string;
  position: Vec2;
  exposure: number;
  pm25: number;
  temp_c: number;
}

export interface VentFlow {
  nx: number;
  nz: number;
  min_x: number;
  max_x: number;
  min_z: number;
  max_z: number;
  u: number[][];
  w: number[][];
}

export interface VentRoom {
  id: string;
  name: string;
  kind: string | null;
  area_m2: number;
  volume_m3: number;
  sensors: number;
  doors: number;
  ach_baseline: number | null;
  ach_added: number;
  ach_post: number | null;
  fans: number;
  baseline: {
    avg_temp_c: number;
    avg_pm25: number;
    avg_co2: number;
    avg_airspeed_ms: number;
    exposure_index: number;
  } | null;
  post: {
    avg_temp_c: number;
    avg_pm25: number;
    avg_co2: number;
    avg_airspeed_ms: number;
    exposure_index: number;
  } | null;
  exposure_cut_pct: number | null;
  worst: { sensor: string; label: string; exposure: number } | null;
}

export interface VentReport {
  modelled: boolean;
  project_id: string;
  updated_at: number;
  room: {
    area_m2: number;
    volume_m3: number;
    ach_baseline: number | null;
    ach_post: number | null;
    ach_added: number;
  };
  sensors: VentSensor[];
  rooms: VentRoom[];
  hotspots: VentHotspot[];
  baseline: {
    avg_temp_c: number;
    avg_pm25: number;
    avg_co2: number;
    avg_airspeed_ms: number;
    exposure_index: number;
  };
  post: {
    avg_temp_c: number;
    avg_pm25: number;
    avg_co2: number;
    avg_airspeed_ms: number;
    exposure_index: number;
  };
  energy: {
    fans_baseline: number;
    fans_proposed: number;
    fan_kw: number;
    hours_year: number;
    kwh_year_baseline: number;
    kwh_year_post: number;
    delta_pct: number | null;
    note: string;
  };
  pilot: {
    name: string;
    exposure_cut_pct: number;
    pm_cut_pct: number;
    temp_drop_c: number;
    fans: number;
  };
  flow: VentFlow;
  assumptions: string[];
}
