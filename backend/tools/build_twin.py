"""Build a metric digital twin from the vector factory-layout PDF.

Pipeline: clear the page rotation (the sheet is stored rotated 270), stroke the
black vector paths into a wall raster, flood fill rooms inside the red plot
boundary, give every room its printed name, pull isolated black components as
equipment footprints and map each equipment label to an archetype.

    python backend/tools/build_twin.py <pdf> <out-dir> [--load]
"""

from __future__ import annotations

import json
import math
import re
import sys
import time
from collections import defaultdict
from pathlib import Path

import cv2
import numpy as np
import pymupdf

S = 2.0                      # raster px per PDF point
M = 0.086620                # metres per point (125.5 m / 1448.9 pt dimension)
PLOT = (165.3, 350.0, 1614.2, 1470.0)
MIN_ROOM_M2 = 4.0
MAX_ROOM_M2 = 4000.0
LABEL_REACH_M = 4.5          # an equipment name can sit this far from its drawn symbol
TAG_REACH_M = 5.5            # tags reach further but must land on a plausibly sized symbol
TAG_MAX_SIDE_M = 10.0

# label -> (category, (w, d, h) metres) ; first match wins
EQUIP: list[tuple[str, str, tuple[float, float, float]]] = [
    (r"^FURNACE$", "furnace", (10.5, 5.3, 5.0)),
    (r"^DG ?SET$|^GENERATOR", "generator", (7.2, 7.2, 3.2)),
    (r"^CHIMNEY$", "chimney", (1.8, 1.8, 22.0)),
    (r"^BAG ?FILTER$", "bag_filter", (5.5, 4.2, 8.0)),
    (r"^CLARIFIER", "clarifier", (12.0, 12.0, 3.5)),
    (r"^ID ?FAN$", "fan", (1.6, 2.0, 1.6)),
    (r"^CENTRIFUGE$", "centrifuge", (1.4, 1.1, 1.5)),
    (r"^COOLING ?TOWER$", "cooling_tower", (5.0, 5.0, 6.0)),
    (r"^NEW ?BOILER|^BOILER$", "boiler", (5.2, 4.5, 4.5)),
    (r"^THERMOPACK$", "boiler", (4.0, 3.0, 3.2)),
    (r"^TRANSFORMER$", "transformer", (3.2, 2.4, 2.6)),
    (r"^BRINE ?PLANT$|^CHILLING|^CHILLER", "chiller", (3.2, 2.6, 2.6)),
    (r"^COLD ?ROOM|^COLD ?STORAGE", "cold_room", (6.0, 5.0, 3.0)),
    (r"^BIO ?REACTOR|^REACTOR|^GLR$|^VTD|^FBD|^ANFD|EVAPORATOR", "reactor", (3.0, 3.0, 6.5)),
    (r"^DRYER$|^SPRAY|^ROTARY ?DRYER", "dryer", (4.2, 2.6, 3.0)),
    (r"^FILTER ?PRESS$", "filter_press", (3.2, 1.6, 1.9)),
    (r"^SCRUBBER$|SCRUBBING", "scrubber", (2.4, 2.4, 7.0)),
    (r"^CYCLONE$", "cyclone", (2.4, 2.4, 5.0)),
    (r"^SIFTER$|^MILLING|^BLENDING|^BLENDER|^GRANULATION|^COMPACTION|^POWDER", "machine", (2.4, 1.8, 2.0)),
    (r"^PUMPS?$|^PUMP ?HOUSE$|VACUUM ?PUMP", "pump", (1.8, 1.2, 1.5)),
    (r"^ELECT\.? ?PANAL$|^PANEL|^MCC ?ROOM$|^MCP$", "panel", (1.4, 0.7, 2.2)),
    (r"^UNLOADING", "platform", (8.0, 6.0, 0.7)),
    (r"TANK|^TK|^ST-?0\d|^OGT\d|HOLDING|SETTLING|TERTIARY|EFFLUENT|WATER ?TANK|"
     r"ACETIC|LYE|ANILINE|LINE ?TANK|PETROLIUM", "tank", (3.2, 3.2, 4.5)),
]

SKIP = re.compile(r"AREA$|ROOM$|FARM$|YARD$|HOUSE$|ROAD|OPEN SPACE|GREEN BELT|PASSAGE|CORRIDOR|"
                  r"^R ?O ?A ?D|^Co2|^DCP|^MC-|^HB-|^HP-|^HR-|^ABC-")
# equipment tag instead of a name (OGT405, VTD-01): only trusted where a drawn symbol sits
TAG = re.compile(r"^[A-Z]{2,4}[- ]?\d")

ROOM_WORDS = ("ROOM", "OFFICE", "HALL", "STORAGE", "STORE", "PLANT", "LAB", "TOILET",
              "WASH", "SHOP", "PACKING", "MILLING", "DISPENSING", "STAGING", "PLATFORM",
              "CORRIDOR", "PASSAGE", "ENTRY", "SECURITY", "REACTOR", "FURNACE", "BOILER",
              "TANK", "UTILITY", "PANEL", "CONTROL", "ADMIN", "WORKSHOP", "AREA", "BAY")
DIMLIKE = re.compile(r"[\d'\"x×]")


def world(px: float, py: float) -> tuple[float, float]:
    return round((px - PLOT[0]) * M, 2), round((py - PLOT[1]) * M, 2)


def stroke_paths(page, keep) -> np.ndarray:
    H, W = int(page.rect.height * S) + 8, int(page.rect.width * S) + 8
    mask = np.zeros((H, W), np.uint8)
    for path in page.get_drawings():
        if not keep(path.get("color")):
            continue
        for it in path["items"]:
            kind = it[0]
            if kind == "l":
                a, b = it[1], it[2]
                if math.hypot(a.x - b.x, a.y - b.y) < 1.0:
                    continue
                cv2.line(mask, (int(a.x * S), int(a.y * S)), (int(b.x * S), int(b.y * S)), 1, 2)
            elif kind == "re":
                r = it[1]
                cv2.rectangle(mask, (int(r.x0 * S), int(r.y0 * S)), (int(r.x1 * S), int(r.y1 * S)), 1, 2)
            elif kind == "c":
                pts = np.array([[q.x * S, q.y * S] for q in (it[1], it[2], it[3], it[4])], np.int32)
                cv2.polylines(mask, [pts], False, 1, 2)
    return mask


def text_spans(page) -> list[dict]:
    out = []
    for block in page.get_text("dict")["blocks"]:
        for line in block.get("lines", []):
            for sp in line["spans"]:
                t = sp["text"].strip()
                if not t:
                    continue
                bx = sp["bbox"]
                cx, cy = (bx[0] + bx[2]) / 2, (bx[1] + bx[3]) / 2
                if not (PLOT[0] <= cx <= PLOT[2] and PLOT[1] <= cy <= PLOT[3]):
                    continue
                out.append({"text": t, "x": cx, "y": cy,
                            "w": bx[2] - bx[0], "h": bx[3] - bx[1], "size": sp["size"]})
    return out


def name_score(t: str) -> int:
    up = t.upper()
    if DIMLIKE.search(t) or len(t) < 3 or not any(ch.isalpha() for ch in t):
        return -1
    score = sum(6 for w in ROOM_WORDS if w in up)
    score += min(len(t), 28) // 4
    if SKIP.search(up) and score == 0:
        score = 1
    return score


def detect_rooms(walls: np.ndarray, spans: list[dict]):
    x0, y0, x1, y1 = (int(v * S) for v in PLOT)
    sub = walls[y0:y1, x0:x1].copy()
    sub[:3, :] = 1
    sub[-3:, :] = 1
    sub[:, :3] = 1
    sub[:, -3:] = 1
    free = (1 - sub).astype(np.uint8)
    n, labels, stats, cents = cv2.connectedComponentsWithStats(free, connectivity=4)
    m_per_px = M / S

    rooms = []
    for i in range(1, n):
        area = stats[i, cv2.CC_STAT_AREA] * m_per_px ** 2
        if not (MIN_ROOM_M2 <= area <= MAX_ROOM_M2):
            continue
        x, y, w, h = (stats[i, k] for k in (cv2.CC_STAT_LEFT, cv2.CC_STAT_TOP,
                                            cv2.CC_STAT_WIDTH, cv2.CC_STAT_HEIGHT))
        if w * m_per_px < 1.2 or h * m_per_px < 1.2:
            continue
        comp = (labels[y:y + h, x:x + w] == i).astype(np.uint8)
        comp = cv2.morphologyEx(comp, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
        contours, _ = cv2.findContours(comp, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        if not contours:
            continue
        c = max(contours, key=cv2.contourArea)
        poly = cv2.approxPolyDP(c, 2.5, True).reshape(-1, 2).astype(float)
        poly[:, 0] += x
        poly[:, 1] += y
        bx0, by0 = x / S + PLOT[0], y / S + PLOT[1]
        bx1, by1 = bx0 + w / S, by0 + h / S
        inside = [s for s in spans if bx0 <= s["x"] <= bx1 and by0 <= s["y"] <= by1]
        best = max(inside, key=lambda s: name_score(s["text"]), default=None)
        name = best["text"] if best and name_score(best["text"]) > 0 else "Area"
        rooms.append({"area": area, "poly": poly, "name": name,
                      "centroid": ((cents[i][0] * m_per_px, cents[i][1] * m_per_px)),
                      "bbox_m": (x * m_per_px, y * m_per_px, w * m_per_px, h * m_per_px),
                      "labels": [s["text"] for s in inside][:24]})
    rooms.sort(key=lambda r: -r["area"])
    return rooms


def detect_equipment(ink: np.ndarray, spans: list[dict]):
    x0, y0, x1, y1 = (int(v * S) for v in PLOT)
    sub = cv2.morphologyEx(ink[y0:y1, x0:x1], cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(sub, connectivity=8)
    m_per_px = M / S
    comps = []
    for i in range(1, n):
        x, y, w, h = (st[i, k] for k in (cv2.CC_STAT_LEFT, cv2.CC_STAT_TOP,
                                          cv2.CC_STAT_WIDTH, cv2.CC_STAT_HEIGHT))
        wm, hm = w * m_per_px, h * m_per_px
        if not (0.4 <= max(wm, hm) <= 25.0 and wm * hm >= 0.25):
            continue
        comps.append({"box": (x * m_per_px, y * m_per_px, (x + w) * m_per_px, (y + h) * m_per_px),
                      "id": i, "w": wm, "h": hm})

    used = set()
    out = []
    for s in spans:
        up = re.sub(r"[\s&]+$", "", s["text"].upper().strip())
        if not up or SKIP.search(up):
            continue
        tag = bool(TAG.match(up))
        hit = next(((rx, cat, size) for rx, cat, size in EQUIP if re.search(rx, up)), None)
        if not hit:
            continue
        _, cat, dflt = hit
        lx, ly = (s["x"] - PLOT[0]) * M, (s["y"] - PLOT[1]) * M
        found = None
        for c in comps:
            bx0, by0, bx1, by1 = c["box"]
            if bx0 <= lx <= bx1 and by0 <= ly <= by1:
                found = c
                break
        if found is None:
            best = None
            for c in comps:
                bx0, by0, bx1, by1 = c["box"]
                d = math.hypot(max(bx0 - lx, 0, lx - bx1), max(by0 - ly, 0, ly - by1))
                if d <= (TAG_REACH_M if tag else LABEL_REACH_M) and (best is None or d < best[0]):
                    best = (d, c)
            found = best[1] if best else None
        if found and tag and max(found["w"], found["h"]) > TAG_MAX_SIDE_M:
            found = None
        if found:
            bx0, by0, bx1, by1 = found["box"]
            w, d = bx1 - bx0, by1 - by0
            cx, cy = (bx0 + bx1) / 2, (by0 + by1) / 2
            w = min(w, dflt[0] * 2.2)
            d = min(d, dflt[1] * 2.2)
            w, d = max(w, 0.6), max(d, 0.6)
            if (found["id"], up) in used:
                continue
            used.add((found["id"], up))
            fit = "drawn"
        else:
            if tag or len(up) < 3:
                continue
            w, d = dflt[0], dflt[1]
            cx, cy = lx, ly
            fit = "label"
        if any(math.hypot(cx - o["position"][0], cy - o["position"][1]) < 1.0
               and o["category"] == cat for o in out):
            continue
        out.append({"label": s["text"].strip(), "category": cat, "fit": fit,
                    "position": [round(cx, 2), round(cy, 2)], "size": [round(w, 2), round(d, 2), dflt[2]]})
    return out


def detect_walls(page):
    """Exact wall segments from the black vector lines, merged when collinear."""
    segs = []
    for path in page.get_drawings():
        col = path.get("color")
        if not col or any(v > 0.35 for v in col[:3]):
            continue
        for it in path["items"]:
            if it[0] != "l":
                continue
            a, b = it[1], it[2]
            ax, az = world(a.x, a.y)
            bx, bz = world(b.x, b.y)
            L = math.hypot(bx - ax, bz - az)
            if L < 1.4 or L > 80:
                continue
            if (ax, az) > (bx, bz):
                ax, az, bx, bz = bx, bz, ax, az
            ang = math.degrees(math.atan2(bz - az, bx - ax)) % 180
            segs.append((ax, az, bx, bz, ang, L))

    walls = []
    # horizontal / vertical groups: merge intervals on the same line
    groups: dict[tuple, list] = {}
    free = []
    for ax, az, bx, bz, ang, L in segs:
        if abs(ang) < 2.0 or abs(ang - 180) < 2.0:
            groups.setdefault(("h", round(az, 1)), []).append((min(ax, bx), max(ax, bx)))
        elif abs(ang - 90) < 2.0:
            groups.setdefault(("v", round(ax, 1)), []).append((min(az, bz), max(az, bz)))
        else:
            free.append((ax, az, bx, bz, L))

    for (orient, off), spans in groups.items():
        spans.sort()
        cur_s, cur_e = spans[0]
        merged = []
        for s, e in spans[1:]:
            if s <= cur_e + 0.25:
                cur_e = max(cur_e, e)
            else:
                merged.append((cur_s, cur_e))
                cur_s, cur_e = s, e
        merged.append((cur_s, cur_e))
        for s, e in merged:
            if e - s < 1.4:
                continue
            if orient == "h":
                walls.append((s, off, e, off, e - s))
            else:
                walls.append((off, s, off, e, e - s))

    for ax, az, bx, bz, L in free:
        walls.append((ax, az, bx, bz, L))
    walls.sort(key=lambda w: -w[4])
    return walls


DOOR_MIN_M = 0.75
DOOR_MAX_M = 3.6
PASSAGE_M = 2.6


def _grey(c) -> bool:
    return c is not None and abs(c[0] - c[1]) < 0.04 and abs(c[1] - c[2]) < 0.04 and 0.42 <= c[0] <= 0.56


def _bezier(p0, p1, p2, p3, n: int = 16):
    out = []
    for i in range(n + 1):
        t = i / n
        u = 1 - t
        out.append((u ** 3 * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t ** 3 * p3.x,
                    u ** 3 * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t ** 3 * p3.y))
    return np.array(out)


def _fit_circle(pts):
    x, y = pts[:, 0], pts[:, 1]
    a = np.c_[2 * x, 2 * y, np.ones(len(x))]
    c, *_ = np.linalg.lstsq(a, x * x + y * y, rcond=None)
    cx, cy = c[0], c[1]
    return cx, cy, math.sqrt(max(0.0, c[2] + cx * cx + cy * cy))


def _near_wall(walls, x: float, z: float, max_lat: float = 0.6):
    """Nearest wall line carrying a point, as (lateral, wall, ux, uz, s)."""
    best = None
    for w in walls:
        ax, az, bx, bz, length = w
        ux, uz = (bx - ax) / length, (bz - az) / length
        s = (x - ax) * ux + (z - az) * uz
        if s < -0.4 or s > length + 0.4:
            continue
        lat = abs(-(x - ax) * uz + (z - az) * ux)
        if lat > max_lat:
            continue
        if best is None or lat < best[0]:
            best = (lat, w, ux, uz, s)
    return best


def detect_door_symbols(page, walls) -> list[dict]:
    """Doors are drawn as grey leaf-and-arc symbols (0.46 grey) snapped onto the
    wall line, plus black quarter-arc swings hinged on a wall. The doorway is
    the wall interval the leaf covers."""
    rects = []
    for path in page.get_drawings():
        if not (_grey(path.get("color")) or _grey(path.get("fill"))):
            continue
        r = path["rect"]
        if not (PLOT[0] <= r.x0 and r.x1 <= PLOT[2] and PLOT[1] <= r.y0 and r.y1 <= PLOT[3]):
            continue
        if r.width > 40 or r.height > 40:
            continue
        rects.append([r.x0, r.y0, r.x1, r.y1])

    parent = list(range(len(rects)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for i in range(len(rects)):
        for j in range(i + 1, len(rects)):
            a, b = rects[i], rects[j]
            if a[0] - 3 <= b[2] and b[0] - 3 <= a[2] and a[1] - 3 <= b[3] and b[1] - 3 <= a[3]:
                ri, rj = find(i), find(j)
                if ri != rj:
                    parent[ri] = rj

    groups: dict[int, list] = defaultdict(list)
    for i, r in enumerate(rects):
        groups[find(i)].append(r)

    doors = []
    for rs in groups.values():
        x0 = min(r[0] for r in rs); y0 = min(r[1] for r in rs)
        x1 = max(r[2] for r in rs); y1 = max(r[3] for r in rs)
        w_m, h_m = (x1 - x0) * M, (y1 - y0) * M
        if not (0.4 <= max(w_m, h_m) <= 2.9):
            continue
        cx = ((x0 + x1) / 2 - PLOT[0]) * M
        cz = ((y0 + y1) / 2 - PLOT[1]) * M
        hit = _near_wall(walls, cx, cz, 1.0)
        if not hit:
            continue
        lat, wall, ux, uz, s = hit
        # Extent of the symbol along the wall = the clear opening.
        span = []
        for px, py in ((x0, y0), (x1, y0), (x0, y1), (x1, y1)):
            span.append(((px - PLOT[0]) * M - wall[0]) * ux + ((py - PLOT[1]) * M - wall[1]) * uz)
        width = max(0.55, min(2.8, max(span) - min(span)))
        doors.append({"mid": [round(wall[0] + ux * s, 2), round(wall[1] + uz * s, 2)],
                      "n": [round(-uz, 3), round(ux, 3)],
                      "width": round(width, 2), "wall": wall, "source": "leaf"})

    # Black quarter-arc swings: hinge and latch both sit on the wall.
    for path in page.get_drawings():
        col = path.get("color")
        if not col or any(v > 0.35 for v in col[:3]):
            continue
        for it in path["items"]:
            if it[0] != "c":
                continue
            pts = _bezier(it[1], it[2], it[3], it[4])
            hx, hy, r = _fit_circle(pts)
            if not (0.5 / M <= r <= 1.8 / M):
                continue
            angs = [math.atan2(y - hy, x - hx) for x, y in pts]
            span = max(angs) - min(angs)
            if span > math.pi:
                span = 2 * math.pi - span
            if not (math.radians(75) <= span <= math.radians(105)):
                continue
            hwx, hwz = (hx - PLOT[0]) * M, (hy - PLOT[1]) * M
            hinge = _near_wall(walls, hwx, hwz, 0.5)
            if not hinge:
                continue
            latch = None
            for ex, ey in (pts[0], pts[-1]):
                ew = ((ex - PLOT[0]) * M, (ey - PLOT[1]) * M)
                d = _near_wall(walls, *ew, 0.5)
                if d and (latch is None or d[0] < latch[0]):
                    latch = (d[0], ew)
            if latch is None:
                continue
            wall = hinge[1]
            # Doorway = hinge to latch along the wall.
            ax, az, bx, bz, length = wall
            ux, uz = (bx - ax) / length, (bz - az) / length
            s_h = (hwx - ax) * ux + (hwz - az) * uz
            s_l = (latch[1][0] - ax) * ux + (latch[1][1] - az) * uz
            width = abs(s_l - s_h)
            if not (0.55 <= width <= 2.4):
                continue
            s_mid = (s_h + s_l) / 2
            doors.append({"mid": [round(ax + ux * s_mid, 2), round(az + uz * s_mid, 2)],
                          "n": [round(-uz, 3), round(ux, 3)],
                          "width": round(width, 2), "wall": wall, "source": "swing"})

    kept = []
    for d in sorted(doors, key=lambda d: -d["width"]):
        if any(math.dist(d["mid"], k["mid"]) < 1.0 for k in kept):
            continue
        kept.append(d)
    return kept


def detect_gaps(walls) -> list[dict]:
    """Doors are drawn as a break in the wall line: two collinear wall runs whose
    ends face each other across 0.75–3.6 m. Double-drawn walls produce the same
    break twice, so breaks closer than 1.1 m are merged."""
    groups: dict[str, dict[float, list]] = {"h": defaultdict(list), "v": defaultdict(list)}
    for ax, az, bx, bz, L in walls:
        if abs(az - bz) <= 0.12 and abs(ax - bx) > 0.1:
            groups["h"][round(az, 1)].append((min(ax, bx), max(ax, bx)))
        elif abs(ax - bx) <= 0.12 and abs(az - bz) > 0.1:
            groups["v"][round(ax, 1)].append((min(az, bz), max(az, bz)))

    gaps = []
    for orient, lines in groups.items():
        for off, spans in lines.items():
            spans.sort()
            for (_, e1), (s2, _) in zip(spans, spans[1:]):
                w = s2 - e1
                if not (DOOR_MIN_M <= w <= DOOR_MAX_M):
                    continue
                mid = (e1 + s2) / 2
                if orient == "h":
                    g = {"a": [round(e1, 2), off], "b": [round(s2, 2), off],
                         "n": [0.0, 1.0], "width": round(w, 2)}
                else:
                    g = {"a": [off, round(e1, 2)], "b": [off, round(s2, 2)],
                         "n": [1.0, 0.0], "width": round(w, 2)}
                g["mid"] = [round((g["a"][0] + g["b"][0]) / 2, 2),
                            round((g["a"][1] + g["b"][1]) / 2, 2)]
                gaps.append(g)

    # A door in a double-drawn wall shows up once per line; keep the first.
    kept: list[dict] = []
    for g in sorted(gaps, key=lambda g: (g["width"], g["mid"])):
        if any(math.dist(g["mid"], k["mid"]) < 1.1 for k in kept):
            continue
        kept.append(g)
    return kept


def seal_gaps(ink: np.ndarray, gaps: list[dict]) -> np.ndarray:
    sealed = ink.copy()
    for g in gaps:
        ax = int((g["a"][0] / M + PLOT[0]) * S)
        az = int((g["a"][1] / M + PLOT[1]) * S)
        bx = int((g["b"][0] / M + PLOT[0]) * S)
        bz = int((g["b"][1] / M + PLOT[1]) * S)
        cv2.line(sealed, (ax, az), (bx, bz), 1, 2)
    return sealed


def point_in(poly: list[list[float]], x: float, z: float) -> bool:
    ok = False
    j = len(poly) - 1
    for i in range(len(poly)):
        xi, zi = poly[i]
        xj, zj = poly[j]
        if (zi > z) != (zj > z) and x < (xj - xi) * (z - zi) / ((zj - zi) or 1e-9) + xi:
            ok = not ok
        j = i
    return ok


def gap_sides(zones: list[dict], gap: dict):
    """Indoor zones standing on each face of a doorway. Near-identical samples
    are tried first; a second, wider ring catches walls drawn a couple of
    pixels thick."""
    nx, nz = gap["n"]
    mx, mz = gap["mid"]
    out = []
    for sign in (-1.0, 1.0):
        zone = None
        for d in (0.55, 0.9, 1.4):
            for zn in zones:
                if zn["ceiling"] > 0 and point_in(zn["polygon"], mx + sign * nx * d, mz + sign * nz * d):
                    zone = zn
                    break
            if zone:
                break
        out.append(zone)
    return out[0], out[1]


def is_indoor(name: str) -> bool:
    up = name.upper()
    return not re.search(r"ROAD|OPEN SPACE|YARD|PARKING|GREEN BELT|RAINFALL|TANK FARM|"
                         r"UNLOADING|SCRAP|PETROLIUM|ASSEMBLY", up)


def build(pdf_path: str, out_dir: str):
    out = Path(out_dir)
    doc = pymupdf.open(pdf_path)
    page = doc[0]
    page.set_rotation(0)
    spans = text_spans(page)
    ink = stroke_paths(page, lambda c: bool(c) and all(v <= 0.35 for v in c[:3]))

    walls = detect_walls(page)
    # Doorways are breaks in the wall lines. Rooms are flood-filled on a copy
    # with those breaks closed, so a door separates two rooms instead of
    # welding them into one open-plan blob.
    gaps = detect_gaps(walls)
    sealed = seal_gaps(ink, gaps)
    rooms = detect_rooms(sealed, spans)
    equipment = detect_equipment(ink, spans)

    # ---- scene graph ----
    zones = []
    counts: dict[str, int] = {}
    for i, r in enumerate(rooms):
        name = re.sub(r"\s+", " ", r["name"]).strip() or "Area"
        n = counts.get(name, 0) + 1
        counts[name] = n
        if n > 1:
            name = f"{name} {n}"
        poly = [list(world(px, py)) for px, py in r["poly"]]
        up = name.upper()
        ceil = 3.4 if re.search(r"TOILET|WASHROOM|WASH ROOM|OFFICE|ADMIN|LAB|SECURITY|PANEL|MCC", up) else 5.5
        if not is_indoor(name):
            ceil = 0.0
        kind = ("outdoor" if ceil == 0.0 else
                "process" if re.search(r"REACTOR|FURNACE|BOILER|TANK|ETP|EFFLUENT|SCRUB|CHILL|BRINE|DRY|CENTRIFUGE|MILL|PACKING|GRANUL", up) else
                "storage" if re.search(r"STORAGE|STORE|RM|MATERIAL|PACKING MATERIAL|FINISHED|GOODS", up) else
                "service" if ceil < 4 else "area")
        zones.append({"id": f"zone-{i:03d}", "name": name, "kind": kind,
                      "polygon": poly, "ceiling": ceil})

    objects = []
    for i, e in enumerate(equipment):
        x, z = e["position"]
        w, d, h = e["size"]
        heat = "high" if e["category"] in ("furnace", "boiler", "dryer", "reactor", "chimney") else "low"
        objects.append({"id": f"obj-{i:03d}", "label": e["label"], "category": e["category"],
                        "position": [round(x, 2), round(h / 2, 2), round(z, 2)],
                        "rotation_y": 0.0, "size": [round(w, 2), round(h, 2), round(d, 2)],
                        "color": "#94a3b8", "heat": heat,
                        "confidence": 0.9 if e["fit"] == "drawn" else 0.55,
                        "source": "cad-vector", "fit": e["fit"]})

    def in_zone(x: float, z: float) -> bool:
        for z_ in zones:
            if z_["ceiling"] <= 0:
                continue
            poly = z_["polygon"]
            inside = False
            j = len(poly) - 1
            for i in range(len(poly)):
                xi, yi = poly[i]
                xj, yj = poly[j]
                if (yi > z) != (yj > z) and x < (xj - xi) * (z - yi) / (yj - yi) + xi:
                    inside = not inside
                j = i
            if inside:
                return True
        return False

    world_walls = []
    for i, (ax, az, bx, bz, L) in enumerate(walls):
        indoor = in_zone((ax + bx) / 2, (az + bz) / 2)
        world_walls.append({"id": f"w-{i:03d}", "a": [round(ax, 2), round(az, 2)],
                            "b": [round(bx, 2), round(bz, 2)],
                            "height": 5.0 if indoor else 2.4, "thickness": 0.22, "openings": []})

    def poly_centroid(poly):
        a = cx = cz = 0.0
        for i in range(len(poly)):
            x0, z0 = poly[i]
            x1, z1 = poly[(i + 1) % len(poly)]
            cross = x0 * z1 - x1 * z0
            a += cross
            cx += (x0 + x1) * cross
            cz += (z0 + z1) * cross
        a *= 0.5
        if abs(a) < 1e-6:
            arr = np.array(poly)
            return float(arr[:, 0].mean()), float(arr[:, 1].mean()), 0.0
        return cx / (6 * a), cz / (6 * a), abs(a)

    wall_row = {id(w): i for i, w in enumerate(walls)}
    doors = []
    for d in detect_door_symbols(page, walls):
        mx, mz = d["mid"]
        nx, nz = d["n"]
        za = None
        for off in (0.6, 1.0, 1.5):
            za = next((z_ for z_ in zones if z_["ceiling"] > 0
                       and point_in(z_["polygon"], mx - nx * off, mz - nz * off)), None)
            if za:
                break
        zb = None
        for off in (0.6, 1.0, 1.5):
            zb = next((z_ for z_ in zones if z_["ceiling"] > 0
                       and point_in(z_["polygon"], mx + nx * off, mz + nz * off)), None)
            if zb:
                break
        if za is None and zb is None:
            near = min(zones, key=lambda z_: math.dist(poly_centroid(z_["polygon"])[:2], (mx, mz)),
                       default=None) if zones else None
            za = near if near and math.dist(poly_centroid(near["polygon"])[:2], (mx, mz)) < 8.0 else None
        door_id = f"door-{len(doors):03d}"
        na = za["name"] if za else "OUTSIDE"
        nb = zb["name"] if zb else "OUTSIDE"
        wall = d["wall"]
        ax, az, bx, bz, L = wall
        ux, uz = (bx - ax) / L, (bz - az) / L
        s = (mx - ax) * ux + (mz - az) * uz
        start = max(0.0, min(L - d["width"], s - d["width"] / 2))
        row = wall_row.get(id(wall))
        if row is not None and d["width"] < L - 0.2:
            world_walls[row]["openings"].append({
                "type": "door", "start": round(start, 2), "width": d["width"],
                "height": 2.1, "sill": 0.0, "door_id": door_id,
            })
        doors.append({
            "id": door_id, "mid": [round(mx, 2), round(mz, 2)], "n": d["n"],
            "width": d["width"], "height": 2.1, "kind": "door",
            "wall_id": world_walls[row]["id"] if row is not None else None,
            "zone_a": za["id"] if za else None,
            "zone_b": zb["id"] if zb else None,
            "name": f"{na} ↔ {nb}" if za and zb and za["id"] != zb["id"] else na,
        })

    vent = [{"id": f"vc-{i}", "position": [o["position"][0], 2.2, o["position"][2]],
             "facing": 0.0, "reason": f"{o['label']} exhaust point"}
            for i, o in enumerate(objects) if o["category"] in ("boiler", "furnace", "scrubber",
                                                                "bag_filter", "chimney", "dryer")][:8]

    best = max(((poly_centroid(z["polygon"]), z) for z in zones if z["ceiling"] > 0),
               key=lambda t: t[0][2], default=None)
    if best:
        (sx, sz, _), _zone = best
    else:
        sx, sz = 2.0, 2.0
    yaw = math.atan2(125.5 / 2 - sx, 48.5 - sz)

    scene = {
        "version": "2.0", "units": "m",
        "footprint": [[0.0, 0.0], [125.5, 0.0], [125.5, 97.0], [0.0, 97.0]],
        "ceiling_height": 5.5,
        "walls": world_walls, "zones": zones, "objects": objects, "doors": doors,
        "existing_ventilation": [], "vent_candidates": vent,
        "spawn": {"position": [round(sx, 2), 0.0, round(sz, 2)], "yaw": round(yaw, 3)},
        "stats": {"zones": len(zones), "walls": len(world_walls), "objects": len(objects),
                  "openings": len(doors), "vent_candidates": len(vent)},
        "meta": {"source": "vector CAD pdf", "pdf": Path(pdf_path).name,
                 "scale_m_per_pt": round(M, 5), "plot_pt": list(PLOT),
                 "updated_at": int(time.time()),
                 "note": "rooms, walls, doorways and equipment footprints read from the drawing vectors; "
                         "doors are traced from the drawn leaf and swing arc symbols, 2.1 m high, with zones on both faces"},
    }
    (out / "twin.json").write_text(json.dumps(scene, indent=1), encoding="utf-8")

    # ---- verification overlay ----
    x0, y0, x1, y1 = (int(v * S) for v in PLOT)
    ov = np.full((y1 - y0, x1 - x0, 3), 255, np.uint8)
    back = cv2.resize(ink[y0:y1, x0:x1], (ov.shape[1], ov.shape[0]), interpolation=cv2.INTER_AREA)
    ov[back > 0] = (90, 90, 90)
    rng = np.random.default_rng(11)
    for z in zones:
        poly = np.array([[p[0] / M * S, p[1] / M * S] for p in z["polygon"]], np.int32)
        col = rng.integers(120, 240, size=3).tolist()
        cv2.fillPoly(ov, [poly], col)
        c = poly.mean(axis=0).astype(int)
        cv2.putText(ov, z["name"][:20], (c[0] - 40, c[1]), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (20, 20, 20), 1, cv2.LINE_AA)
    for o in objects:
        x, zed = o["position"][0] / M * S, o["position"][2] / M * S
        w, d = o["size"][0] / M * S / 2, o["size"][2] / M * S / 2
        cv2.rectangle(ov, (int(x - w), int(zed - d)), (int(x + w), int(zed + d)), (30, 60, 200), 3)
    for door in doors:
        mx, mz = door["mid"]
        dx, dz = -door["n"][1], door["n"][0]
        half = door["width"] / 2
        ax, az = (mx - dx * half) / M * S, (mz - dz * half) / M * S
        bx, bz = (mx + dx * half) / M * S, (mz + dz * half) / M * S
        cv2.line(ov, (int(ax), int(az)), (int(bx), int(bz)), (200, 90, 0), 3)
    cv2.imwrite(str(out / "twin-overlay.png"), ov)

    print(f"rooms {len(zones)}  walls {len(world_walls)}  equipment {len(objects)}  "
          f"doors {len(doors)}  spans {len(spans)}", file=sys.stderr)
    for o in objects[:20]:
        print(f"  {o['category']:12} {o['size'][0]:5.1f}x{o['size'][2]:5.1f}  {o['label']}", file=sys.stderr)
    return scene


if __name__ == "__main__":
    build(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else ".")
