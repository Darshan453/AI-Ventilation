"""Floor plan → rooms, doors and equipment (computer vision first, GenAI second).

Geometry is extracted deterministically with OpenCV so it is exact and repeatable:
  1. render the drawing (PDF page or image) to a clean grey raster;
  2. walls = long straight strokes that are thick, or pairs of parallel thin lines
     (the usual CAD wall), horizontal and vertical;
  3. gaps between collinear wall runs are bridged — each bridge is a door/opening;
  4. rooms = connected free space inside the building, as polygons;
  5. equipment = clusters of non-wall ink inside rooms, as boxes.
GenAI (Gemini) then only *labels* those numbered marks — room names, equipment type and
heat class, and a scale estimate. It cannot move or invent geometry.

CLI:  python -m app.plan_extract <plan.pdf|png|jpg> <out_dir> [--no-ai]
"""

from __future__ import annotations

import base64
import json
import math
import re
import sys
from pathlib import Path

import cv2
import numpy as np

MAX_SIDE = 2400   # render/upscale target for the longest side, px
MIN_SIDE = 1600

CATEGORIES = [
    "furnace", "oven", "boiler", "dryer", "reactor", "generator", "compressor", "machine", "chiller",
    "transformer", "centrifuge", "pump", "panel", "tank", "conveyor", "rack", "workbench", "fan",
    "vehicle", "furniture", "other",
]


# --------------------------------------------------------------------------- loading

def load_drawing(data: bytes, filename: str) -> np.ndarray:
    """Return a grey uint8 image of the drawing, longest side scaled into [MIN_SIDE, MAX_SIDE]."""
    name = filename.lower()
    if name.endswith(".pdf") or data[:4] == b"%PDF":
        import pymupdf
        doc = pymupdf.open(stream=data, filetype="pdf")
        page = doc[0]
        page.remove_rotation()
        r = page.rect
        zoom = MAX_SIDE / max(r.width, r.height)
        pix = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), alpha=False)
        img = np.frombuffer(pix.samples, np.uint8).reshape(pix.height, pix.width, pix.n)
        g = cv2.cvtColor(img, cv2.COLOR_RGB2GRAY) if pix.n >= 3 else img[:, :, 0]
    else:
        arr = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_UNCHANGED)
        if arr is None:
            raise ValueError("Could not read the image — upload a PDF, PNG or JPG.")
        if arr.ndim == 3 and arr.shape[2] == 4:
            a = arr[:, :, 3:4].astype(np.float32) / 255.0
            arr = (arr[:, :, :3] * a + 255 * (1 - a)).astype(np.uint8)
        g = cv2.cvtColor(arr, cv2.COLOR_BGR2GRAY) if arr.ndim == 3 else arr
    side = max(g.shape)
    if side < MIN_SIDE or side > MAX_SIDE:
        s = (MIN_SIDE if side < MIN_SIDE else MAX_SIDE) / side
        g = cv2.resize(g, None, fx=s, fy=s, interpolation=cv2.INTER_CUBIC if s > 1 else cv2.INTER_AREA)
    return g


# --------------------------------------------------------------------------- geometry

def _runs(line: np.ndarray):
    """Start/end indices of True runs in a 1-D bool array."""
    d = np.diff(np.concatenate(([0], line.astype(np.int8), [0])))
    return np.flatnonzero(d == 1), np.flatnonzero(d == -1)


def _cap_thickness(band: np.ndarray, horiz: bool, tmax: int) -> np.ndarray:
    """Drop parts of a wall band that are thicker than `tmax` across it (merged equipment, hatching)."""
    b = band.copy()
    A = b.T if horiz else b  # rows of A run across the band
    for i in range(A.shape[0]):
        s, e = _runs(A[i] > 0)
        for a0, a1 in zip(s, e):
            if a1 - a0 > tmax:
                A[i, a0:a1] = 0
    return b


def wall_mask(g: np.ndarray, unit: float) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Horizontal and vertical wall bands. `unit` ≈ 1% of the longest side, px."""
    ink = (g < 150).astype(np.uint8)
    L = max(15, int(2.2 * unit))           # minimum straight run for a wall
    gap = max(3, int(0.9 * unit))          # max spacing of a double-line wall
    thick = max(3, int(0.28 * unit))       # minimum band thickness
    out = []
    for horiz in (True, False):
        k_long = cv2.getStructuringElement(cv2.MORPH_RECT, (L, 1) if horiz else (1, L))
        long_ = cv2.morphologyEx(ink, cv2.MORPH_OPEN, k_long)
        # merge parallel lines ≤ gap apart into one band, then keep bands ≥ `thick` across
        k_cross = cv2.getStructuringElement(cv2.MORPH_RECT, (1, gap) if horiz else (gap, 1))
        band = cv2.morphologyEx(long_, cv2.MORPH_CLOSE, k_cross)
        k_thick = cv2.getStructuringElement(cv2.MORPH_RECT, (1, thick) if horiz else (thick, 1))
        band = cv2.morphologyEx(band, cv2.MORPH_OPEN, k_thick)
        band = _cap_thickness(band, horiz, max(thick + 1, int(1.7 * unit)))
        band = cv2.morphologyEx(band, cv2.MORPH_OPEN, k_long)
        out.append(band)
    # bold strokes: CAD wall lines are drawn heavier than equipment linework
    kb = max(3, int(round(0.4 * unit)))
    bold = cv2.morphologyEx(ink, cv2.MORPH_OPEN, np.ones((kb, kb), np.uint8))
    for n, horiz in enumerate((True, False)):
        k_long = cv2.getStructuringElement(cv2.MORPH_RECT, (L, 1) if horiz else (1, L))
        out[n] = out[n] | cv2.morphologyEx(bold, cv2.MORPH_OPEN, k_long)
    bh, bv = out
    return bh, bv, ink


def bridge_gaps(band: np.ndarray, horiz: bool, max_gap: int, min_run: int):
    """Bridge gaps between collinear wall runs. Returns the sealed band and the bridges."""
    b = band.copy()
    bridges = []
    A = b if horiz else b.T
    seen = set()
    for i in range(A.shape[0]):
        s, e = _runs(A[i] > 0)
        for k in range(len(s) - 1):
            if e[k] - s[k] < min_run or e[k + 1] - s[k + 1] < min_run:
                continue
            g0, g1 = e[k], s[k + 1]
            if 0 < g1 - g0 <= max_gap:
                A[i, g0:g1] = 1
                key = (g0 // 3, g1 // 3)
                bridges.append((i, g0, g1))
                seen.add(key)
    # collapse per-row bridges into one per gap (same g0/g1 over consecutive rows)
    merged: dict[tuple[int, int], list[int]] = {}
    for i, g0, g1 in bridges:
        merged.setdefault((round(g0 / 4), round(g1 / 4)), []).append((i, g0, g1))
    gaps = []
    for rows in merged.values():
        rs = [r[0] for r in rows]
        g0 = int(np.median([r[1] for r in rows])); g1 = int(np.median([r[2] for r in rows]))
        c = (min(rs) + max(rs)) / 2
        gaps.append({"horiz": horiz, "c": c, "a": g0, "b": g1, "t": max(rs) - min(rs) + 1})
    return (A if horiz else A.T), gaps


def building_mask(walls: np.ndarray, unit: float) -> np.ndarray:
    """The building footprint: the largest shape enclosed by the (heavily closed) wall network."""
    k = int(4 * unit) | 1
    closed = cv2.morphologyEx(walls, cv2.MORPH_CLOSE, np.ones((k, k), np.uint8))
    cs, _ = cv2.findContours(closed, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    m = np.zeros_like(walls)
    if cs:
        # convex hull: a broken exterior wall must not carve a notch into the building
        cv2.drawContours(m, [cv2.convexHull(max(cs, key=cv2.contourArea))], -1, 1, -1)
    # clip to the frame of the longest wall lines (the exterior walls), so drawing furniture
    # outside the building (title blocks, vehicles, north arrows) can't be pulled in
    H, W = walls.shape
    fr = _frame(walls, unit)
    if fr:
        x0, y0, x1, y1 = fr
        clip = np.zeros_like(m); clip[y0:y1 + 1, x0:x1 + 1] = 1
        m &= clip
    return m


def _frame(walls: np.ndarray, unit: float):
    """Extent of the exterior walls: the outermost wall lines at least 35% of the building long."""
    H, W = walls.shape
    rows = (walls > 0).sum(axis=1); cols = (walls > 0).sum(axis=0)
    ys = np.flatnonzero(rows >= 0.35 * W); xs = np.flatnonzero(cols >= 0.35 * H)
    if len(ys) < 2 or len(xs) < 2:
        return None
    return int(xs[0]), int(ys[0]), int(xs[-1]), int(ys[-1])


def extend_ends(band: np.ndarray, other: np.ndarray, horiz: bool, ext: int, min_run: int):
    """Extend wall runs whose end stops short of another wall (≤ ext px). Returns band and the openings."""
    b = band.copy()
    A = b if horiz else b.T
    O = (other if horiz else other.T) > 0
    hits = []
    n = A.shape[1]
    for i in range(A.shape[0]):
        s, e = _runs(A[i] > 0)
        for a0, a1 in zip(s, e):
            if a1 - a0 < min_run:
                continue
            seg = O[i, a1:min(n, a1 + ext)]            # forward from the end
            k = np.flatnonzero(seg)
            if len(k) and k[0] > 1:
                A[i, a1:a1 + k[0]] = 1; hits.append((i, a1, a1 + int(k[0])))
            seg = O[i, max(0, a0 - ext):a0][::-1]       # backward from the start
            k = np.flatnonzero(seg)
            if len(k) and k[0] > 1:
                A[i, a0 - k[0]:a0] = 1; hits.append((i, a0 - int(k[0]), a0))
    merged: dict[tuple[int, int], list] = {}
    for i, g0, g1 in hits:
        merged.setdefault((round(g0 / 4), round(g1 / 4)), []).append((i, g0, g1))
    gaps = []
    for rows in merged.values():
        rs = [r[0] for r in rows]
        gaps.append({"horiz": horiz, "c": (min(rs) + max(rs)) / 2, "a": int(np.median([r[1] for r in rows])),
                     "b": int(np.median([r[2] for r in rows])), "t": max(rs) - min(rs) + 1})
    return (A if horiz else A.T), gaps


def rooms_from_walls(walls: np.ndarray, unit: float, bmask: np.ndarray):
    """Label enclosed free space inside the building. Returns label image and the room ids kept."""
    edge = cv2.morphologyEx(bmask, cv2.MORPH_GRADIENT, np.ones((3, 3), np.uint8))
    w2 = ((walls > 0) | (edge > 0)).astype(np.uint8)
    free = ((cv2.dilate(w2, np.ones((3, 3), np.uint8)) == 0) & (bmask > 0)).astype(np.uint8)
    n, lab, st, _ = cv2.connectedComponentsWithStats(free, 4)
    keep = []
    min_area = (2.2 * unit) ** 2
    for i in range(1, n):
        if st[i][4] >= min_area:
            keep.append(i)
    return lab, keep, st


def merge_fragments(lab: np.ndarray, keep: list[int], walls: np.ndarray, unit: float):
    """Merge rooms smaller than ~(6u)² into the neighbour they share the longest wall with."""
    lab = lab.copy()
    keep = list(keep)
    min_room = (6.0 * unit) ** 2
    reach = max(3, int(1.2 * unit)) | 1
    for _ in range(3):
        areas = {i: int((lab == i).sum()) for i in keep}
        small = sorted([i for i in keep if areas[i] < min_room], key=lambda i: areas[i])
        if not small:
            break
        changed = False
        for i in small:
            if i not in keep:
                continue
            m = (lab == i).astype(np.uint8)
            ring = cv2.dilate(m, np.ones((reach, reach), np.uint8)) - m
            ids, cnt = np.unique(lab[ring > 0], return_counts=True)
            cand = [(c, j) for j, c in zip(ids, cnt) if j in keep and j != i]
            if not cand:
                continue
            j = max(cand)[1]
            # absorb the fragment and the wall pixels between them
            lab[m > 0] = j
            bridge = (cv2.dilate(m, np.ones((reach, reach), np.uint8)) > 0) & (walls > 0)
            lab[bridge & (cv2.dilate((lab == j).astype(np.uint8), np.ones((reach, reach), np.uint8)) > 0)] = j
            keep.remove(i)
            changed = True
        if not changed:
            break
    return lab, keep


def polygon_of(mask: np.ndarray, unit: float) -> list[list[float]]:
    cs, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    c = max(cs, key=cv2.contourArea)
    p = cv2.approxPolyDP(c, max(1.5, 0.35 * unit), True)[:, 0, :]
    return [[float(x), float(y)] for x, y in p]


def extract_geometry(g: np.ndarray, extra_walls: list | None = None, merges: list | None = None) -> dict:
    """Rooms, doors and equipment from a grey drawing.

    extra_walls: [[x0, y0, x1, y1], …] drawing-pixel segments the reviewer added (re-segments rooms).
    merges: [["R3", "R7"], …] groups of room ids (from a run with the same extra_walls) that are one room.
    Room ids are stable for a given drawing + extra_walls, so merges refer to them safely.
    """
    H, W = g.shape
    unit = max(H, W) / 100.0
    bh, bv, ink = wall_mask(g, unit)
    max_gap = int(7 * unit)
    min_run = int(1.5 * unit)
    bh2, gh = bridge_gaps(bh, True, max_gap, min_run)
    bv2, gv = bridge_gaps(bv, False, max_gap, min_run)
    ext = int(4.5 * unit)
    bh3, eh = extend_ends(bh2, bv2 | bh2, True, ext, int(2.5 * unit))
    bv3, ev = extend_ends(bv2, bh3 | bv2, False, ext, int(2.5 * unit))
    gh += eh; gv += ev
    walls = ((bh3 | bv3) > 0).astype(np.uint8)
    for seg in extra_walls or []:
        x0, y0, x1, y1 = [int(round(v)) for v in seg[:4]]
        cv2.line(walls, (x0, y0), (x1, y1), 1, max(3, int(0.35 * unit)))
    bmask = building_mask(walls, unit)
    lab, keep, _ = rooms_from_walls(walls, unit, bmask)
    lab, keep = merge_fragments(lab, keep, walls, unit)
    keep = sorted(keep, key=lambda i: tuple(np.argwhere(lab == i)[0]))  # stable order: top-left first
    rid_of = {i: f"R{n + 1}" for n, i in enumerate(keep)}

    # equipment is found before merges so its ids don't change when rooms are merged
    wall_zone = cv2.dilate(walls, np.ones((int(0.5 * unit) | 1, int(0.5 * unit) | 1), np.uint8))
    room_mask = np.isin(lab, keep).astype(np.uint8)
    eq_ink = (ink & (1 - wall_zone) & room_mask).astype(np.uint8)
    k = int(0.7 * unit) | 1
    blobs = cv2.morphologyEx(eq_ink, cv2.MORPH_CLOSE, np.ones((k, k), np.uint8))
    n, _, est, _ = cv2.connectedComponentsWithStats(blobs, 8)
    equipment = []
    for i in range(1, n):
        x, y, w, h, a = est[i]
        if max(w, h) < 1.6 * unit or max(w, h) > 30 * unit:
            continue
        if eq_ink[y:y + h, x:x + w].sum() / max(1, w * h) < 0.04:
            continue
        ids, cnt = np.unique(lab[y:y + h, x:x + w], return_counts=True)
        cand = [(c, j) for j, c in zip(ids, cnt) if j in rid_of]
        if not cand:
            continue
        equipment.append({"bbox": [int(x), int(y), int(w), int(h)], "_lab": int(max(cand)[1]), "area_px": int(w * h)})
    equipment.sort(key=lambda e: (-e["area_px"], e["bbox"][1], e["bbox"][0]))
    equipment = equipment[:80]
    for n, e in enumerate(equipment):
        e["id"] = f"E{n + 1}"

    # merges (GenAI grouping or the reviewer): union labels and the wall pixels between them
    reach = max(3, int(1.2 * unit)) | 1
    alias = {i: i for i in keep}
    by_id = {v: k for k, v in rid_of.items()}
    for group in merges or []:
        labs = [by_id[r] for r in group if r in by_id and alias.get(by_id[r]) == by_id[r]]
        if len(labs) < 2:
            continue
        tgt = labs[0]
        for j in labs[1:]:
            m = (lab == j).astype(np.uint8)
            near = cv2.dilate(m, np.ones((reach, reach), np.uint8)) > 0
            near_t = cv2.dilate((lab == tgt).astype(np.uint8), np.ones((reach, reach), np.uint8)) > 0
            lab[m > 0] = tgt
            lab[near & near_t & (walls > 0)] = tgt
            alias[j] = tgt
            keep.remove(j)

    rooms = []
    for i in keep:
        m = cv2.dilate((lab == i).astype(np.uint8), np.ones((3, 3), np.uint8))  # give back the wall clearance
        x, y, w, h = cv2.boundingRect(m)
        members = [rid_of[j] for j, t in alias.items() if t == i]
        rooms.append({"id": rid_of[i], "members": members, "polygon": polygon_of(m, unit),
                      "bbox": [int(x), int(y), int(w), int(h)], "area_px": int((lab == i).sum())})
    for e in equipment:
        e["room"] = rid_of[alias[e.pop("_lab")]]

    # doors: every bridged/extended gap that separates two different rooms (or a room and outside)
    doors = []
    probe = int(1.2 * unit)
    seen = set()
    for gp in gh + gv:
        if gp["b"] - gp["a"] < 0.6 * unit:
            continue
        mid_along = (gp["a"] + gp["b"]) / 2
        if gp["horiz"]:
            x, y = mid_along, gp["c"]
            p1, p2 = (int(x), int(y - probe - gp["t"] / 2)), (int(x), int(y + probe + gp["t"] / 2))
        else:
            x, y = gp["c"], mid_along
            p1, p2 = (int(x - probe - gp["t"] / 2), int(y)), (int(x + probe + gp["t"] / 2), int(y))

        def room_at(p):
            px, py = p
            if px < 0 or py < 0 or px >= W or py >= H:
                return None
            j = int(lab[py, px])
            return rid_of[j] if j in keep else None
        a, b = room_at(p1), room_at(p2)
        if (a is None and b is None) or a == b:
            continue
        key = (round(x / (2 * unit)), round(y / (2 * unit)))
        if key in seen:
            continue
        seen.add(key)
        doors.append({"id": f"D{len(doors) + 1}", "x": float(x), "y": float(y), "width_px": float(gp["b"] - gp["a"]),
                      "horiz": gp["horiz"], "a": a or b, "b": b if a else None})

    pts = cv2.findNonZero(np.isin(lab, keep).astype(np.uint8))
    bx = cv2.boundingRect(pts) if pts is not None else (0, 0, W, H)
    return {
        "width_px": W, "height_px": H, "unit_px": unit,
        "building_bbox_px": [int(v) for v in bx],
        "rooms": rooms, "doors": doors, "equipment": equipment,
        "_walls": walls, "_lab": lab,
    }


# --------------------------------------------------------------------------- overlays

PALETTE = [(255, 154, 60), (56, 211, 226), (245, 192, 74), (163, 214, 92), (240, 120, 160), (120, 160, 255), (255, 106, 43), (61, 220, 151)]


def overlay(g: np.ndarray, geo: dict, marks: bool = True) -> np.ndarray:
    """Drawing with rooms shaded, doors and numbered marks — used for review and for set-of-marks prompting."""
    img = cv2.cvtColor(g, cv2.COLOR_GRAY2BGR)
    shade = img.copy()
    for n, r in enumerate(geo["rooms"]):
        pts = np.array(r["polygon"], np.int32)
        cv2.fillPoly(shade, [pts], PALETTE[n % len(PALETTE)][::-1])
    img = cv2.addWeighted(shade, 0.28, img, 0.72, 0)
    u = geo["unit_px"]
    for e in geo["equipment"]:
        x, y, w, h = e["bbox"]
        cv2.rectangle(img, (x, y), (x + w, y + h), (40, 40, 220), max(1, int(0.15 * u)))
        if marks:
            _tag(img, e["id"], x, y - 2, (40, 40, 220), u * 0.55)
    for d in geo["doors"]:
        cv2.circle(img, (int(d["x"]), int(d["y"])), max(3, int(0.45 * u)), (226, 160, 20), -1)
    if marks:
        for r in geo["rooms"]:
            x, y, w, h = r["bbox"]
            _tag(img, r["id"], x + w // 2, y + h // 2, (20, 20, 20), u * 0.9, center=True)
    return img


def _tag(img, text, x, y, color, size, center=False):
    scale = max(0.35, size / 22)
    th = max(1, int(scale * 2))
    (tw, tht), _ = cv2.getTextSize(text, cv2.FONT_HERSHEY_SIMPLEX, scale, th)
    if center:
        x, y = int(x - tw / 2), int(y + tht / 2)
    x, y = int(max(0, x)), int(max(tht + 2, y))
    cv2.rectangle(img, (x - 2, y - tht - 3), (x + tw + 2, y + 3), (255, 255, 255), -1)
    cv2.putText(img, text, (x, y), cv2.FONT_HERSHEY_SIMPLEX, scale, color, th, cv2.LINE_AA)


def png_b64(img: np.ndarray, max_side: int = 1600) -> str:
    s = min(1.0, max_side / max(img.shape[:2]))
    if s < 1:
        img = cv2.resize(img, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
    ok, buf = cv2.imencode(".png", img)
    return base64.b64encode(buf.tobytes()).decode()


# --------------------------------------------------------------------------- GenAI labelling

LABEL_PROMPT = """You are reading an industrial floor plan. A computer-vision pass has already found the
geometry and drawn numbered marks on the drawing: rooms are shaded and tagged R1, R2, …; equipment
candidates are red boxes tagged E1, E2, …. Do NOT invent new rooms or equipment and do NOT give
coordinates — only label the marks that exist.

Return JSON:
{
 "rooms": [{"id": "R1", "name": "short room name from the drawing text or its contents", "kind": "production|storage|logistics|utility|office|amenity|circulation|other", "ceiling_m": number}],
 "equipment": [{"id": "E1", "label": "what it is, short", "category": one of %s, "heat": "high|low|none", "real": true|false}],
 "groups": [{"rooms": ["R3", "R7"], "name": "name of the combined room", "why": "short reason"}],
 "scale": {"building_width_m": number, "basis": "what you used: printed dimension, door widths, trucks, standard equipment sizes…"},
 "notes": ["anything a ventilation engineer should check"]
}
"groups": the vision pass sometimes splits one physical room into several marks because heavy machinery
outlines look like walls. List marks that are really ONE room (no real wall between them — only equipment,
conveyors, dashed lines or hatching). Never group across a real wall. Leave rooms that are correct alone.
Rules: "real": false for text, dimension marks, hatching, symbols that are not physical equipment.
"heat": "high" for furnaces, ovens, boilers, gensets, compressors, kilns, dryers, presses with heaters; "low" for
motors, conveyors, panels; "none" for racks, furniture, tanks at ambient. Estimate the building's overall
width (left→right extent of the outer walls) in metres from any printed dimension, or from objects of known
size (doors ≈ 1 m, roller doors ≈ 4 m, trucks ≈ 2.5 m wide, car parking bays 2.5 m). Label every R and E.
""" % json.dumps(CATEGORIES)


async def label_with_ai(marked_png: bytes, geo: dict) -> dict:
    from . import llm
    if not llm.gemini_ready():
        return {"used": False, "reason": "No Gemini key configured — default labels used."}
    ids = f"Rooms: {', '.join(r['id'] for r in geo['rooms'])}. Equipment: {', '.join(e['id'] for e in geo['equipment'])}."
    try:
        out = await llm.with_retry(lambda: llm.gemini_json(LABEL_PROMPT + "\n" + ids, [("image/png", marked_png)], temperature=0.1))
        return {"used": True, **out}
    except Exception as exc:  # noqa: BLE001
        return {"used": False, "reason": f"Labelling failed: {exc}"[:300]}


def public(geo: dict) -> dict:
    return {k: v for k, v in geo.items() if not k.startswith("_")}


# --------------------------------------------------------------------------- pipeline

async def analyze(data: bytes, filename: str, extra_walls: list | None = None, merges: list | None = None,
                  use_ai: bool = True, carry: list | None = None) -> dict:
    """Full pipeline for the API. `carry` = [{"bbox": [x,y,w,h], "name": …, "kind": …}] names to keep on re-runs."""
    g = load_drawing(data, filename)
    user_merges = [list(m) for m in (merges or [])]
    geo0 = extract_geometry(g, extra_walls, user_merges)
    ai: dict = {"used": False, "reason": "AI labelling skipped."}
    if use_ai:
        ok, buf = cv2.imencode(".png", overlay(g, geo0))
        ai = await label_with_ai(buf.tobytes(), geo0)
    ai_groups = [list(gr.get("rooms", [])) for gr in (ai.get("groups") or []) if len(gr.get("rooms", [])) > 1] if ai.get("used") else []
    all_merges = user_merges + ai_groups
    geo = extract_geometry(g, extra_walls, all_merges) if ai_groups else geo0

    room_ai = {r.get("id"): r for r in (ai.get("rooms") or [])} if ai.get("used") else {}
    group_name = {}
    for gr in (ai.get("groups") or []) if ai.get("used") else []:
        for rid in gr.get("rooms", []):
            if gr.get("name"):
                group_name[rid] = gr["name"]
    labels_rooms = {}
    for n, r in enumerate(geo["rooms"]):
        name = next((group_name[m] for m in r["members"] if m in group_name), None)
        src = next((room_ai[m] for m in r["members"] if m in room_ai), {})
        name = name or src.get("name")
        if not name and carry:
            cx, cy = r["bbox"][0] + r["bbox"][2] / 2, r["bbox"][1] + r["bbox"][3] / 2
            for c in carry:
                x, y, w, h = c["bbox"]
                if x <= cx <= x + w and y <= cy <= y + h and c.get("name"):
                    name = c["name"]; src = {"kind": c.get("kind")}
                    break
        if name:
            name = re.sub(r"(?:^|\s+)\(?R\d+\)?\s*$", "", str(name)).strip() or None
        labels_rooms[r["id"]] = {"name": name or f"Room {n + 1}", "kind": src.get("kind") or "production",
                                 "ceiling_m": src.get("ceiling_m")}
    eq_ai = {e.get("id"): e for e in (ai.get("equipment") or [])} if ai.get("used") else {}
    labels_eq = {}
    for e in geo["equipment"]:
        a = eq_ai.get(e["id"], {})
        cat = a.get("category") if a.get("category") in CATEGORIES else "machine"
        labels_eq[e["id"]] = {"label": a.get("label") or f"Equipment {e['id'][1:]}", "category": cat,
                              "heat": a.get("heat") if a.get("heat") in ("high", "low", "none") else "low",
                              "real": a.get("real", True) is not False}
    return {
        "drawing": "data:image/jpeg;base64," + base64.b64encode(cv2.imencode(".jpg", g, [cv2.IMWRITE_JPEG_QUALITY, 82])[1].tobytes()).decode(),
        "geometry": public(geo),
        "labels": {"rooms": labels_rooms, "equipment": labels_eq},
        "scale": (ai.get("scale") if ai.get("used") else None),
        "notes": (ai.get("notes") if ai.get("used") else None) or [],
        "merges": all_merges,
        "ai": {"used": bool(ai.get("used")), "reason": ai.get("reason"), "groups": ai.get("groups") if ai.get("used") else []},
        "method": "OpenCV wall/room/door/equipment extraction; Gemini labels the numbered marks and groups split rooms; geometry is never generated by the model.",
    }


# --------------------------------------------------------------------------- CLI

def main():
    import asyncio
    src, out = sys.argv[1], Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    data = Path(src).read_bytes()
    res = asyncio.run(analyze(data, src, use_ai="--no-ai" not in sys.argv))
    g = load_drawing(data, src)
    geo = extract_geometry(g, None, res["merges"])
    ov = overlay(g, geo)
    for r in geo["rooms"]:
        x, y, w, h = r["bbox"]
        _tag(ov, res["labels"]["rooms"][r["id"]]["name"][:28], x + 6, y + int(2.2 * geo["unit_px"]), (150, 40, 20), geo["unit_px"] * 0.6)
    cv2.imwrite(str(out / "overlay.png"), ov)
    cv2.imwrite(str(out / "walls.png"), 255 - geo["_walls"] * 255)
    slim = {k: v for k, v in res.items() if k != "drawing"}
    (out / "result.json").write_text(json.dumps(slim, indent=1))
    print(f"{g.shape[1]}x{g.shape[0]} px | rooms {len(geo['rooms'])} | doors {len(geo['doors'])} | equipment {len(geo['equipment'])}")
    print("AI:", json.dumps(res["ai"])[:600])
    print("scale:", res["scale"])
    print("rooms:", {k: v["name"] for k, v in res["labels"]["rooms"].items()})


if __name__ == "__main__":
    main()
