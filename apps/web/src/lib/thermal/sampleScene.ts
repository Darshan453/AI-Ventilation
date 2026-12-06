// A small, synthetic factory plan so /simulate works with no backend or upload.
// Clearly a demo layout — four rooms, doors, vents, typical equipment and two wall fans.
import type { SceneGraph, TwinDoor, WorldObject, WorldWall, WorldZone } from "../types";

const zone = (id: string, name: string, kind: string, x0: number, z0: number, x1: number, z1: number, ceiling: number): WorldZone => ({
  id, name, kind, ceiling, polygon: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]],
});
const door = (id: string, name: string, mid: [number, number], n: [number, number], width: number, height: number, a: string, b: string | null): TwinDoor => ({
  id, name, mid, n, width, height, kind: "door", wall_id: null, zone_a: a, zone_b: b,
});
const obj = (id: string, label: string, category: string, x: number, z: number, w: number, h: number, d: number, heat: "low" | "high"): WorldObject => ({
  id, label, category, position: [x, h / 2, z], rotation_y: 0, size: [w, h, d], color: "#94a3b8", heat, confidence: 1, source: "sample",
});
const wall = (id: string, a: [number, number], b: [number, number], openings: WorldWall["openings"] = []): WorldWall => ({
  id, a, b, height: 8, thickness: 0.25, openings,
});

export const SAMPLE_SCENE = {
  version: "sample-1",
  units: "m",
  footprint: [[0, 0], [48, 0], [48, 30], [0, 30]],
  ceiling_height: 8,
  zones: [
    zone("s-ht", "Heat Treatment Bay", "production", 0, 0, 20, 14, 8),
    zone("s-mc", "Machine Shop", "production", 20, 0, 48, 14, 8),
    zone("s-as", "Assembly & Welding", "production", 0, 14, 30, 30, 7),
    zone("s-st", "Stores", "storage", 30, 14, 48, 30, 7),
  ],
  walls: [
    wall("sw-s", [0, 0], [48, 0], [
      { type: "vent", start: 13, width: 3, sill: 2.5, height: 1.2 },
      { type: "window", start: 32, width: 3, sill: 1.2, height: 1.5 },
    ]),
    wall("sw-e", [48, 0], [48, 30]),
    wall("sw-n", [48, 30], [0, 30], [{ type: "window", start: 20, width: 3, sill: 1.2, height: 1.5 }]),
    wall("sw-w", [0, 30], [0, 0]),
    wall("sp-1", [20, 0], [20, 14]),
    wall("sp-2", [0, 14], [48, 14]),
    wall("sp-3", [30, 14], [30, 30]),
  ],
  doors: [
    door("sd-1", "Roller door · heat treatment", [6, 0], [0, -1], 4, 4.5, "s-ht", null),
    door("sd-2", "Heat treatment ↔ machine shop", [20, 7], [1, 0], 3, 3, "s-ht", "s-mc"),
    door("sd-3", "Heat treatment ↔ assembly", [10, 14], [0, 1], 3, 3, "s-ht", "s-as"),
    door("sd-4", "Roller door · machine shop", [40, 0], [0, -1], 4, 4.5, "s-mc", null),
    door("sd-5", "Assembly ↔ stores", [30, 22], [1, 0], 2.5, 2.4, "s-as", "s-st"),
    door("sd-6", "Roller door · assembly", [8, 30], [0, 1], 4, 4, "s-as", null),
    door("sd-7", "Roller door · stores", [48, 24], [1, 0], 4, 4.5, "s-st", null),
  ],
  objects: [
    obj("so-1", "Heat-treat furnace", "furnace", 6, 9, 3, 3, 2.5, "high"),
    obj("so-2", "Tempering oven", "oven", 13, 10, 2.5, 2.5, 2, "high"),
    obj("so-3", "Quench tank", "tank", 16, 4, 2, 1.2, 2, "high"),
    obj("so-4", "CNC machining centre 1", "machine", 25, 5, 2.5, 2.2, 2, "high"),
    obj("so-5", "CNC machining centre 2", "machine", 31, 5, 2.5, 2.2, 2, "high"),
    obj("so-6", "Surface grinder", "machine", 36, 9, 2, 1.6, 1.5, "low"),
    obj("so-7", "Air compressor", "compressor", 44, 11, 2, 2, 1.5, "high"),
    obj("so-8", "Welding station 1", "machine", 8, 22, 1.5, 1.8, 1.5, "high"),
    obj("so-9", "Welding station 2", "machine", 14, 22, 1.5, 1.8, 1.5, "high"),
    obj("so-10", "Assembly bench", "workbench", 22, 24, 4, 0.9, 1.2, "low"),
    obj("so-11", "Pallet racking", "rack", 39, 22, 8, 5, 1.2, "low"),
  ],
  existing_ventilation: [
    obj("sf-1", "Wall exhaust fan · heat treatment", "fan", 0.3, 8, 1.2, 1.2, 0.4, "low"),
    obj("sf-2", "Wall exhaust fan · machine shop", "fan", 47.7, 7, 1.0, 1.0, 0.4, "low"),
  ].map((f) => ({ ...f, position: [f.position[0], 5, f.position[2]] as [number, number, number] })),
  vent_candidates: [],
  spawn: { position: [10, 1.7, 7], yaw: 0 },
  stats: {},
  meta: { source: "sample", note: "Synthetic demo plan" },
} as unknown as SceneGraph;
