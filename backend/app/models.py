from typing import Literal

from pydantic import BaseModel, Field, field_validator


class ProjectCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    facility_type: str = "warehouse"
    width_m: float = Field(default=24, ge=5, le=300)
    ceiling_m: float = Field(default=6, ge=2, le=20)


# ---------- Floor plan (Gemini Vision output, normalized 0..1 coords) ----------

class Vec2(BaseModel):
    x: float
    y: float


class Opening(BaseModel):
    type: Literal["door", "window", "vent", "opening"] = "door"
    offset: float = 0.0      # fraction along the wall (0..1) from point a
    width: float = 0.1       # fraction of wall length
    height: float = 2.1      # meters (estimate)
    sill: float = 0.0        # meters from floor

    @field_validator("type", mode="before")
    @classmethod
    def _map_type(cls, v):
        # Models like to answer with "roll-up door", "garage door", "glazing"...
        s = str(v or "").strip().lower()
        if s in ("door", "window", "vent", "opening"):
            return s
        if "vent" in s or "louver" in s:
            return "vent"
        if "window" in s or "glass" in s or "glaz" in s:
            return "window"
        if "door" in s or "gate" in s or "shutter" in s or "roll" in s:
            return "door"
        return "opening"


class Wall(BaseModel):
    a: Vec2
    b: Vec2
    height: float | None = None
    thickness: float = 0.2
    openings: list[Opening] = []


class Zone(BaseModel):
    id: str
    name: str
    kind: str = "area"
    polygon: list[Vec2]
    ceiling_height: float | None = None


class FloorPlanModel(BaseModel):
    footprint: list[Vec2]
    walls: list[Wall]
    zones: list[Zone]
    dimension_labels: list[str] = []
    notes: list[str] = []
    image_width: int = 1600
    image_height: int = 900
    ceiling_height: float | None = None


# ---------- Agent team findings ----------

class ObservedObject(BaseModel):
    label: str
    category: str = "other"
    zone: str | None = None
    wall: str | None = None
    size_hint: str | None = None
    heat: Literal["low", "medium", "high"] = "low"
    confidence: float = 0.7


class TeamFindings(BaseModel):
    team: str
    summary: str = ""
    objects: list[ObservedObject] = []
    notes: list[str] = []
    confidence: float = 0.7


# ---------- World scene graph (meters, y-up) ----------

class WorldOpening(BaseModel):
    type: Literal["door", "window", "vent", "opening"] = "door"
    start: float = 0.0       # meters from point a
    width: float = 1.0
    height: float = 2.1
    sill: float = 0.0


class WorldWall(BaseModel):
    id: str
    a: list[float]
    b: list[float]
    height: float
    thickness: float
    openings: list[WorldOpening] = []


class WorldZone(BaseModel):
    id: str
    name: str
    kind: str = "area"
    polygon: list[list[float]]
    ceiling: float


class WorldObject(BaseModel):
    id: str
    label: str
    category: str = "other"
    position: list[float]
    rotation_y: float = 0.0
    size: list[float]
    color: str = "#94a3b8"
    heat: Literal["low", "medium", "high"] = "low"
    confidence: float = 0.7
    source: str | None = None


class VentCandidate(BaseModel):
    id: str
    position: list[float]
    facing: float = 0.0
    reason: str = ""


class Spawn(BaseModel):
    position: list[float]
    yaw: float = 0.0


class SceneStats(BaseModel):
    zones: int = 0
    walls: int = 0
    objects: int = 0
    openings: int = 0
    vent_candidates: int = 0


class SceneGraph(BaseModel):
    version: str = "1.0"
    units: str = "m"
    footprint: list[list[float]]
    ceiling_height: float = 6.0
    walls: list[WorldWall] = []
    zones: list[WorldZone] = []
    objects: list[WorldObject] = []
    existing_ventilation: list[WorldObject] = []
    vent_candidates: list[VentCandidate] = []
    spawn: Spawn
    stats: SceneStats = SceneStats()
    meta: dict = {}


class AssetOut(BaseModel):
    id: str
    project_id: str
    kind: Literal["floorplan", "photo", "video"]
    filename: str
    path: str
    url: str
    mime: str
    size: int
    area_label: str = "Auto"
    created_at: float


# ---------- Video walkthrough zones / alignment ----------

class VideoZoneWindow(BaseModel):
    name: str = ""
    start_s: float = 0.0
    end_s: float = 0.0


class VideoSplitRequest(BaseModel):
    zones: list[VideoZoneWindow] = []


class ZoneAlignRequest(BaseModel):
    # Similarity transform mapping splat-local meters onto plan meters:
    # plan = scale * R(yaw) * local + (x, y, z)
    x: float
    z: float
    rot_y: float = 0.0
    scale: float = Field(default=1.0, gt=0.01, le=50.0)
    y: float = 0.0
