// The plant drawing supplied by the team (public/plans/plant-drawing.png), traced by hand into
// the same scene format the upload pipeline produces, so /simulate can run it.
//
// Scale: the drawing has no dimensions. The docked trailers measure ~60 px; a standard trailer
// is ~13.6 m, so 1 px ≈ 0.225 m and the structural bays are ~9 m. Building ≈ 90 × 67.5 m.
// Coordinates below are metres from the production hall's north-west inside corner:
//   x = (px − 38) × 0.225,  z = (py − 59) × 0.225   (px/py on the 650 × 400 drawing).
// Process names are our reading of the symbols — the drawing does not label them. Openings are
// placed at the breaks and marks shown on the drawing and must be verified on site.
import type { SceneGraph, TwinDoor, WorldObject, WorldWall, WorldZone } from "../types";

export const PLANT_PX_TO_M = 0.225;
/** Where the drawing image sits in scene metres (for the plan underlay). */
export const PLANT_IMAGE = { href: "/plans/plant-drawing.png", x: -38 * 0.225, z: -59 * 0.225, w: 650 * 0.225, h: 400 * 0.225 };

const rect = (id: string, name: string, kind: string, x0: number, z0: number, x1: number, z1: number, ceiling: number): WorldZone => ({
  id, name, kind, ceiling, polygon: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]],
});
const door = (id: string, name: string, mid: [number, number], n: [number, number], width: number, height: number, a: string, b: string | null): TwinDoor => ({
  id, name, mid, n, width, height, kind: "door", wall_id: null, zone_a: a, zone_b: b,
});
const obj = (id: string, label: string, category: string, x: number, z: number, w: number, h: number, d: number, heat: "low" | "high"): WorldObject => ({
  id, label, category, position: [x, h / 2, z], rotation_y: 0, size: [w, h, d], color: "#94a3b8", heat, confidence: 0.6, source: "traced",
});
const wall = (id: string, a: [number, number], b: [number, number], height: number, openings: WorldWall["openings"] = []): WorldWall => ({
  id, a, b, height, thickness: 0.25, openings,
});

export const PLANT_SCENE = {
  version: "plant-drawing-1",
  units: "m",
  footprint: [[0, 0], [27, 0], [27, 18], [49.5, 18], [49.5, 30.2], [90, 30.2], [90, 67.5], [0, 67.5]],
  ceiling_height: 9,
  zones: [
    rect("p-prod", "Production hall", "production", 0, 0, 27, 67.5, 9),
    rect("p-recv", "Receiving & staging", "logistics", 27, 18, 49.5, 36.7, 8),
    rect("p-disp", "Dispatch dock", "logistics", 49.5, 30.2, 90, 36.7, 8),
    rect("p-fg", "Finished-goods store", "storage", 27, 36.7, 42.5, 52.2, 8),
    rect("p-qc", "QC lab", "lab", 42.5, 36.7, 55.6, 52.2, 4.5),
    rect("p-sp", "Spares store", "storage", 55.6, 36.7, 66.8, 52.2, 4.5),
    rect("p-mt", "Maintenance workshop", "workshop", 66.8, 36.7, 77, 52.2, 6),
    rect("p-el", "Compressor & electrical room", "utility", 77, 36.7, 90, 52.2, 6),
    { id: "p-cor", name: "Service corridor", kind: "circulation", ceiling: 4.5,
      polygon: [[27, 52.2], [90, 52.2], [90, 56.9], [55.6, 56.9], [55.6, 67.5], [27, 67.5]] },
    rect("p-am", "Amenities (toilets, changing)", "amenity", 55.6, 56.9, 90, 67.5, 3.5),
  ],
  walls: [
    // West wall of the production hall: the drawing marks three breaks — read as high-level windows.
    wall("pw-w", [0, 0], [0, 67.5], 9, [
      { type: "window", start: 12.2 - 1.5, width: 3, sill: 3, height: 1.5 },
      { type: "window", start: 32.6 - 1.5, width: 3, sill: 3, height: 1.5 },
      { type: "window", start: 59.4 - 1.5, width: 3, sill: 3, height: 1.5 },
    ]),
    wall("pw-n", [0, 0], [27, 0], 9),
    wall("pw-e1", [27, 0], [27, 67.5], 9),
    wall("pw-s", [0, 67.5], [90, 67.5], 9),
    wall("pw-e", [90, 30.2], [90, 67.5], 8),
    wall("pw-rn", [27, 18], [49.5, 18], 8),
    wall("pw-dn", [49.5, 30.2], [90, 30.2], 8),
    wall("pw-mid", [27, 36.7], [90, 36.7], 6),
    wall("pw-cor", [27, 52.2], [90, 52.2], 6),
  ],
  doors: [
    // Production hall
    door("pd-1", "Roller door · hall north", [13.5, 0], [0, -1], 4, 4.5, "p-prod", null),
    door("pd-2", "Roller door · hall to loading yard", [27, 13], [1, 0], 4, 4.5, "p-prod", null),
    door("pd-3", "Hall ↔ receiving (open bay)", [27, 27], [1, 0], 6, 5, "p-prod", "p-recv"),
    door("pd-4", "Hall ↔ service corridor", [27, 60], [1, 0], 3, 3, "p-prod", "p-cor"),
    // Receiving: three dock doors under the canopy
    door("pd-5", "Dock door R1", [30.4, 18], [0, -1], 3, 3.5, "p-recv", null),
    door("pd-6", "Dock door R2", [37.1, 18], [0, -1], 3, 3.5, "p-recv", null),
    door("pd-7", "Dock door R3", [45, 18], [0, -1], 3, 3.5, "p-recv", null),
    door("pd-8", "Receiving ↔ dispatch", [49.5, 33.5], [1, 0], 4, 4, "p-recv", "p-disp"),
    door("pd-9", "Receiving ↔ finished goods", [35, 36.7], [0, 1], 3, 3, "p-recv", "p-fg"),
    // Dispatch: six dock doors
    ...[53.8, 60.1, 65.0, 74.0, 78.8, 85.3].map((x, i) =>
      door(`pd-d${i + 1}`, `Dock door D${i + 1}`, [x, 30.2], [0, -1], 3, 3.5, "p-disp", null)),
    door("pd-10", "Dispatch ↔ QC lab", [49, 36.7], [0, 1], 1.2, 2.1, "p-disp", "p-qc"),
    door("pd-11", "Dispatch ↔ spares", [61, 36.7], [0, 1], 1.5, 2.4, "p-disp", "p-sp"),
    door("pd-12", "Dispatch ↔ maintenance", [72, 36.7], [0, 1], 3, 3, "p-disp", "p-mt"),
    door("pd-13", "Dispatch ↔ compressor room", [83, 36.7], [0, 1], 2, 2.4, "p-disp", "p-el"),
    door("pd-14", "Dispatch side door", [90, 33.5], [1, 0], 2.4, 3, "p-disp", null),
    // Corridor & amenities
    door("pd-15", "Finished goods ↔ corridor", [35, 52.2], [0, 1], 3, 3, "p-fg", "p-cor"),
    door("pd-16", "Corridor exit", [44.8, 67.5], [0, 1], 2.4, 2.4, "p-cor", null),
    door("pd-17", "Corridor ↔ amenities 1", [62, 56.9], [0, 1], 1.2, 2.1, "p-cor", "p-am"),
    door("pd-18", "Corridor ↔ amenities 2", [75, 56.9], [0, 1], 1.2, 2.1, "p-cor", "p-am"),
    door("pd-19", "Corridor ↔ amenities 3", [86, 56.9], [0, 1], 1.2, 2.1, "p-cor", "p-am"),
  ],
  objects: [
    // Production hall — two conveyor lines with process loops (dark lines on the drawing)
    obj("po-1", "Line A conveyor (spine)", "conveyor", 5.6, 34.4, 1, 0.9, 57.6, "low"),
    obj("po-2", "Line A conveyor (top arm)", "conveyor", 14.4, 5.6, 17.6, 0.9, 1, "low"),
    obj("po-3", "Line A conveyor (bottom arm)", "conveyor", 9.8, 63.2, 8.4, 0.9, 1, "low"),
    obj("po-4", "Line B conveyor (spine)", "conveyor", 9.2, 34.3, 1, 0.9, 47, "low"),
    obj("po-5", "Line B conveyor (top arm)", "conveyor", 16.2, 10.8, 14, 0.9, 1, "low"),
    obj("po-6", "Line B conveyor (bottom arm)", "conveyor", 11.6, 57.8, 4.8, 0.9, 1, "low"),
    obj("po-7", "Operator stations · line A", "workbench", 17.8, 5.6, 8.5, 1.2, 3, "low"),
    obj("po-8", "Operator stations · line B", "workbench", 17.8, 10.8, 8.5, 1.2, 3, "low"),
    obj("po-9", "Process oven 1 (line A loop)", "oven", 3.4, 16.9, 1.8, 2.4, 3.2, "high"),
    obj("po-10", "Process oven 2 (line B loop)", "oven", 11.9, 16.9, 1.8, 2.4, 3.2, "high"),
    obj("po-11", "Curing tunnel A", "dryer", 4.05, 43.4, 2.7, 2.2, 18, "high"),
    obj("po-12", "Curing tunnel B", "dryer", 10.9, 43.4, 2.5, 2.2, 18, "high"),
    obj("po-13", "Inspection rollers", "machine", 7.4, 29, 1.8, 1, 8, "low"),
    obj("po-14", "Heat-shrink tunnels (×4)", "oven", 15.2, 59.8, 2, 1.8, 9.5, "high"),
    obj("po-15", "Pallet rack · hall north", "rack", 19, 18.8, 5.2, 4, 3.4, "low"),
    obj("po-16", "Packing cell (enclosure)", "machine", 18.2, 32.3, 5.9, 3, 15, "low"),
    obj("po-17", "Pallet racks · hall south", "rack", 18.9, 47.6, 5, 4, 11.4, "low"),
    obj("po-18", "Packing tables", "workbench", 21.8, 60.9, 5.9, 0.9, 8.8, "low"),
    // Logistics & support rooms
    obj("po-19", "Pallet racks · receiving", "rack", 35, 30.5, 14, 4, 6, "low"),
    obj("po-20", "Shelving · receiving office", "rack", 46, 30, 6, 2.2, 5, "low"),
    obj("po-21", "Dock levellers", "machine", 70, 31.5, 30, 0.6, 2, "low"),
    obj("po-22", "Finished-goods racks", "rack", 34.8, 44.5, 12, 5, 10, "low"),
    obj("po-23", "QC bench & test rig", "machine", 49, 44.5, 6, 1.2, 4, "low"),
    obj("po-24", "Spares racking", "rack", 61.2, 44.5, 8, 3, 9, "low"),
    obj("po-25", "Lathe & welding bay", "machine", 72, 44.5, 6, 1.8, 6, "high"),
    obj("po-26", "Air compressor", "compressor", 81, 42, 3, 2, 2, "high"),
    obj("po-27", "Main LT panel", "panel", 86.5, 47, 4, 2.2, 1, "high"),
    obj("po-28", "Toilet block", "rack", 40.3, 64.2, 9, 3, 6.5, "low"),
  ],
  existing_ventilation: [],
  vent_candidates: [],
  spawn: { position: [20, 1.7, 30], yaw: 0 },
  stats: {},
  meta: { source: "traced", note: "Hand-traced from the team's plant drawing; scale inferred from trailer length" },
} as unknown as SceneGraph;
