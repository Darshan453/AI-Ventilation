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

export interface Asset {
  id: string;
  kind: "floorplan" | "photo";
  filename: string;
  url: string;
  mime: string;
  area_label?: string;
}

export interface WorldOpening {
  type: "door" | "window" | "vent" | "opening";
  start: number;
  width: number;
  height: number;
  sill: number;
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

export interface WorldModelInfo {
  provider: string;
  status?: string;
  splat_url?: string;
  splat_bytes?: number;
  frames?: number;
  bounds?: WalkBounds;
  note?: string;
  error?: string;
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
