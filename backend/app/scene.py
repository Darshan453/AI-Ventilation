"""Layer 2: fusion of survey + agent findings into a metric scene graph."""

import json
import logging
import math
import re

from . import llm
from .models import (
    FloorPlanModel, SceneGraph, Spawn, VentCandidate, WorldObject, WorldOpening,
    WorldWall, WorldZone,
)
from .prompts import CSE_PROMPT
from .vision import meters_from_plan, plan_point

log = logging.getLogger(__name__)

CATEGORY: dict[str, tuple[float, float, float, str]] = {
    #         width, height, depth, color
    "machine":   (2.4, 1.8, 1.5, "#64748b"),
    "workbench": (2.0, 1.0, 0.8, "#8b6b4a"),
    "pallet":    (1.2, 0.9, 1.0, "#a1a1aa"),
    "rack":      (2.8, 2.4, 0.9, "#475569"),
    "tank":      (1.6, 2.6, 1.6, "#7c8a99"),
    "duct":      (3.0, 0.6, 0.6, "#9ca3af"),
    "fan":       (0.8, 0.8, 0.3, "#cbd5e1"),
    "hvac":      (1.8, 1.0, 1.2, "#9aa4af"),
    "vent":      (0.8, 0.5, 0.2, "#6b7280"),
    "column":    (0.5, 6.0, 0.5, "#71717a"),
    "vehicle":   (1.6, 1.4, 2.6, "#b45309"),
    "waste":     (1.2, 1.0, 1.2, "#52525b"),
    "electrical": (0.8, 1.6, 0.4, "#a16207"),
    "other":     (1.2, 1.0, 1.0, "#94a3b8"),
}


def _spec(category: str, ceiling: float) -> tuple[float, float, float, str]:
    w, h, d, c = CATEGORY.get(category, CATEGORY["other"])
    if category == "column":
        h = max(2.5, ceiling)
    return w, h, d, c


def _parse_size_hint(hint: str | None) -> tuple[float, float] | None:
    if not hint:
        return None
    nums = [float(n) for n in re.findall(r"(\d+(?:\.\d+)?)\s*m\b", hint.lower())]
    if len(nums) >= 2:
        return nums[0], nums[1]
    if len(nums) == 1:
        return nums[0], nums[0] * 0.8
    return None


def _centroid(poly: list[list[float]]) -> tuple[float, float]:
    if not poly:
        return 0.0, 0.0
    return (sum(p[0] for p in poly) / len(poly), sum(p[1] for p in poly) / len(poly))


def _poly_area(poly: list[list[float]]) -> float:
    area = 0.0
    for i in range(len(poly)):
        x1, z1 = poly[i]
        x2, z2 = poly[(i + 1) % len(poly)]
        area += x1 * z2 - x2 * z1
    return abs(area) / 2


def _perimeter_points(poly: list[list[float]], count: int, inset: float) -> list[tuple[float, float]]:
    if len(poly) < 3:
        return [(0.0, 0.0)]
    cx, cz = _centroid(poly)
    edges = []
    total = 0.0
    for i in range(len(poly)):
        a, b = poly[i], poly[(i + 1) % len(poly)]
        length = math.hypot(b[0] - a[0], b[1] - a[1])
        if length > 1e-6:
            edges.append((a, b, length))
            total += length
    if total <= 0:
        return [(cx, cz)]
    out: list[tuple[float, float]] = []
    for j in range(count):
        d = (j + 0.5) / count * total
        for a, b, length in edges:
            if d <= length:
                t = d / length
                x = a[0] + (b[0] - a[0]) * t
                z = a[1] + (b[1] - a[1]) * t
                vx, vz = cx - x, cz - z
                n = math.hypot(vx, vz) or 1.0
                step = min(inset, n * 0.9)
                out.append((x + vx / n * step, z + vz / n * step))
                break
            d -= length
    return out


def _inside(poly: list[list[float]], x: float, z: float) -> bool:
    inside = False
    j = len(poly) - 1
    for i in range(len(poly)):
        xi, zi = poly[i]
        xj, zj = poly[j]
        if ((zi > z) != (zj > z)) and (x < (xj - xi) * (z - zi) / ((zj - zi) or 1e-9) + xi):
            inside = not inside
        j = i
    return inside


# ------------------------------------------------------------- scale survey

def scale_survey(fp: FloorPlanModel, width_m: float, ceiling_m: float) -> dict:
    w, h = meters_from_plan(fp, width_m)
    ceiling = fp.ceiling_height or ceiling_m
    ceiling = max(2.5, min(15.0, ceiling))

    footprint = [plan_point(p, w, h) for p in fp.footprint]
    zones: list[WorldZone] = []
    for z in fp.zones:
        poly = [plan_point(p, w, h) for p in z.polygon]
        if len(poly) >= 3:
            zones.append(WorldZone(
                id=z.id, name=z.name, kind=z.kind, polygon=poly,
                ceiling=max(2.5, min(15.0, z.ceiling_height or ceiling)),
            ))
    if not zones:
        zones = [WorldZone(id="zone-main", name="Main Floor", polygon=footprint, ceiling=ceiling)]

    walls: list[WorldWall] = []
    for i, wall in enumerate(fp.walls):
        a = plan_point(wall.a, w, h)
        b = plan_point(wall.b, w, h)
        length = math.hypot(b[0] - a[0], b[1] - a[1])
        if length < 0.3:
            continue
        openings = []
        for o in wall.openings:
            ow = max(0.6, min(length, o.width * length))
            start = max(0.0, min(length - ow, o.offset * length))
            openings.append(WorldOpening(
                type=o.type, start=round(start, 3), width=round(ow, 3),
                height=max(0.4, min(wall.height or ceiling, o.height)),
                sill=max(0.0, min(ceiling - 0.3, o.sill)),
            ))
        height = max(2.5, min(15.0, wall.height or ceiling))
        walls.append(WorldWall(
            id=f"w-{i + 1}", a=a, b=b, height=round(height, 2),
            thickness=max(0.05, min(0.8, wall.thickness)), openings=openings,
        ))
    return {
        "footprint": footprint, "zones": zones, "walls": walls,
        "ceiling": ceiling, "width": w, "depth": h,
    }


def _structure_only(survey: dict) -> SceneGraph:
    return SceneGraph(
        footprint=survey["footprint"], ceiling_height=survey["ceiling"],
        zones=survey["zones"], walls=survey["walls"],
        spawn=Spawn(position=[0, 0], yaw=0),
    )


# ------------------------------------------------------------- fallback build

def _zone_for_hint(hint: str | None, zones: list[WorldZone]) -> WorldZone:
    if hint:
        hl = hint.lower()
        for z in zones:
            if z.name.lower() in hl or hl in z.name.lower():
                return z
    return max(zones, key=lambda z: _poly_area(z.polygon))


def _make_object(finding_obj, zones: list[WorldZone], ceiling: float, idx: int,
                 position: tuple[float, float], source: str) -> WorldObject:
    zone = _zone_for_hint(finding_obj.zone, zones)
    category = finding_obj.category if finding_obj.category in CATEGORY else "other"
    dw, dh, dd, color = _spec(category, ceiling)
    parsed = _parse_size_hint(finding_obj.size_hint)
    if parsed:
        dw = max(0.3, min(12.0, parsed[0]))
        dd = max(0.3, min(12.0, parsed[1]))
    x, z = position
    y = dh / 2
    if category == "duct":
        y = max(1.5, ceiling - 0.6)
    elif category == "fan":
        y = min(2.6, ceiling - 0.4)
    elif category == "vent":
        y = min(3.0, ceiling - 0.4)
    cx, cz = _centroid(zone.polygon)
    yaw = math.atan2(cx - x, cz - z)
    return WorldObject(
        id=f"obj-{idx}", label=finding_obj.label, category=category,
        position=[round(x, 2), round(y, 2), round(z, 2)],
        rotation_y=round(yaw, 3), size=[round(dw, 2), round(dh, 2), round(dd, 2)],
        color=color, heat=finding_obj.heat, confidence=finding_obj.confidence,
        source=source,
    )


def build_fallback(project: dict, survey: dict, findings: list) -> SceneGraph:
    scene = _structure_only(survey)
    ceiling = survey["ceiling"]
    zones = survey["zones"]
    placed: dict[str, int] = {}
    objects: list[WorldObject] = []
    seen_labels: set[str] = set()
    idx = 1

    for team in findings:
        for fo in team.objects:
            key = fo.label.strip().lower()
            if not key or key in seen_labels or fo.category in ("door", "window"):
                continue
            seen_labels.add(key)
            zone = _zone_for_hint(fo.zone, zones)
            count = placed.get(zone.id, 0)
            if count >= 14:
                continue
            points = _perimeter_points(zone.polygon, 12, 1.0)
            pos = points[count % len(points)]
            placed[zone.id] = count + 1
            obj = _make_object(fo, zones, ceiling, idx, pos, team.team)
            idx += 1
            if obj.category in ("fan", "hvac", "duct", "vent"):
                scene.existing_ventilation.append(obj)
            else:
                objects.append(obj)

    scene.objects = objects

    # Ventilation candidates: one high perimeter point per room.
    for i, zone in enumerate(zones[:8]):
        cx, cz = _centroid(zone.polygon)
        x, z = _perimeter_points(zone.polygon, 6, 1.2)[2]
        scene.vent_candidates.append(VentCandidate(
            id=f"vc-{i + 1}",
            position=[round(x, 2), round(min(2.8, ceiling - 0.5), 2), round(z, 2)],
            facing=round(math.atan2(cx - x, cz - z), 3),
            reason=f"High mounting point in {zone.name}; supports cross-room airflow.",
        ))

    spawn_zone = next((z for z in zones if "aisle" in z.name.lower() or "corridor" in z.name.lower()), None)
    spawn_zone = spawn_zone or max(zones, key=lambda z: _poly_area(z.polygon))
    if "aisle" in spawn_zone.name.lower() or "corridor" in spawn_zone.name.lower():
        # Spawn at the west end of the aisle looking down it, not at the centroid.
        zs = [p[1] for p in spawn_zone.polygon]
        px = min(p[0] for p in spawn_zone.polygon) + 2.0
        pz = (min(zs) + max(zs)) / 2
        yaw = -math.pi / 2
    else:
        px, pz = _perimeter_points(spawn_zone.polygon, 5, 2.0)[2]
        scx, scz = _centroid(spawn_zone.polygon)
        # Camera convention: forward = (-sin(yaw), -cos(yaw)); face the zone centroid.
        yaw = math.atan2(px - scx, pz - scz)
    scene.spawn = Spawn(position=[round(px, 2), 0, round(pz, 2)], yaw=round(yaw, 3))
    scene.meta = {
        "summary": "Twin assembled by deterministic fusion (no consensus model available).",
        "team_summaries": {f.team: f.summary for f in findings},
        "key_risks": [n for f in findings for n in f.notes if "dead" in n.lower() or "block" in n.lower()],
    }
    return scene


# ------------------------------------------------------------- sanitization

def sanitize(scene: SceneGraph, survey: dict | None = None) -> SceneGraph:
    footprint = survey["footprint"] if survey else scene.footprint
    ceiling = survey["ceiling"] if survey else max(2.5, min(15.0, scene.ceiling_height))
    if footprint:
        scene.footprint = footprint
        scene.ceiling_height = ceiling

    def clamp(v, lo, hi):
        return max(lo, min(hi, float(v)))

    seen_ids: set[str] = set()
    for wall in scene.walls:
        wall.height = clamp(wall.height, 2.5, 15)
        wall.thickness = clamp(wall.thickness, 0.05, 0.8)
        length = math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]) or 1
        for op in wall.openings:
            op.width = clamp(op.width, 0.5, length)
            op.start = clamp(op.start, 0, max(0.0, length - op.width))
            op.height = clamp(op.height, 0.4, wall.height)
            op.sill = clamp(op.sill, 0, max(0.0, wall.height - 0.4))

    def clean_objects(items: list[WorldObject], prefix: str) -> list[WorldObject]:
        out: list[WorldObject] = []
        seen_heads: list[tuple[str, str, float, float]] = []
        for i, obj in enumerate(items):
            # Doors/windows already exist as wall openings; keep them out of the
            # equipment list or they render as loose panels on the floor.
            if obj.category in ("door", "window"):
                continue
            # Teams re-report the same machine under slightly different names.
            head = next(iter(re.findall(r"[a-z]+", (obj.label or "").lower())), "")
            dup = any(
                c == obj.category and h == head
                and abs(x - obj.position[0]) < 3 and abs(z - obj.position[2]) < 3
                for c, h, x, z in seen_heads
            )
            if head and dup:
                continue
            seen_heads.append((obj.category, head, obj.position[0], obj.position[2]))
            w = clamp(obj.size[0], 0.15, 15)
            h = clamp(obj.size[1], 0.15, 15)
            d = clamp(obj.size[2], 0.15, 15)
            x = clamp(obj.position[0], -50, 400)
            z = clamp(obj.position[2], -50, 400)
            if footprint and not _inside(footprint, x, z):
                zx, zz = _centroid(footprint)
                x, z = zx, zz
            y = obj.position[1]
            if y < 0.02 or y > ceiling:
                y = min(h / 2, ceiling - 0.05)
            y = clamp(y, 0.02, ceiling)
            oid = obj.id if obj.id and obj.id not in seen_ids else f"{prefix}-{i + 1}"
            seen_ids.add(oid)
            color = obj.color if re.fullmatch(r"#[0-9a-fA-F]{6}", obj.color or "") else "#94a3b8"
            out.append(WorldObject(
                id=oid, label=obj.label or "Object", category=obj.category,
                position=[round(x, 2), round(y, 2), round(z, 2)],
                rotation_y=float(obj.rotation_y or 0), size=[w, h, d], color=color,
                heat=obj.heat, confidence=clamp(obj.confidence, 0, 1), source=obj.source,
            ))
        # The CSE often parks several objects on the same zone centroid; nudge
        # stacked items apart along X so they read as separate equipment.
        for j, obj in enumerate(out):
            for other in out[:j]:
                if abs(obj.position[0] - other.position[0]) < 1.0 and abs(obj.position[2] - other.position[2]) < 1.0:
                    step = (obj.size[0] + other.size[0]) / 2 + 0.6
                    x = obj.position[0] + step
                    if footprint and not _inside(footprint, x, obj.position[2]):
                        x = max(other.position[0] - step, 0.6)
                    obj.position[0] = round(x, 2)
        return out

    scene.objects = clean_objects(scene.objects, "obj")
    scene.existing_ventilation = clean_objects(scene.existing_ventilation, "vent")

    spawn = scene.spawn or Spawn(position=[0, 0], yaw=0)
    sx, sz = float(spawn.position[0]), float(spawn.position[2])
    if footprint and not _inside(footprint, sx, sz):
        sx, sz = _centroid(footprint)
    scene.spawn = Spawn(position=[round(sx, 2), 0, round(sz, 2)], yaw=float(spawn.yaw or 0))

    for vc in scene.vent_candidates:
        vc.position[0] = clamp(vc.position[0], 0, 400)
        vc.position[2] = clamp(vc.position[2], 0, 400)
        vc.position[1] = clamp(vc.position[1], 0.5, ceiling - 0.2)
        vc.facing = float(vc.facing or 0)

    open_count = sum(len(w.openings) for w in scene.walls)
    from .models import SceneStats
    scene.stats = SceneStats(
        zones=len(scene.zones), walls=len(scene.walls),
        objects=len(scene.objects) + len(scene.existing_ventilation),
        openings=open_count, vent_candidates=len(scene.vent_candidates),
    )
    return scene


# ------------------------------------------------------------- consensus

async def synthesize(project: dict, fp: FloorPlanModel, findings: list, survey: dict) -> tuple[SceneGraph, str, list[str]]:
    """Merge survey + findings. OpenAI CSE if available, deterministic fusion otherwise."""
    warnings: list[str] = []
    base = _structure_only(survey)

    if not llm.openai_ready():
        scene = build_fallback(project, survey, findings)
        warnings.append("OpenAI key missing — deterministic fusion used for placement.")
        scene = sanitize(scene, survey)
        scene.meta["synthesis"] = "fallback"
        return scene, "fallback", warnings

    payload = {
        "project": {
            "name": project["name"], "facility_type": project["facility_type"],
            "width_m": project["width_m"], "ceiling_m": project["ceiling_m"],
            "depth_m": round(survey["depth"], 2),
        },
        "floorplan": {
            "footprint": survey["footprint"],
            "ceiling": survey["ceiling"],
            "zones": [
                {"id": z.id, "name": z.name, "kind": z.kind,
                 "polygon": [[round(x, 1), round(z, 1)] for x, z in z.polygon]}
                for z in survey["zones"]
            ],
            "wall_count": len(survey["walls"]),
        },
        "findings": [
            {"team": f.team, "summary": f.summary, "confidence": f.confidence,
             "objects": [o.model_dump() for o in f.objects], "notes": f.notes[:5]}
            for f in findings
        ],
    }

    try:
        raw = await llm.with_retry(lambda: llm.openai_json(CSE_PROMPT, json.dumps(payload)))
        if isinstance(raw, dict):
            # Structural truth always comes from the survey; the CSE proposes contents.
            base_dump = base.model_dump()
            for key in ("footprint", "ceiling_height", "walls", "zones", "spawn"):
                if not raw.get(key):
                    raw[key] = base_dump[key]
        scene = SceneGraph.model_validate(raw)
        # Structural truth always comes from the survey; the CSE proposes contents.
        scene.footprint = base.footprint
        scene.ceiling_height = base.ceiling_height
        scene.zones = base.zones
        scene.walls = base.walls
        scene = sanitize(scene, survey)
        scene.meta.setdefault("summary", "Consensus scene assembled by the CSE.")
        scene.meta["synthesis"] = "openai"
        return scene, "openai", warnings
    except Exception as exc:  # noqa: BLE001
        warnings.append(f"CSE failed ({type(exc).__name__}); deterministic fusion used.")
        log.warning("CSE fell back: %s: %s", type(exc).__name__, str(exc)[:600], exc_info=True)
        scene = build_fallback(project, survey, findings)
        scene = sanitize(scene, survey)
        scene.meta["synthesis"] = "fallback"
        return scene, "fallback", warnings


# ------------------------------------------------------- zone transitions

def _zone_at(zones: list[WorldZone], x: float, z: float) -> WorldZone | None:
    for zone in zones:
        if len(zone.polygon) >= 3 and _inside(zone.polygon, x, z):
            return zone
    return None


def _nearest_edge_pair(a: list[list[float]], b: list[list[float]]):
    best = None
    for i in range(len(a)):
        ax1, az1 = a[i]
        ax2, az2 = a[(i + 1) % len(a)]
        for j in range(len(b)):
            bx1, bz1 = b[j]
            bx2, bz2 = b[(j + 1) % len(b)]
            for t in (0.0, 0.25, 0.5, 0.75, 1.0):
                px, pz = ax1 + (ax2 - ax1) * t, az1 + (az2 - az1) * t
                dx, dz = bx2 - bx1, bz2 - bz1
                len2 = dx * dx + dz * dz
                u = 0.0 if len2 <= 1e-9 else ((px - bx1) * dx + (pz - bz1) * dz) / len2
                u = max(0.0, min(1.0, u))
                qx, qz = bx1 + dx * u, bz1 + dz * u
                dist = math.hypot(px - qx, pz - qz)
                if best is None or dist < best[0]:
                    best = (dist, (px + qx) / 2, (pz + qz) / 2)
    return best


def zone_portals(zones: list[WorldZone], walls: list[WorldWall]) -> list[dict]:
    """Doorways that link two zones, in plan meters.

    Uses door openings on shared walls first; when the survey lost the wall, it
    falls back to the nearest pair of zone edges so adjacent rooms still get a
    transition.
    """
    portals: list[dict] = []

    def add(a: WorldZone, b: WorldZone, x: float, z: float) -> None:
        if a.id == b.id:
            return
        for existing in portals:
            if {existing["a_zone"], existing["b_zone"]} == {a.id, b.id}:
                if math.hypot(existing["x"] - x, existing["z"] - z) < 3.0:
                    return
        ac = _centroid(a.polygon)
        bc = _centroid(b.polygon)
        yaw = math.atan2(-(bc[0] - ac[0]), -(bc[1] - ac[1]))
        portals.append({
            "a_zone": a.id, "b_zone": b.id,
            "x": round(x, 2), "z": round(z, 2), "yaw": round(yaw, 3),
        })

    for wall in walls:
        ax, az = wall.a
        bx, bz = wall.b
        length = math.hypot(bx - ax, bz - az)
        if length < 0.5:
            continue
        ux, uz = (bx - ax) / length, (bz - az) / length
        nx, nz = -uz, ux
        for opening in wall.openings:
            if opening.type not in {"door", "opening"}:
                continue
            mid = opening.start + opening.width / 2
            px, pz = ax + ux * mid, az + uz * mid
            for probe in (0.7, 1.1, 1.6):
                a = _zone_at(zones, px + nx * probe, pz + nz * probe)
                b = _zone_at(zones, px - nx * probe, pz - nz * probe)
                if a and b and a.id != b.id:
                    add(a, b, px, pz)
                    break

    seen: set[frozenset[str]] = {
        frozenset((p["a_zone"], p["b_zone"])) for p in portals
    }
    for i, a in enumerate(zones):
        for b in zones[i + 1:]:
            if frozenset((a.id, b.id)) in seen:
                continue
            if len(a.polygon) < 3 or len(b.polygon) < 3:
                continue
            pair = _nearest_edge_pair(a.polygon, b.polygon)
            if pair and pair[0] <= 1.2:
                add(a, b, pair[1], pair[2])
                seen.add(frozenset((a.id, b.id)))
    return portals
