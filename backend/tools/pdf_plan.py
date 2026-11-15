"""Read a vector CAD floor plan (PDF) into metric rooms, walls and labels.

The page is stored rotated 270 degrees; we clear the rotation so the vector
paths and the text spans share one coordinate space, stroke the black paths
into a wall raster, then flood fill the free space inside the plot boundary.
Doors are gaps in the wall lines with a swing arc, so rooms separate.
"""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path

import cv2
import numpy as np
import pymupdf

S = 2.0  # raster pixels per PDF point
MIN_ROOM_M2 = 4.0
MAX_ROOM_M2 = 4000.0
WALL_PX = 2
INK = 0.35  # stroke is wall ink when all channels below this

# Plot boundary in PDF points (unrotated space). Calibrated from the printed
# 125.5 M dimension line (1448.9 pt) and the 97 M depth, cross-checked against
# the 12220 Sq.M. plot area stated on the sheet.
PLOT = (165.3, 350.0, 1614.2, 1470.0)
M_PER_PT = 125.5 / 1448.9


def stroke(path_items, mask):
    for it in path_items:
        kind = it[0]
        if kind == "l":
            a, b = it[1], it[2]
            if math.hypot(a.x - b.x, a.y - b.y) < 1.5:
                continue
            pts = [(a.x * S, a.y * S), (b.x * S, b.y * S)]
        elif kind == "c":
            pts = [(q.x * S, q.y * S) for q in (it[1], it[2], it[3], it[4])]
        elif kind == "re":
            r = it[1]
            pts = [(r.x0 * S, r.y0 * S), (r.x1 * S, r.y0 * S),
                   (r.x1 * S, r.y1 * S), (r.x0 * S, r.y1 * S), (r.x0 * S, r.y0 * S)]
        elif kind == "qu":
            q = it[1]
            pts = [(q.ul.x * S, q.ul.y * S), (q.ur.x * S, q.ur.y * S),
                   (q.lr.x * S, q.lr.y * S), (q.ll.x * S, q.ll.y * S), (q.ul.x * S, q.ul.y * S)]
        else:
            continue
        cv2.polylines(mask, [np.array(pts, dtype=np.int32)], False, 1, WALL_PX)


def is_ink(path) -> bool:
    col = path.get("color")
    return bool(col) and all(c <= INK for c in col[:3])


def build(pdf_path: str, out_dir: str):
    out = Path(out_dir)
    doc = pymupdf.open(pdf_path)
    page = doc[0]
    page.set_rotation(0)
    W, H = page.rect.width, page.rect.height

    mask = np.zeros((int(H * S) + 8, int(W * S) + 8), dtype=np.uint8)
    for path in page.get_drawings():
        if is_ink(path):
            stroke(path["items"], mask)

    # Crop to the plot and wall off anything beyond it, so the fill cannot leak
    # out through gates and road gaps.
    x0, y0, x1, y1 = (int(v * S) for v in PLOT)
    pad = 2
    sub = mask[y0 - pad:y1 + pad, x0 - pad:x1 + pad].copy()
    sub[:pad + 1, :] = 1
    sub[-pad - 1:, :] = 1
    sub[:, :pad + 1] = 1
    sub[:, -pad - 1:] = 1

    free = (1 - sub).astype(np.uint8)
    n, labels, stats, cents = cv2.connectedComponentsWithStats(free, connectivity=4)

    spans = []
    for block in page.get_text("dict")["blocks"]:
        for line in block.get("lines", []):
            for sp in line["spans"]:
                t = sp["text"].strip()
                if not t:
                    continue
                bx = sp["bbox"]
                spans.append({"text": t, "cx": (bx[0] + bx[2]) / 2, "cy": (bx[1] + bx[3]) / 2,
                              "x0": bx[0], "y0": bx[1], "x1": bx[2], "y1": bx[3], "size": sp["size"]})

    rooms = []
    for i in range(1, n):
        area_m2 = stats[i, cv2.CC_STAT_AREA] * (M_PER_PT / S) ** 2
        if not (MIN_ROOM_M2 <= area_m2 <= MAX_ROOM_M2):
            continue
        x, y, w, h = (stats[i, k] for k in (cv2.CC_STAT_LEFT, cv2.CC_STAT_TOP,
                                            cv2.CC_STAT_WIDTH, cv2.CC_STAT_HEIGHT))
        if w * M_PER_PT / S < 1.2 or h * M_PER_PT / S < 1.2:
            continue
        comp = (labels[y:y + h, x:x + w] == i).astype(np.uint8)
        comp = cv2.morphologyEx(comp, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
        contours, _ = cv2.findContours(comp, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        if not contours:
            continue
        poly = cv2.approxPolyDP(max(contours, key=cv2.contourArea), 2.0, True).reshape(-1, 2).astype(float)
        poly[:, 0] += x
        poly[:, 1] += y
        rooms.append({"area_m2": area_m2, "poly": poly, "bbox": (x, y, w, h),
                      "centroid": (cents[i][0], cents[i][1])})

    for r in rooms:
        x, y, w, h = r["bbox"]
        # bbox in plot-crop pixels -> page points
        bx0, by0 = x / S + PLOT[0], y / S + PLOT[1]
        bx1, by1 = bx0 + w / S, by0 + h / S
        inside = [s for s in spans if bx0 <= s["cx"] <= bx1 and by0 <= s["cy"] <= by1]
        named = [s for s in inside if any(ch.isalpha() for ch in s["text"])]
        named.sort(key=lambda s: -len(s["text"]))
        r["name"] = named[0]["text"] if named else "Room"
        r["labels"] = [s["text"] for s in inside][:16]

    rooms.sort(key=lambda r: -r["area_m2"])

    overlay = np.full((*sub.shape, 3), 255, dtype=np.uint8)
    overlay[sub > 0] = (60, 60, 60)
    rng = np.random.default_rng(7)
    for k, r in enumerate(rooms):
        col = rng.integers(90, 235, size=3).tolist()
        cv2.fillPoly(overlay, [r["poly"].astype(np.int32)], col)
        cx, cy = int(r["centroid"][0]), int(r["centroid"][1])
        cv2.putText(overlay, f"{k}:{r['name'][:18]}", (max(cx - 60, 4), max(cy, 12)),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.42, (0, 0, 0), 1, cv2.LINE_AA)
    cv2.imwrite(str(out / "rooms-overlay.png"), overlay)

    meta = {
        "m_per_pt": M_PER_PT,
        "plot_pt": list(PLOT),
        "rooms": [{"name": r["name"], "area_m2": round(r["area_m2"], 1),
                   "labels": r["labels"], "labels_x": r["labels"],
                   "polygon_m": [[round(px / S * M_PER_PT, 2), round(py / S * M_PER_PT, 2)]
                                 for px, py in r["poly"]]}
                  for r in rooms],
        "spans": [{"text": s["text"], "m": [round((s["cx"] - PLOT[0]) * M_PER_PT, 2),
                                            round((s["cy"] - PLOT[1]) * M_PER_PT, 2)], "size": s["size"]}
                  for s in spans if PLOT[0] <= s["cx"] <= PLOT[2] and PLOT[1] <= s["cy"] <= PLOT[3]],
    }
    (out / "rooms.json").write_text(json.dumps(meta, indent=1), encoding="utf-8")
    print(f"m/pt {M_PER_PT:.5f}  plot {PLOT}  rooms {len(rooms)}", file=sys.stderr)
    for r in rooms[:30]:
        print(f"  {r['area_m2']:8.1f} m2  {r['name']}", file=sys.stderr)


if __name__ == "__main__":
    build(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else ".")
