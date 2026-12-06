"""Build a ventilation survey in the captured world's own frame.

The Atlas world has its own metric frame (walk bounds + capture track). The
plan-based scene of `--source` was drawn in a different frame, so nothing lines
up with the splat. This tool derives a new project whose footprint, zones,
equipment and vent candidates all live in the world frame, which lets the
airflow overlay, still-air hotspots and placement advisor run inside the
photoreal aisle.

    python tools/make_twin_survey.py --source prj_74000ff61c87
"""

import argparse
import time

from app import db

NAME = "Rack Aisle — twin survey"


def _rect(x0, z0, x1, z1):
    return [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]


def _obj(oid, label, category, x, y, z, size, color, heat, source="structure"):
    return {
        "id": oid,
        "label": label,
        "category": category,
        "position": [x, y, z],
        "rotation_y": 0.0,
        "size": size,
        "color": color,
        "heat": heat,
        "confidence": 0.72,
        "source": source,
    }


def build(source_id: str) -> dict:
    source = db.get_resource(source_id)
    if not source:
        raise SystemExit(f"no project {source_id}")
    twin = db.get_resource(f"twin-{source_id}")
    if not twin:
        raise SystemExit(f"no twin for {source_id}")
    world = dict((twin.get("meta") or {}).get("world_model") or {})
    if not world.get("splat_url"):
        raise SystemExit(f"{source_id} has no splat world")

    now = time.time()
    bounds = world.get("bounds") or {"minX": -10, "maxX": 10, "minZ": -4, "maxZ": 4}
    min_x, max_x = bounds["minX"] - 0.6, bounds["maxX"] + 0.6
    min_z, max_z = bounds["minZ"] - 0.5, bounds["maxZ"] + 1.6

    world.update({"twin_frame": True, "source_project": source_id})

    zones = [
        {
            "id": "zone-west", "name": "West bays", "kind": "storage",
            "polygon": _rect(min_x, min_z, 0.0, max_z), "ceiling": 6.0,
        },
        {
            "id": "zone-mid", "name": "Mid aisle", "kind": "storage",
            "polygon": _rect(0.0, min_z, 8.5, max_z), "ceiling": 6.0,
        },
        {
            "id": "zone-east", "name": "Dock cross aisle", "kind": "loading",
            "polygon": _rect(8.5, min_z, max_x, max_z), "ceiling": 6.0,
        },
    ]

    objects = [
        # Two rack banks make the aisle: they deflect air and shade their wake.
        _obj("obj-r1", "Rack bank, left", "rack", -0.1, 2.3, -4.15, [23.6, 4.6, 4.5], "#475569", "low"),
        _obj("obj-r2", "Rack bank, right", "rack", -0.1, 2.3, 3.10, [23.6, 4.6, 1.40], "#475569", "low"),
        _obj("obj-f1", "Forklift", "vehicle", 12.0, 0.7, -1.20, [1.6, 1.4, 2.6], "#b45309", "medium", "survey"),
        _obj("obj-w1", "Shrink-wrap bench", "workbench", 6.5, 0.5, 1.50, [2.0, 1.0, 0.8], "#8b6b4a", "medium", "survey"),
    ]

    hvac = [
        # One existing supply fan at the dock end; its reach stops well short of
        # the west bays, which is exactly the dead air the advisor is for.
        _obj("obj-6", "Existing dock fan", "fan", 13.40, 2.40, 0.50, [0.9, 0.8, 0.7], "#cbd5e1", "low", "hvac"),
    ]

    candidates = [
        # The surveyed mounting points sit at the dock end. Up the aisle there is
        # nothing but a weak cross-draft, which is the dead air the advisor finds.
        {"id": "vc-1", "position": [12.20, 2.8, -3.60], "facing": 0.4,
         "reason": "Dock wall; covers the cross aisle where the walker starts."},
        {"id": "vc-2", "position": [9.80, 2.8, -1.20], "facing": 2.6,
         "reason": "Rack face at the dock end; turns air into the aisle mouth."},
        {"id": "vc-3", "position": [13.60, 2.8, 1.20], "facing": 3.6,
         "reason": "Dock wall opposite the existing fan; keeps the crossing ventilated."},
    ]

    spawn = {
        "position": [12.495, 1.552, -4.393],
        "yaw": 1.7959,
    }

    scene = {
        "resourceType": "DigitalTwin",
        "id": "",  # filled after the project id is known
        "project_id": "",
        "version": "1.0",
        "units": "m",
        "footprint": _rect(min_x, min_z, max_x, max_z),
        "ceiling_height": 6.0,
        "walls": [],
        "zones": zones,
        "objects": objects,
        "existing_ventilation": hvac,
        "vent_candidates": candidates,
        "spawn": spawn,
        "stats": {
            "zones": len(zones),
            "walls": 0,
            "objects": len(objects) + len(hvac),
            "openings": 0,
            "vent_candidates": len(candidates),
        },
        "meta": {
            "summary": (
                "Ventilation survey of the captured rack aisle, solved in the "
                "splat's own metric frame."
            ),
            "facility": "Storage Rack Hall",
            "facility_type": "warehouse",
            "photo_count": int((twin.get("meta") or {}).get("photo_count") or 0),
            "vision_model": "gemini",
            "cse_model": "deterministic",
            "synthesis": "fallback",
            "updated_at": now,
            "twin_frame": True,
            "source_project": source_id,
            "world_model": world,
            "walk_bounds": {
                "minX": bounds["minX"], "maxX": bounds["maxX"],
                "minZ": bounds["minZ"], "maxZ": bounds["maxZ"],
            },
            "walk_track": world.get("track") or [],
            "walk_radius": world.get("walk_radius") or 1.0,
        },
    }

    existing = None
    for project in db.list_resources("FacilityProject"):
        twin_now = db.get_resource(f"twin-{project['id']}")
        if not twin_now:
            continue
        meta = twin_now.get("meta") or {}
        if meta.get("twin_frame") and meta.get("source_project") == source_id:
            existing = project
            break

    if existing:
        pid = existing["id"]
        project = existing
    else:
        pid = db.new_id("prj")
        project = {
            "resourceType": "FacilityProject", "id": pid, "name": NAME,
            "facility_type": "warehouse",
            "width_m": round(max_x - min_x, 1),
            "ceiling_m": 6.0, "status": "ready",
            "created_at": now,
        }
    project["status"] = "ready"
    project["updated_at"] = now
    scene["id"] = f"twin-{pid}"
    scene["project_id"] = pid
    scene["meta"]["source_project"] = source_id
    db.put_resource("FacilityProject", pid, project, pid)
    db.put_resource("DigitalTwin", f"twin-{pid}", scene, pid)
    db.audit("pipeline", "twin.survey", f"{pid} <- {source_id} frame=world")
    return {"project_id": pid, "name": project["name"], "footprint": scene["footprint"]}


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--source", required=True)
    args = ap.parse_args()
    print(build(args.source))
