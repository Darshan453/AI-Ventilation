"""Layer 1/2: vision extraction (Gemini) and agent team execution."""

import logging
import math

from . import config, llm, prompts
from .models import FloorPlanModel, Opening, ObservedObject, TeamFindings, Vec2, Wall, Zone
from .prompts import TEAMS

log = logging.getLogger(__name__)

# ---------------------------------------------------------------- floor plan

def mock_floorplan() -> FloorPlanModel:
    """Deterministic 40x24 m eight-room factory used when no Gemini key is configured.

    Seven working rooms either side of a central aisle: production, machining,
    welding and a plant room on the north side; storage, assembly and dispatch
    with a roll-up dock door on the south side.
    """
    def p(x, y):
        return Vec2(x=x, y=y)

    outer = [p(0.03, 0.04), p(0.97, 0.04), p(0.97, 0.96), p(0.03, 0.96)]
    zones = [
        Zone(id="zone-production", name="Production Bay A", kind="production",
             polygon=[p(0.03, 0.04), p(0.36, 0.04), p(0.36, 0.46), p(0.03, 0.46)]),
        Zone(id="zone-cnc", name="CNC Machining", kind="production",
             polygon=[p(0.36, 0.04), p(0.57, 0.04), p(0.57, 0.46), p(0.36, 0.46)]),
        Zone(id="zone-weld", name="Weld Shop", kind="production",
             polygon=[p(0.57, 0.04), p(0.76, 0.04), p(0.76, 0.46), p(0.57, 0.46)]),
        Zone(id="zone-plant", name="Compressor Room", kind="plant",
             polygon=[p(0.76, 0.04), p(0.97, 0.04), p(0.97, 0.46), p(0.76, 0.46)]),
        Zone(id="zone-aisle", name="Main Aisle", kind="corridor",
             polygon=[p(0.03, 0.46), p(0.97, 0.46), p(0.97, 0.56), p(0.03, 0.56)]),
        Zone(id="zone-storage", name="Storage", kind="storage",
             polygon=[p(0.03, 0.56), p(0.38, 0.56), p(0.38, 0.96), p(0.03, 0.96)]),
        Zone(id="zone-assembly", name="Assembly", kind="production",
             polygon=[p(0.38, 0.56), p(0.62, 0.56), p(0.62, 0.96), p(0.38, 0.96)]),
        Zone(id="zone-dispatch", name="Dispatch & Dock", kind="loading",
             polygon=[p(0.62, 0.56), p(0.97, 0.56), p(0.97, 0.96), p(0.62, 0.96)]),
    ]
    walls = [
        # outer shell
        Wall(a=p(0.03, 0.04), b=p(0.97, 0.04), height=7, thickness=0.3,
             openings=[
                 Opening(type="window", offset=0.12, width=0.05, height=1.6, sill=1.4),
                 Opening(type="window", offset=0.40, width=0.05, height=1.6, sill=1.4),
                 Opening(type="vent", offset=0.70, width=0.03, height=0.9, sill=5.2),
             ]),
        Wall(a=p(0.97, 0.04), b=p(0.97, 0.96), height=7, thickness=0.3,
             openings=[
                 Opening(type="window", offset=0.10, width=0.05, height=1.2, sill=2.0),
                 Opening(type="door", offset=0.70, width=0.10, height=5.0, sill=0),
             ]),
        Wall(a=p(0.97, 0.96), b=p(0.03, 0.96), height=7, thickness=0.3,
             openings=[
                 Opening(type="door", offset=0.06, width=0.02, height=2.4, sill=0),
                 Opening(type="window", offset=0.25, width=0.05, height=1.5, sill=1.2),
                 Opening(type="window", offset=0.52, width=0.05, height=1.5, sill=1.2),
             ]),
        Wall(a=p(0.03, 0.96), b=p(0.03, 0.04), height=7, thickness=0.3,
             openings=[
                 Opening(type="door", offset=0.49, width=0.06, height=2.4, sill=0),
                 Opening(type="window", offset=0.15, width=0.05, height=1.4, sill=1.4),
                 Opening(type="window", offset=0.80, width=0.05, height=1.4, sill=1.4),
             ]),
        # north row partitions (door into the neighbouring room)
        Wall(a=p(0.36, 0.04), b=p(0.36, 0.46), height=7, thickness=0.2,
             openings=[Opening(type="door", offset=0.55, width=0.13, height=2.4, sill=0)]),
        Wall(a=p(0.57, 0.04), b=p(0.57, 0.46), height=7, thickness=0.2,
             openings=[Opening(type="door", offset=0.55, width=0.13, height=2.4, sill=0)]),
        Wall(a=p(0.76, 0.04), b=p(0.76, 0.46), height=7, thickness=0.2,
             openings=[Opening(type="door", offset=0.55, width=0.13, height=2.4, sill=0)]),
        # south row partitions
        Wall(a=p(0.38, 0.56), b=p(0.38, 0.96), height=7, thickness=0.2,
             openings=[Opening(type="door", offset=0.55, width=0.14, height=2.4, sill=0)]),
        Wall(a=p(0.62, 0.56), b=p(0.62, 0.96), height=7, thickness=0.2,
             openings=[Opening(type="door", offset=0.55, width=0.14, height=2.4, sill=0)]),
        # aisle walls, one door per room
        Wall(a=p(0.03, 0.46), b=p(0.97, 0.46), height=7, thickness=0.2,
             openings=[
                 Opening(type="door", offset=0.176, width=0.032, height=2.6, sill=0),
                 Opening(type="door", offset=0.463, width=0.032, height=2.6, sill=0),
                 Opening(type="door", offset=0.676, width=0.032, height=2.6, sill=0),
                 Opening(type="door", offset=0.888, width=0.032, height=2.6, sill=0),
             ]),
        Wall(a=p(0.03, 0.56), b=p(0.97, 0.56), height=7, thickness=0.2,
             openings=[
                 Opening(type="door", offset=0.186, width=0.032, height=2.6, sill=0),
                 Opening(type="door", offset=0.500, width=0.032, height=2.6, sill=0),
                 Opening(type="door", offset=0.814, width=0.032, height=2.6, sill=0),
             ]),
    ]
    return FloorPlanModel(
        footprint=outer, walls=walls, zones=zones,
        dimension_labels=["40.0 m", "24.0 m"],
        notes=["Mock survey — 8 rooms around a central aisle. Configure GEMINI_API_KEY for real extraction."],
        image_width=2000, image_height=1200, ceiling_height=7.0,
    )


def _clamp01(v: float) -> float:
    return max(0.0, min(1.0, float(v)))


def _normalize_floorplan(fp: FloorPlanModel) -> FloorPlanModel:
    for pt in fp.footprint:
        pt.x, pt.y = _clamp01(pt.x), _clamp01(pt.y)
    for z in fp.zones:
        for pt in z.polygon:
            pt.x, pt.y = _clamp01(pt.x), _clamp01(pt.y)
    for w in fp.walls:
        w.a.x, w.a.y = _clamp01(w.a.x), _clamp01(w.a.y)
        w.b.x, w.b.y = _clamp01(w.b.x), _clamp01(w.b.y)
        for o in w.openings:
            o.offset = _clamp01(o.offset)
            o.width = max(0.01, min(0.9, o.width))
            o.height = max(0.4, min(12.0, o.height or 2.1))
            o.sill = max(0.0, min(10.0, o.sill or 0.0))
        w.thickness = max(0.05, min(0.8, w.thickness or 0.2))
    if len(fp.footprint) < 3:
        raise ValueError("floor plan footprint has fewer than 3 points")
    if not fp.zones:
        fp.zones = [Zone(id="zone-main", name="Main Floor", polygon=list(fp.footprint))]
    if fp.image_width <= 0:
        fp.image_width = 1600
    if fp.image_height <= 0:
        fp.image_height = 900
    return fp


async def analyze_floorplan(image: bytes, mime: str) -> tuple[FloorPlanModel, str]:
    """Returns (model, source) where source is 'gemini' or 'mock'."""
    if not llm.gemini_ready():
        return mock_floorplan(), "mock"
    try:
        raw = await llm.with_retry(
            lambda: llm.gemini_json(prompts.FLOORPLAN_PROMPT, [(mime, image)], temperature=0.1)
        )
        fp = FloorPlanModel.model_validate(raw)
        return _normalize_floorplan(fp), "gemini"
    except Exception as exc:
        # A malformed plan would break the whole twin; fall back to the survey mock.
        log.warning("floorplan survey fell back to mock: %s: %s", type(exc).__name__, exc)
        return mock_floorplan(), "mock"


# ---------------------------------------------------------------- agent teams

def mock_findings() -> list[TeamFindings]:
    return [
        TeamFindings(
            team="structure", confidence=0.8,
            summary="Eight rooms around a 37 m central aisle. Steel frame, 7 m eaves, brick infill walls.",
            objects=[
                ObservedObject(label="Steel column", category="column", zone="Main Aisle",
                               wall="center", size_hint="0.5m x 0.5m", confidence=0.8),
                ObservedObject(label="Roof truss", category="column", zone="Production Bay A",
                               wall="north", size_hint="0.4m x 0.4m", confidence=0.7),
            ],
            notes=["Ceiling height in photos matches ~7 m survey.", "Every room has a man-door onto the central aisle."],
        ),
        TeamFindings(
            team="equipment", confidence=0.82,
            summary="Presses and a moulder in Bay A, lathes and grinders in machining, two weld stations, three compressors in the plant room.",
            objects=[
                ObservedObject(label="Hydraulic press", category="machine", zone="Production Bay A",
                               wall="north", size_hint="2.5m x 1.6m", heat="high", confidence=0.85),
                ObservedObject(label="CNC mill", category="machine", zone="Production Bay A",
                               wall="north", size_hint="2.5m x 1.6m", heat="medium", confidence=0.85),
                ObservedObject(label="Injection moulder", category="machine", zone="Production Bay A",
                               wall="south", size_hint="3m x 1.4m", heat="medium", confidence=0.8),
                ObservedObject(label="CNC lathe", category="machine", zone="CNC Machining",
                               wall="north", size_hint="2.2m x 1.4m", heat="medium", confidence=0.8),
                ObservedObject(label="Surface grinder", category="machine", zone="CNC Machining",
                               wall="east", size_hint="1.8m x 1.2m", heat="medium", confidence=0.76),
                ObservedObject(label="MIG welding station", category="workbench", zone="Weld Shop",
                               wall="south", size_hint="2m x 1m", heat="high", confidence=0.86),
                ObservedObject(label="Plasma cutter", category="machine", zone="Weld Shop",
                               wall="north", size_hint="1.6m x 1.2m", heat="high", confidence=0.8),
                ObservedObject(label="Screw compressor", category="machine", zone="Compressor Room",
                               wall="east", size_hint="1.5m x 1.2m", heat="high", confidence=0.8),
                ObservedObject(label="Air receiver tank", category="tank", zone="Compressor Room",
                               wall="east", size_hint="1.2m x 1.2m", heat="medium", confidence=0.72),
                ObservedObject(label="Pallet racking", category="rack", zone="Storage",
                               wall="south", size_hint="2.8m x 0.9m", heat="low", confidence=0.85),
                ObservedObject(label="Assembly bench", category="workbench", zone="Assembly",
                               wall="south", size_hint="2m x 1m", heat="low", confidence=0.8),
                ObservedObject(label="Test rig", category="machine", zone="Assembly",
                               wall="east", size_hint="1.8m x 1.2m", heat="medium", confidence=0.74),
                ObservedObject(label="Packing table", category="workbench", zone="Dispatch & Dock",
                               wall="east", size_hint="2m x 1m", heat="low", confidence=0.78),
            ],
            notes=["Heat concentrates in the plant room and weld shop.", "Bay A machines have no local exhaust."],
        ),
        TeamFindings(
            team="openings", confidence=0.77,
            summary="Roll-up dock door on the east wall, windows on the north and south walls, high wall vent above the weld shop.",
            objects=[],
            notes=[
                "Roll-up door at the east end of dispatch leads to the yard.",
                "Cross-flow possible: west entrance -> east dock door when both are open.",
                "High vent above the weld shop is partly blocked by ductwork.",
            ],
        ),
        TeamFindings(
            team="hvac", confidence=0.74,
            summary="One existing wall fan in dispatch, roof fans over the aisle. No exhaust in the weld shop or plant room.",
            objects=[
                ObservedObject(label="Existing wall fan", category="fan", zone="Dispatch & Dock",
                               wall="east", size_hint="0.9m", heat="low", confidence=0.75),
                ObservedObject(label="Roof extraction duct", category="duct", zone="Main Aisle",
                               wall="center", size_hint="3m x 0.6m", heat="low", confidence=0.7),
            ],
            notes=["Weld zone lacks local exhaust.", "Best exhaust candidate: high on the north wall above the weld benches."],
        ),
        TeamFindings(
            team="materials", confidence=0.7,
            summary="Sealed concrete in production and machining, dusty slab in storage, steel roof deck throughout.",
            objects=[],
            notes=["Visible dust near pallet stacks in storage.", "Suggest filtered exhaust rather than plain circulation."],
        ),
        TeamFindings(
            team="safety", confidence=0.72,
            summary="Clear central aisle east to west; forklift route through dispatch to the dock.",
            objects=[],
            notes=["SPAWN: Main Aisle", "Keep the aisle clear of new fan pedestals."],
        ),
    ]


async def run_team(team: dict, ctx: dict) -> TeamFindings:
    prompt = prompts.TEAM_PROMPT.format(
        team_name=team["name"], team_id=team["id"], focus=team["focus"],
        zones=", ".join(ctx["zone_names"]) or "unknown",
        facility_type=ctx["facility_type"],
        width_m=ctx["width_m"], ceiling_m=ctx["ceiling_m"],
        photo_count=len(ctx["photos"]),
    )
    images: list[tuple[str, bytes]] = [(ctx["floorplan_mime"], ctx["floorplan_bytes"])]
    for label, mime, data in ctx["photos"]:
        images.append((mime, data))
    raw = await llm.gemini_json(prompt, images, temperature=0.3)
    raw["team"] = team["id"]
    return TeamFindings.model_validate(raw)


def mock_team(team_id: str) -> TeamFindings:
    for f in mock_findings():
        if f.team == team_id:
            return f
    return TeamFindings(team=team_id, summary="No observations.", confidence=0.4)


def team_defs() -> list[dict]:
    return TEAMS


def meters_from_plan(fp: FloorPlanModel, width_m: float) -> tuple[float, float]:
    aspect = fp.image_height / fp.image_width if fp.image_width else 0.5625
    aspect = max(0.25, min(4.0, aspect))
    return width_m, width_m * aspect


def plan_point(p: Vec2, w: float, h: float) -> list[float]:
    return [round(p.x * w, 3), round(p.y * h, 3)]


def wall_length(a: list[float], b: list[float]) -> float:
    return math.hypot(b[0] - a[0], b[1] - a[1])
