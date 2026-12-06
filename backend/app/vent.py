"""Layer 4: ventilation analytics.

Fast steady-state estimate for the pilot area, derived from the twin's
equipment heat map and room volume. Every number is labelled as modelled —
there are no physical sensors in the loop yet. When a validated OpenFOAM case
exists for a hall, its fields can replace `field()` and its probe outputs can
replace `_readings()` without touching the API shape.

Baseline ventilation is not invented from a constant: it is estimated from the
traced doorways with the same buoyancy relation the door model uses. Rooms with
no traced doorway report no baseline rather than a made-up number.
"""

import math
import time

from . import db

AMBIENT_C = 26.0
PM_OUT = 9.0
CO2_OUT = 520.0

DOOR_CD = 0.6
DOOR_DT = 2.0  # assumed indoor-outdoor difference for the doorway exchange
DOOR_T = 300.0

FAN_M3H = 3000.0
FAN_KW = 0.75
CAPTURE_EFF = 0.3  # share of fan flow assumed to dilute the room (unmeasured)
RUN_HOURS = 12 * 250
FAN_EXPOSURE_TRIGGER = 0.6
MAX_FANS = 4

HEAT_TEMP = {"high": 3.6, "medium": 1.8, "low": 0.6}
HEAT_PM = {"high": 46.0, "medium": 21.0, "low": 7.0}


def _area(poly: list[list[float]]) -> float:
    s = 0.0
    for i in range(len(poly)):
        x1, z1 = poly[i]
        x2, z2 = poly[(i + 1) % len(poly)]
        s += x1 * z2 - x2 * z1
    return abs(s) / 2.0


def _centroid(poly: list[list[float]]) -> tuple[float, float]:
    if not poly:
        return (0.0, 0.0)
    return (
        sum(p[0] for p in poly) / len(poly),
        sum(p[1] for p in poly) / len(poly),
    )


def _inside(poly: list[list[float]], x: float, z: float) -> bool:
    ok = False
    j = len(poly) - 1
    for i in range(len(poly)):
        xi, zi = poly[i]
        xj, zj = poly[j]
        if (zi > z) != (zj > z) and x < (xj - xi) * (z - zi) / ((zj - zi) or 1e-9) + xi:
            ok = not ok
        j = i
    return ok


def _dist(a: tuple[float, float], b: tuple[float, float]) -> float:
    return math.hypot(a[0] - b[0], a[1] - b[1])


def _exposure(temp: float, pm: float, co2: float, air: float) -> float:
    """0..1 mixture; 1 is a bad work spot."""
    score = (
        0.35 * min(1.0, max(0.0, (temp - 23.0) / 8.0))
        + 0.40 * min(1.0, pm / 75.0)
        + 0.15 * min(1.0, max(0.0, (co2 - 500.0) / 700.0))
        + 0.10 * (1.0 - min(1.0, air / 0.6))
    )
    return round(min(1.0, score), 3)


def _sources(scene: dict) -> list[dict]:
    out = []
    for obj in (scene.get("objects") or []) + (scene.get("existing_ventilation") or []):
        pos = obj.get("position") or [0, 0, 0]
        out.append({
            "label": obj.get("label") or obj.get("id"),
            "category": obj.get("category") or "other",
            "heat": obj.get("heat") or "low",
            "position": (float(pos[0]), float(pos[2])),
        })
    return out


def _zone_id_of(scene: dict, x: float, z: float) -> str:
    for zone in scene.get("zones") or []:
        if _inside(zone.get("polygon") or [], x, z):
            return str(zone.get("id") or zone.get("name") or "area")
    zones = scene.get("zones") or [{"id": "area", "name": "area", "polygon": [[0, 0]]}]
    best = min(zones, key=lambda zn: math.dist(_centroid(zn.get("polygon") or [[0, 0]]), (x, z)))
    return str(best.get("id") or best.get("name") or "area")


def _door_flow(scene: dict) -> tuple[dict[str, float], dict[str, int]]:
    """Doorway buoyancy exchange per zone, q = ⅓·Cd·W·H^1.5·√(gΔT/T).

    Uses the traced door width and height. `DOOR_DT` is the assumed
    indoor-outdoor temperature difference, so the result is an estimate and is
    labelled as such — it is not a measured air-change rate.
    """
    q: dict[str, float] = {}
    count: dict[str, int] = {}
    for door in scene.get("doors") or []:
        w = float(door.get("width") or 0.0)
        h = float(door.get("height") or 0.0)
        if w <= 0 or h <= 0:
            continue
        flow = (1.0 / 3.0) * DOOR_CD * w * h**1.5 * math.sqrt(9.81 * DOOR_DT / DOOR_T)
        for zid in {str(door.get("zone_a")), str(door.get("zone_b"))}:
            q[zid] = q.get(zid, 0.0) + flow
            count[zid] = count.get(zid, 0) + 1
    return q, count


def _sensor_nodes(scene: dict) -> list[dict]:
    """One machine sensor for every room's hottest source, plus one ambient node
    per room, so every room on the floor is covered by the report."""
    zones = scene.get("zones") or []
    srcs = [s for s in _sources(scene) if s["heat"] != "low" or s["category"] in ("machine", "tank", "press")]
    hottest: dict[str, dict] = {}
    for src in srcs:
        zid = _zone_id_of(scene, *src["position"])
        current = hottest.get(zid)
        if current is None or HEAT_PM[src["heat"]] > HEAT_PM[current["heat"]]:
            hottest[zid] = src

    nodes: list[dict] = []
    for zone in zones:
        zid = str(zone.get("id") or zone.get("name"))
        src = hottest.get(zid)
        if not src:
            continue
        x, z = src["position"]
        nodes.append({
            "id": f"sen-{len(nodes) + 1}",
            "name": src["label"],
            "zone": zone.get("name") or zid,
            "zone_id": zid,
            "position": [round(x + 0.45, 2), 1.35, round(z + 0.45, 2)],
        })
    for zone in zones:
        zid = str(zone.get("id") or zone.get("name"))
        cx, cz = _centroid(zone.get("polygon") or [[0, 0]])
        nodes.append({
            "id": f"sen-amb-{len(nodes) + 1}",
            "name": f"{zone.get('name', 'Zone')} ambient",
            "zone": zone.get("name", "Zone"),
            "zone_id": zid,
            "position": [round(cx, 2), 1.35, round(cz, 2)],
        })
    return nodes


def _readings(scene: dict, node: dict, dilution: float = 1.0) -> dict:
    px, pz = node["position"][0], node["position"][2]
    temp, pm, co2 = AMBIENT_C, PM_OUT, CO2_OUT
    air = 0.12
    for src in _sources(scene):
        d = _dist((px, pz), src["position"])
        temp += HEAT_TEMP[src["heat"]] * math.exp(-d / 6.0)
        pm += HEAT_PM[src["heat"]] * math.exp(-d / 5.0)
        co2 += 30.0 * math.exp(-d / 8.0)
    for vc in scene.get("vent_candidates") or []:
        p = vc.get("position") or [0, 0, 0]
        air += 0.35 * math.exp(-_dist((px, pz), (p[0], p[2])) / 4.0)
    if dilution > 1.0:
        # Well-mixed dilution of the excess above outdoor air. The fan flow that
        # reaches the room is CAPTURE_EFF of its rated flow — an assumption to
        # be replaced by a tracer measurement, not a fitted result.
        temp = AMBIENT_C + (temp - AMBIENT_C) / dilution
        pm = PM_OUT + (pm - PM_OUT) / dilution
        co2 = CO2_OUT + (co2 - CO2_OUT) / dilution
        air += 0.35
    return {
        "temp_c": round(temp, 1),
        "airspeed_ms": round(air, 2),
        "pm25": round(pm, 1),
        "co2": round(co2),
        "exposure": _exposure(temp, pm, co2, air),
    }


def _avg(items: list[dict]) -> dict:
    n = max(1, len(items))
    return {
        "avg_temp_c": round(sum(r["temp_c"] for r in items) / n, 1),
        "avg_pm25": round(sum(r["pm25"] for r in items) / n, 1),
        "avg_co2": round(sum(r["co2"] for r in items) / n),
        "avg_airspeed_ms": round(sum(r["airspeed_ms"] for r in items) / n, 2),
        "exposure_index": round(sum(r["exposure"] for r in items) / n, 3),
    }


FAN_FACE_MS = 1.7
FAN_RADIUS_M = 2.6
DUCT_PULL_MS = 0.9
DUCT_RADIUS_M = 3.0


def _into_room(scene: dict, x: float, z: float) -> tuple[float, float]:
    """A supply fan blows away from its wall, toward the middle of its room."""
    for zone in scene.get("zones") or []:
        if _inside(zone.get("polygon") or [], x, z):
            cx, cz = _centroid(zone.get("polygon") or [])
            d = math.hypot(cx - x, cz - z)
            if d > 0.5:
                return ((cx - x) / d, (cz - z) / d)
    return (0.0, -1.0)


def _hvac(scene: dict) -> tuple[list, list]:
    """Existing supply fans push air in; extract ducts pull it out."""
    inlets: list[tuple[tuple[float, float], float, float]] = []
    sinks: list[tuple[tuple[float, float], float, float]] = []
    for obj in scene.get("existing_ventilation") or []:
        cat = str(obj.get("category") or "").lower()
        p = obj.get("position") or [0, 0, 0]
        x, z = float(p[0]), float(p[2])
        if cat in ("fan", "blower", "supply"):
            dx, dz = _into_room(scene, x, z)
            inlets.append(((x, z), dx, dz))
        elif cat in ("duct", "extract", "extractor", "hood"):
            yaw = float(obj.get("rotation_y") or 0.0)
            sinks.append(((x, z), -math.sin(yaw), -math.cos(yaw)))
    return inlets, sinks


def field(scene: dict, fans: list[tuple[float, float]], nx: int = 56, nz: int = 32) -> dict:
    """Coarse steady field: cross-draft + machine plumes + existing fans/ducts + extraction fans."""
    fp = scene.get("footprint") or [[0, 0], [10, 0], [10, 10], [0, 10]]
    xs = [p[0] for p in fp]
    zs = [p[1] for p in fp]
    min_x, max_x, min_z, max_z = min(xs), max(xs), min(zs), max(zs)
    u = [[0.0] * nx for _ in range(nz)]
    w = [[0.0] * nx for _ in range(nz)]
    srcs = [s for s in _sources(scene) if s["heat"] != "low"]
    inlets, sinks = _hvac(scene)
    jets = []
    for vc in scene.get("vent_candidates") or []:
        p = vc.get("position") or [0, 0, 0]
        yaw = float(vc.get("facing") or 0.0)
        jets.append(((p[0], p[2]), 1.3, -math.sin(yaw), -math.cos(yaw), 2.6))
    for (sx, sz), dx, dz in inlets:
        jets.append(((sx, sz), FAN_FACE_MS, dx, dz, FAN_RADIUS_M))
    for f in fans:
        jets.append((f, 1.9, 0.0, -1.0, 2.2))
    for iz in range(nz):
        z = min_z + (iz + 0.5) / nz * (max_z - min_z)
        for ix in range(nx):
            x = min_x + (ix + 0.5) / nx * (max_x - min_x)
            vx, vz = 0.16, 0.0
            for (sx, sz), mag, dx, dz, rad in jets:
                d = math.hypot(x - sx, z - sz)
                g = mag * math.exp(-(d * d) / (2.0 * rad * rad))
                vx += dx * g
                vz += dz * g
            for (sx, sz), ax, az in sinks:
                d = math.hypot(x - sx, z - sz)
                dd = max(d, 0.35)
                g = DUCT_PULL_MS * math.exp(-(d * d) / (2.0 * DUCT_RADIUS_M * DUCT_RADIUS_M))
                vx += (-(x - sx) / dd * 0.75 + ax * 0.25) * g
                vz += (-(z - sz) / dd * 0.75 + az * 0.25) * g
            for src in srcs:
                d = _dist((x, z), src["position"])
                g = {"high": 0.55, "medium": 0.32, "low": 0.15}[src["heat"]] * math.exp(-d / 3.2)
                if d > 1e-3:
                    vx += (x - src["position"][0]) / d * g
                    vz += (z - src["position"][1]) / d * g
            u[iz][ix] = round(vx, 3)
            w[iz][ix] = round(vz, 3)
    return {
        "nx": nx, "nz": nz,
        "min_x": round(min_x, 2), "max_x": round(max_x, 2),
        "min_z": round(min_z, 2), "max_z": round(max_z, 2),
        "u": u, "w": w,
    }


def report(project_id: str) -> dict | None:
    twin = db.get_resource(f"twin-{project_id}")
    if not twin:
        return None
    scene = twin
    fp = scene.get("footprint") or []
    area = _area(fp) if len(fp) >= 3 else 100.0
    volume = area * float(scene.get("ceiling_height") or 6.0)

    nodes = _sensor_nodes(scene)
    baseline = {n["id"]: _readings(scene, n) for n in nodes}
    hotspots = sorted(nodes, key=lambda n: baseline[n["id"]]["exposure"], reverse=True)[:3]

    door_q, door_count = _door_flow(scene)
    fan_q = CAPTURE_EFF * FAN_M3H / 3600.0

    # One extract fan per room whose worst sensor is over the trigger, worst first.
    per_zone: dict[str, list[dict]] = {}
    for n in nodes:
        per_zone.setdefault(n["zone_id"], []).append(n)
    room_worst = [
        (baseline[max(group, key=lambda n: baseline[n["id"]]["exposure"])["id"]]["exposure"],
         zid, max(group, key=lambda n: baseline[n["id"]]["exposure"]))
        for zid, group in per_zone.items()
    ]
    room_worst.sort(key=lambda item: item[0], reverse=True)
    fan_zones: set[str] = set()
    fans: list[tuple[float, float]] = []
    for exposure, zid, node in room_worst:
        if len(fans) >= MAX_FANS or exposure < FAN_EXPOSURE_TRIGGER:
            break
        fans.append((float(node["position"][0]), float(node["position"][2])))
        fan_zones.add(zid)

    dilution: dict[str, float] = {}
    for zid in fan_zones:
        qd = door_q.get(zid, 0.0)
        dilution[zid] = 1.0 + fan_q / max(qd, 0.4 * fan_q)
    proposed = {
        n["id"]: _readings(scene, n, dilution.get(n["zone_id"], 1.0)) for n in nodes
    }

    fan_ach_floor = round(len(fans) * FAN_M3H / max(volume, 1.0), 2)
    inlets, sinks = _hvac(scene)
    hvac_note = (
        f"Existing HVAC in the survey drives the field: {len(inlets)} supply fan(s) as inlets, "
        f"{len(sinks)} extract duct(s) as sinks."
        if inlets or sinks
        else "No existing supply fan or extract duct in the survey — the field starts from cross-draft only."
    )
    kwh_post = FAN_KW * len(fans) * RUN_HOURS

    sensors = []
    for n in nodes:
        b, p = baseline[n["id"]], proposed[n["id"]]
        sensors.append({
            **n,
            "baseline": b,
            "post": p,
            "reduction": round((b["exposure"] - p["exposure"]) / max(b["exposure"], 1e-6) * 100, 1),
        })

    rooms = []
    for zone in scene.get("zones") or []:
        zid = str(zone.get("id") or zone.get("name"))
        poly = zone.get("polygon") or []
        if len(poly) < 3:
            continue
        zarea = _area(poly)
        zvol = zarea * float(scene.get("ceiling_height") or 6.0)
        group = per_zone.get(zid) or []
        b_avg = _avg([baseline[n["id"]] for n in group]) if group else None
        p_avg = _avg([proposed[n["id"]] for n in group]) if group else None
        worst = max(group, key=lambda n: baseline[n["id"]]["exposure"]) if group else None
        door_ach = (
            round(door_q.get(zid, 0.0) * 3600.0 / max(zvol, 1.0), 2)
            if door_count.get(zid, 0) > 0
            else None
        )
        fan_ach = round(FAN_M3H / max(zvol, 1.0), 2) if zid in fan_zones else 0.0
        rooms.append({
            "id": zid,
            "name": zone.get("name") or zid,
            "kind": zone.get("kind"),
            "area_m2": round(zarea, 1),
            "volume_m3": round(zvol),
            "sensors": len(group),
            "doors": door_count.get(zid, 0),
            "ach_baseline": door_ach,
            "ach_added": fan_ach,
            "ach_post": round(door_ach + fan_ach, 2) if door_ach is not None else None,
            "fans": 1 if zid in fan_zones else 0,
            "baseline": b_avg,
            "post": p_avg,
            "exposure_cut_pct": (
                round((b_avg["exposure_index"] - p_avg["exposure_index"])
                      / max(b_avg["exposure_index"], 1e-6) * 100, 1)
                if b_avg and p_avg else None
            ),
            "worst": (
                {
                    "sensor": worst["id"], "label": worst["name"],
                    "exposure": baseline[worst["id"]]["exposure"],
                }
                if worst else None
            ),
        })

    base_avg = _avg(list(baseline.values()))
    post_avg = _avg(list(proposed.values()))
    pilot = {
        "name": hotspots[0]["zone"] if hotspots else "Pilot area",
        "exposure_cut_pct": round((base_avg["exposure_index"] - post_avg["exposure_index"]) / max(base_avg["exposure_index"], 1e-6) * 100, 1),
        "pm_cut_pct": round((base_avg["avg_pm25"] - post_avg["avg_pm25"]) / max(base_avg["avg_pm25"], 1e-6) * 100, 1),
        "temp_drop_c": round(base_avg["avg_temp_c"] - post_avg["avg_temp_c"], 1),
        "fans": len(fans),
    }

    return {
        "modelled": True,
        "project_id": project_id,
        "updated_at": time.time(),
        "room": {
            "area_m2": round(area, 1),
            "volume_m3": round(volume),
            "ach_baseline": None,
            "ach_post": None,
            "ach_added": fan_ach_floor,
        },
        "sensors": sensors,
        "rooms": rooms,
        "hotspots": [
            {
                "rank": i + 1,
                "sensor": h["id"],
                "label": h["name"],
                "zone": h["zone"],
                "position": [h["position"][0], h["position"][2]],
                "exposure": baseline[h["id"]]["exposure"],
                "pm25": baseline[h["id"]]["pm25"],
                "temp_c": baseline[h["id"]]["temp_c"],
            }
            for i, h in enumerate(hotspots)
        ],
        "baseline": base_avg,
        "post": post_avg,
        "energy": {
            "fans_baseline": 0,
            "fans_proposed": len(fans),
            "fan_kw": FAN_KW,
            "hours_year": RUN_HOURS,
            "kwh_year_baseline": 0,
            "kwh_year_post": round(kwh_post),
            "delta_pct": None,
            "note": (
                "Proposed local extraction energy only. Baseline ventilation energy is not metered, "
                "so no saving is claimed — meter both sides before comparing."
            ),
        },
        "pilot": pilot,
        "flow": field(scene, fans),
        "assumptions": [
            f"Room volume {volume:.0f} m³ from the surveyed footprint × ceiling.",
            f"Baseline ACH is estimated from traced doorways with q = ⅓·Cd·W·H^1.5·√(gΔT/T) at an assumed "
            f"{DOOR_DT:.0f} K indoor-outdoor difference. Rooms without a traced doorway report no baseline. "
            "This is an estimate, not a measurement.",
            f"Proposed extraction adds {FAN_M3H:.0f} m³/h per fan; the share that dilutes the room is "
            f"{CAPTURE_EFF*100:.0f}% (assumed capture efficiency).",
            "Source strengths come from the twin's heat classification (high/medium/low), not from metered machines.",
            hvac_note,
            "These are model estimates. The measured before/after comes from the sensing testbed "
            "(MQTT nodes → PostgreSQL), not from this report.",
        ],
    }
