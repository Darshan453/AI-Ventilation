"""Layer 1/2: vision extraction (Gemini) and agent team execution."""

import math

from . import config, llm, prompts
from .models import FloorPlanModel, Opening, ObservedObject, TeamFindings, Vec2, Wall, Zone
from .prompts import TEAMS

# ---------------------------------------------------------------- floor plan

def mock_floorplan() -> FloorPlanModel:
    """Deterministic 24x13.5 m factory used when no Gemini key is configured."""
    def p(x, y):
        return Vec2(x=x, y=y)

    outer = [p(0.06, 0.12), p(0.94, 0.12), p(0.94, 0.88), p(0.06, 0.88)]
    zones = [
        Zone(id="zone-production", name="Production Floor", kind="production",
             polygon=[p(0.065, 0.125), p(0.50, 0.125), p(0.50, 0.875), p(0.065, 0.875)]),
        Zone(id="zone-storage", name="Storage", kind="storage",
             polygon=[p(0.505, 0.125), p(0.935, 0.125), p(0.935, 0.515), p(0.505, 0.515)]),
        Zone(id="zone-loading", name="Loading Dock", kind="loading",
             polygon=[p(0.505, 0.525), p(0.935, 0.525), p(0.935, 0.875), p(0.505, 0.875)]),
    ]
    walls = [
        Wall(a=p(0.06, 0.12), b=p(0.94, 0.12), height=6, thickness=0.25,
             openings=[Opening(type="door", offset=0.66, width=0.14, height=4.2, sill=0)]),
        Wall(a=p(0.94, 0.12), b=p(0.94, 0.88), height=6, thickness=0.25, openings=[]),
        Wall(a=p(0.94, 0.88), b=p(0.06, 0.88), height=6, thickness=0.25,
             openings=[Opening(type="vent", offset=0.3, width=0.05, height=0.8, sill=3.2)]),
        Wall(a=p(0.06, 0.88), b=p(0.06, 0.12), height=6, thickness=0.25,
             openings=[
                 Opening(type="window", offset=0.22, width=0.1, height=1.5, sill=1.2),
                 Opening(type="window", offset=0.6, width=0.1, height=1.5, sill=1.2),
             ]),
        Wall(a=p(0.50, 0.12), b=p(0.50, 0.88), height=6, thickness=0.2,
             openings=[Opening(type="door", offset=0.46, width=0.06, height=2.4, sill=0)]),
        Wall(a=p(0.50, 0.52), b=p(0.94, 0.52), height=6, thickness=0.2,
             openings=[Opening(type="door", offset=0.5, width=0.09, height=2.4, sill=0)]),
    ]
    return FloorPlanModel(
        footprint=outer, walls=walls, zones=zones,
        dimension_labels=["24.0 m", "13.5 m"],
        notes=["Mock survey — configure GEMINI_API_KEY for real extraction."],
        image_width=1600, image_height=900, ceiling_height=6.0,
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
    except Exception:
        # A malformed plan would break the whole twin; fall back to the survey mock.
        return mock_floorplan(), "mock"


# ---------------------------------------------------------------- agent teams

def mock_findings() -> list[TeamFindings]:
    return [
        TeamFindings(
            team="structure", confidence=0.8,
            summary="Six perimeter columns and one internal partition confirmed. Ceiling clearance ~6 m.",
            objects=[ObservedObject(label="Steel column", category="column", zone="Production Floor",
                                    wall="center", size_hint="0.5m x 0.5m", confidence=0.8)],
            notes=["Ceiling height in photos matches ~6 m survey.", "Partition between production and storage has a man-door."],
        ),
        TeamFindings(
            team="equipment", confidence=0.82,
            summary="Three CNC machines, a welding station and two compressors on the production floor.",
            objects=[
                ObservedObject(label="CNC mill", category="machine", zone="Production Floor",
                               wall="north", size_hint="2.5m x 1.6m", heat="medium", confidence=0.85),
                ObservedObject(label="CNC lathe", category="machine", zone="Production Floor",
                               wall="north", size_hint="2.2m x 1.4m", heat="medium", confidence=0.8),
                ObservedObject(label="Welding station", category="workbench", zone="Production Floor",
                               wall="south", size_hint="2m x 1m", heat="high", confidence=0.78),
                ObservedObject(label="Compressor", category="machine", zone="Storage",
                               wall="east", size_hint="1.5m x 1.2m", heat="high", confidence=0.7),
            ],
            notes=["Machines are arranged in a dense cluster — heat accumulates between the north wall and the aisle."],
        ),
        TeamFindings(
            team="openings", confidence=0.77,
            summary="Roll-up dock door, three windows and one high wall vent. Pallet stacks partially block the east vent.",
            objects=[],
            notes=["Roll-up door on the south wall next to loading dock.", "Cross-flow possible west windows -> east high vent when unobstructed."],
        ),
        TeamFindings(
            team="hvac", confidence=0.74,
            summary="One existing wall fan near the loading dock; no exhaust near the welding station.",
            objects=[
                ObservedObject(label="Existing wall fan", category="fan", zone="Loading Dock",
                               wall="west", size_hint="0.9m", heat="low", confidence=0.75),
            ],
            notes=["Welding zone lacks local exhaust.", "Good exhaust candidate: high on the north wall above the CNC cluster."],
        ),
        TeamFindings(
            team="materials", confidence=0.7,
            summary="Sealed concrete floors in production, dusty slab in storage, steel roof deck.",
            objects=[],
            notes=["Visible dust near pallet stacks; suggest filtered exhaust rather than plain circulation."],
        ),
        TeamFindings(
            team="safety", confidence=0.72,
            summary="Clear north-south aisle through production; forklift route along dock wall.",
            objects=[],
            notes=["SPAWN: Production Floor", "Keep the aisle clear of new fan pedestals."],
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
