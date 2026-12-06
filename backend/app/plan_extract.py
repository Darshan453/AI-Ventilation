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
            arr = _decode_with_pil(data)
        if arr is None:
            raise ValueError("Could not read the image — upload a PDF, PNG, JPG, WEBP, BMP or TIFF.")
        if arr.dtype != np.uint8:  # 16-bit PNG/TIFF scans
            arr = cv2.normalize(arr, None, 0, 255, cv2.NORM_MINMAX).astype(np.uint8)
        if arr.ndim == 3 and arr.shape[2] == 4:
            a = arr[:, :, 3:4].astype(np.float32) / 255.0
            arr = (arr[:, :, :3] * a + 255 * (1 - a)).astype(np.uint8)
        g = cv2.cvtColor(arr, cv2.COLOR_BGR2GRAY) if arr.ndim == 3 else arr
    if min(g.shape) < 32:
        raise ValueError("The image is too small to be a floor plan.")
    side = max(g.shape)
    if side < MIN_SIDE or side > MAX_SIDE:
        s = (MIN_SIDE if side < MIN_SIDE else MAX_SIDE) / side
        g = cv2.resize(g, None, fx=s, fy=s, interpolation=cv2.INTER_CUBIC if s > 1 else cv2.INTER_AREA)
    return normalize_drawing(g)


def _decode_with_pil(data: bytes):
    """GIF, palette/CMYK TIFF and other formats OpenCV can't decode."""
    try:
        import io
        from PIL import Image
        im = Image.open(io.BytesIO(data))
        im.seek(0)
        return cv2.cvtColor(np.array(im.convert("RGB")), cv2.COLOR_RGB2BGR)
    except Exception:  # noqa: BLE001
        return None


def normalize_drawing(g: np.ndarray) -> np.ndarray:
    """Make any plan look like dark lines on white paper, upright:
    blueprints/dark themes are inverted, uneven lighting from phone photos and scans is flattened,
    and a tilted page is rotated so walls run horizontal/vertical (wall detection relies on that)."""
    # 1. dark background (blueprint, dark-mode export) → invert
    if np.median(g) < 110:
        g = 255 - g
    # 2. uneven illumination: estimate the paper with a closing wider than any wall, divide it out
    small = cv2.resize(g, None, fx=0.25, fy=0.25, interpolation=cv2.INTER_AREA)
    k = max(9, int(max(small.shape) * 0.03)) | 1
    paper = cv2.morphologyEx(small, cv2.MORPH_CLOSE, np.ones((k, k), np.uint8))
    paper = cv2.GaussianBlur(paper, (0, 0), k / 2)
    if paper.std() > 6 or np.percentile(paper, 50) < 225:
        paper = cv2.resize(paper, (g.shape[1], g.shape[0]), interpolation=cv2.INTER_LINEAR).astype(np.float32)
        g = np.clip(g.astype(np.float32) / np.maximum(paper, 30) * 255.0, 0, 255).astype(np.uint8)
        # photo noise: a light median keeps lines but drops speckle
        g = cv2.medianBlur(g, 3)
    # 3. tilt: dominant direction of long straight lines, folded into (-45°, 45°]
    angle = _dominant_angle(g)
    if angle is not None and 0.3 < abs(angle) < 44:
        H, W = g.shape
        M = cv2.getRotationMatrix2D((W / 2, H / 2), angle, 1.0)
        c, s = abs(M[0, 0]), abs(M[0, 1])
        nW, nH = int(H * s + W * c), int(H * c + W * s)
        M[0, 2] += nW / 2 - W / 2; M[1, 2] += nH / 2 - H / 2
        g = cv2.warpAffine(g, M, (nW, nH), flags=cv2.INTER_LINEAR, borderValue=255)
    return g


def _dominant_angle(g: np.ndarray):
    """Length-weighted dominant line angle (degrees, folded to (-45, 45]) or None."""
    s = 1000 / max(g.shape)
    small = cv2.resize(g, None, fx=s, fy=s, interpolation=cv2.INTER_AREA) if s < 1 else g
    edges = cv2.Canny(small, 50, 150)
    lines = cv2.HoughLinesP(edges, 1, np.pi / 720, threshold=60, minLineLength=max(small.shape) * 0.08, maxLineGap=4)
    if lines is None or len(lines) < 4:
        return None
    l = np.asarray(lines).reshape(-1, 4).astype(np.float64)  # (N,1,4) in OpenCV 4, (N,4) in 5
    ang = np.degrees(np.arctan2(l[:, 3] - l[:, 1], l[:, 2] - l[:, 0]))
    ang = (ang + 45) % 90 - 45
    w = np.hypot(l[:, 2] - l[:, 0], l[:, 3] - l[:, 1])
    hist, edges_ = np.histogram(ang, bins=180, range=(-45, 45), weights=w)
    k = int(np.argmax(hist))
    sel = (ang >= edges_[max(0, k - 1)]) & (ang <= edges_[min(180, k + 2)])
    if w[sel].sum() < 0.3 * w.sum():
        return None  # no clear dominant direction (curved/organic plan): leave it alone
    return float(np.average(ang[sel], weights=w[sel]))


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


def wall_mask(g: np.ndarray, unit: float, gap: int | str | None = None):
    """Horizontal and vertical wall bands. `unit` ≈ 1% of the longest side, px.
    gap: max spacing of a double-line wall; None = 0.9 u, "auto" = measured from the drawing.
    Returns (bh, bv, ink, gap_used)."""
    # ink threshold: 150 for black linework; drawings with solid mid-grey wall fill (~160-180) need
    # more, or only the walls' thin outlines count as ink and no wall is found. Otsu finds the split.
    otsu, _ = cv2.threshold(g, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    ink = (g < float(np.clip(otsu, 150, 195))).astype(np.uint8)
    L = max(15, int(2.2 * unit))           # minimum straight run for a wall
    thick = max(3, int(0.28 * unit))       # minimum band thickness
    # solid-wall drawings (walls drawn as thick filled bands, typical of architectural/real-estate plans):
    # the walls ARE the thick bands. Reading double lines there turns shower trays, sinks and sofas into
    # walls — worse on small images, which are upscaled and thicken every stroke. So: walls = bands at least
    # half as thick as the plan's own wall thickness.
    solid = _solid_wall_thickness(ink, unit, L, g.shape)
    if solid is not None:
        kb = max(3, int(round(0.5 * solid)))
        bold = cv2.morphologyEx(ink, cv2.MORPH_OPEN, np.ones((kb, kb), np.uint8))
        out = []
        span = int(25 * unit)
        for horiz in (True, False):
            k_long = cv2.getStructuringElement(cv2.MORPH_RECT, (L, 1) if horiz else (1, L))
            band = cv2.morphologyEx(bold, cv2.MORPH_OPEN, k_long)
            # windows: thin lines drawn ALONG the wall inside the gap between two runs of the same wall.
            # Without them the outer wall falls apart into pieces at every window. Door gaps stay open —
            # a door leaf is drawn across the wall, not along it.
            k_span = cv2.getStructuringElement(cv2.MORPH_RECT, (span, 1) if horiz else (1, span))
            corridor = cv2.morphologyEx(band, cv2.MORPH_CLOSE, k_span)
            thin = cv2.morphologyEx(ink, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (max(5, L // 2), 1) if horiz else (1, max(5, L // 2))))
            win = thin & corridor & (1 - band)
            if win.any():
                # grow across to wall thickness and a little along, so the fill meets the wall ends (frame
                # posts interrupt the glazing lines and would otherwise leave slivers that read as doors)
                ga = int(1.5 * unit) | 1
                k_fill = cv2.getStructuringElement(cv2.MORPH_RECT, (ga, kb) if horiz else (kb, ga))
                band = band | (cv2.dilate(win, k_fill) & corridor)
            out.append(band)
        return out[0], out[1], ink, -int(round(solid))  # negative gap = solid mode (for diagnostics)
    longs = []
    for horiz in (True, False):
        k_long = cv2.getStructuringElement(cv2.MORPH_RECT, (L, 1) if horiz else (1, L))
        longs.append(cv2.morphologyEx(ink, cv2.MORPH_OPEN, k_long))
    # max spacing of a double-line wall: 0.9 u by default, wider when the drawing itself is full of
    # long parallel line pairs at a wider spacing (e.g. thick exterior walls drawn as two lines)
    if gap == "auto":
        gap = _double_line_gap(longs[0], longs[1], unit)
    elif gap is None:
        gap = max(3, int(0.9 * unit))
    out = []
    for horiz, long_ in zip((True, False), longs):
        k_long = cv2.getStructuringElement(cv2.MORPH_RECT, (L, 1) if horiz else (1, L))
        # merge parallel lines ≤ gap apart into one band, then keep bands ≥ `thick` across
        k_cross = cv2.getStructuringElement(cv2.MORPH_RECT, (1, gap) if horiz else (gap, 1))
        band = cv2.morphologyEx(long_, cv2.MORPH_CLOSE, k_cross)
        k_thick = cv2.getStructuringElement(cv2.MORPH_RECT, (1, thick) if horiz else (thick, 1))
        band = cv2.morphologyEx(band, cv2.MORPH_OPEN, k_thick)
        band = _cap_thickness(band, horiz, max(thick + 1, int(1.7 * unit), gap + 6))
        band = cv2.morphologyEx(band, cv2.MORPH_OPEN, k_long)
        out.append(band)
    # bold strokes: CAD wall lines are drawn heavier than equipment linework
    kb = max(3, int(round(0.4 * unit)))
    bold = cv2.morphologyEx(ink, cv2.MORPH_OPEN, np.ones((kb, kb), np.uint8))
    for n, horiz in enumerate((True, False)):
        k_long = cv2.getStructuringElement(cv2.MORPH_RECT, (L, 1) if horiz else (1, L))
        out[n] = out[n] | cv2.morphologyEx(bold, cv2.MORPH_OPEN, k_long)
    # single-line plans (sketches, simple exports): walls are thin lines, so the band filters above find
    # almost nothing. Walls are then the long lines that form one connected network across the plan;
    # furniture outlines float inside rooms as separate small loops and are left out.
    net = _line_network(longs[0] | longs[1], g.shape)
    if net is not None:
        strict = cv2.dilate(out[0] | out[1], np.ones((5, 5), np.uint8))
        if net.sum() > 0 and (strict & net).sum() / net.sum() < 0.5:
            hn = net & longs[0]; vn = net & longs[1]
            t3 = np.ones((3, 3), np.uint8)
            out[0] = out[0] | cv2.dilate(hn, t3)
            out[1] = out[1] | cv2.dilate(vn, t3)
    bh, bv = out
    return bh, bv, ink, int(gap)


def _looks_like_text(crop: np.ndarray, unit: float) -> bool:
    """A line of lettering: a short, elongated box made of ≥ 3 small separate marks of similar height."""
    h, w = crop.shape
    short, long_ = min(h, w), max(h, w)
    if short > 3.0 * unit or long_ < 1.6 * short:
        return False
    # rhythm test (works when upscaling/blur fused the letters into one blob): along the text line, ink
    # switches on/off at every stroke — several times per letter height. Machines and furniture outlines
    # cross a scan line only a few times.
    line = crop if w >= h else crop.T
    rows = line[int(line.shape[0] * 0.25):int(line.shape[0] * 0.75) + 1]
    if len(rows):
        trans = np.median(np.abs(np.diff(rows.astype(np.int8), axis=1)).sum(axis=1))
        if trans / max(1.0, long_ / unit) >= 0.9 and trans >= 8 and short <= 2.6 * unit:
            return True
    n, _, st, _ = cv2.connectedComponentsWithStats(crop, connectivity=8)
    marks = st[1:]
    if len(marks) < 3:
        return False
    across = marks[:, 3] if w >= h else marks[:, 2]   # glyph height measured across the text line
    along = marks[:, 2] if w >= h else marks[:, 3]
    glyph = (across >= 0.25 * unit) & (across <= 2.6 * unit) & (along <= 2.6 * unit)
    if glyph.sum() < 3:
        return False
    hs = across[glyph]
    similar = np.mean(np.abs(hs - np.median(hs)) <= 0.35 * np.median(hs) + 1)
    covered = marks[glyph, 4].sum() / max(1, marks[:, 4].sum())
    return similar >= 0.6 and covered >= 0.7


def _solid_wall_thickness(ink: np.ndarray, unit: float, L: int, shape) -> float | None:
    """Thickness (px) of the plan's walls if they are drawn as thick solid bands forming one network across
    the plan; None for line-drawn plans. Measured on the long bold strokes (distance-transform ridge)."""
    kb = max(3, int(round(0.4 * unit)))
    bold = cv2.morphologyEx(ink, cv2.MORPH_OPEN, np.ones((kb, kb), np.uint8))
    lb = (cv2.morphologyEx(bold, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (L, 1)))
          | cv2.morphologyEx(bold, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (1, L))))
    if lb.sum() < 20 * L:
        return None
    dt = cv2.distanceTransform(lb, cv2.DIST_L2, 3)
    ridge = (dt >= cv2.dilate(dt, np.ones((3, 3), np.uint8)) - 0.01) & (lb > 0)
    th = 2.0 * float(np.median(dt[ridge]))
    if th < 0.85 * unit:
        return None
    net = _line_network(lb, shape)
    if net is None:
        return None
    x, y, w, h = cv2.boundingRect(cv2.findNonZero(net))
    return th if max(w, h) >= 0.5 * max(shape) else None


def _double_line_gap(long_h: np.ndarray, long_v: np.ndarray, unit: float) -> int:
    """Spacing (px) to merge two parallel lines into one wall band. Histogram the empty gaps between
    consecutive long lines across the plan; a strong peak wider than the default means walls drawn as
    two lines that far apart."""
    base = max(3, int(0.9 * unit))
    hi = int(2.6 * unit)
    hist = np.zeros(hi + 2, np.int64)
    for img in (long_h.T, long_v):  # rows of `img` run ACROSS the lines
        step = max(1, img.shape[0] // 800)
        for row in img[::step]:
            s, e = _runs(row > 0)
            if len(s) < 2:
                continue
            gaps = s[1:] - e[:-1]
            gaps = gaps[(gaps > base) & (gaps <= hi)]
            if len(gaps):
                np.add.at(hist, gaps, step)
    if hist.sum() == 0:
        return base
    sm = np.convolve(hist, np.ones(3), "same")
    v = int(np.argmax(sm))
    # mass of that spacing: at least half the drawing's long side worth of double wall
    if sm[v] >= 0.5 * max(long_h.shape):
        return min(hi, v + 3)
    return base


def _line_network(longs: np.ndarray, shape) -> np.ndarray | None:
    """Long straight lines that connect into networks spanning ≥ 25% of the drawing (wall skeletons)."""
    if longs.sum() == 0:
        return None
    n, lab, st, _ = cv2.connectedComponentsWithStats(cv2.dilate(longs, np.ones((5, 5), np.uint8)), 8)
    big = [i for i in range(1, n) if max(st[i][2], st[i][3]) >= 0.25 * max(shape)]
    if not big:
        return None
    return (np.isin(lab, big) & (longs > 0)).astype(np.uint8)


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
        # convex hull: a broken exterior wall must not carve a notch into the building. Outside notches the
        # hull swallows (L-shaped plans, balconies) are removed afterwards by drop_outside_rooms().
        cv2.drawContours(m, [cv2.convexHull(max(cs, key=cv2.contourArea))], -1, 1, -1)
    # clip to the frame of the longest wall lines (the exterior walls), so drawing furniture
    # outside the building (title blocks, vehicles, north arrows) can't be pulled in
    H, W = walls.shape
    fr = _frame(walls, unit)
    if fr:
        x0, y0, x1, y1 = fr
        clip = np.zeros_like(m); clip[y0:y1 + 1, x0:x1 + 1] = 1
        m &= clip
        # nearly fills the frame → the building is the frame (rectangular plants; avoids hull bevels)
        if m.sum() > 0.88 * clip.sum():
            m = clip
    return m


def drop_outside_rooms(lab: np.ndarray, keep: list[int], walls: np.ndarray, bmask: np.ndarray, unit: float, ink: np.ndarray | None = None):
    """Remove 'rooms' that are really outside: the footprint is a convex hull, so on L-shaped or notched
    plans it encloses outdoor pockets. A real room meets the footprint edge only along exterior walls
    (doors/windows are short gaps); an outdoor pocket meets it along a long stretch with no wall at all —
    the hull's shortcut across the notch. Returns (lab, keep, bmask) with those pockets cut out."""
    inner_edge = bmask & (1 - cv2.erode(bmask, np.ones((3, 3), np.uint8)))
    # "open" = blank paper: a real outer wall always has ink along it, even where it was not recognised as a
    # wall (unusual line style) or is a window; the hull's shortcut across a notch crosses empty paper
    drawn = walls if ink is None else (walls | ink)
    wall_near = cv2.dilate(drawn, np.ones((int(1.0 * unit) | 1,) * 2, np.uint8)) > 0
    open_edge = (inner_edge > 0) & ~wall_near
    if not open_edge.any():
        return lab, keep, bmask
    from scipy import ndimage
    objs = ndimage.find_objects(lab)
    out = []
    reach = int(0.6 * unit) | 1
    for i in keep:
        cs = _crop(lab, i, reach + 2, objs)
        if cs is None:
            continue
        m = (lab[cs] == i).astype(np.uint8)
        touch = (cv2.dilate(m, np.ones((reach, reach), np.uint8)) > 0) & open_edge[cs]
        open_len = float(touch.sum())
        perim = float(cv2.arcLength(max(cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)[0], key=cv2.contourArea), True))
        if open_len >= max(6.0 * unit, 0.2 * perim):
            out.append(i)
    if not out:
        return lab, keep, bmask
    lab = lab.copy()
    gone = np.isin(lab, out)
    lab[gone] = 0
    # the footprint loses the pocket and its clearance/sliver along the hull edge, but keeps the real wall
    # pixels, so the exterior wall ring later sits on the drawn wall
    grow = cv2.dilate(gone.astype(np.uint8), np.ones((7, 7), np.uint8)) > 0
    bm = (bmask > 0) & ~(grow & (walls == 0))
    bm = cv2.morphologyEx(bm.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    n, cc, st, _ = cv2.connectedComponentsWithStats(bm, connectivity=4)
    if n > 1:
        bm = (cc == 1 + int(np.argmax(st[1:, 4]))).astype(np.uint8)
    return lab, [i for i in keep if i not in out], bm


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


def _crop(lab: np.ndarray, i: int, pad: int, objs=None):
    """Slice of `lab` around label i (padded), as (ys, xs) slices."""
    from scipy import ndimage
    sl = (objs or ndimage.find_objects(lab))[i - 1]
    if sl is None:
        return None
    H, W = lab.shape
    return (slice(max(0, sl[0].start - pad), min(H, sl[0].stop + pad)), slice(max(0, sl[1].start - pad), min(W, sl[1].stop + pad)))


def merge_fragments(lab: np.ndarray, keep: list[int], walls: np.ndarray, unit: float):
    """Merge rooms smaller than ~(6u)² into the neighbour they share the longest wall with."""
    lab = lab.copy()
    keep = list(keep)
    min_room = (6.0 * unit) ** 2
    reach = max(3, int(1.2 * unit)) | 1
    for _ in range(3):
        counts = np.bincount(lab.ravel())
        areas = {i: int(counts[i]) if i < len(counts) else 0 for i in keep}
        small = sorted([i for i in keep if areas[i] < min_room], key=lambda i: areas[i])
        if not small:
            break
        changed = False
        from scipy import ndimage
        objs = ndimage.find_objects(lab)
        for i in small:
            if i not in keep:
                continue
            cs = _crop(lab, i, reach + 2, objs)
            if cs is None:
                continue
            L = lab[cs]
            m = (L == i).astype(np.uint8)
            grown = cv2.dilate(m, np.ones((reach, reach), np.uint8))
            ids, cnt = np.unique(L[(grown - m) > 0], return_counts=True)
            cand = [(c, j) for j, c in zip(ids, cnt) if j in keep and j != i]
            if not cand:
                continue
            j = max(cand)[1]
            # absorb the fragment and the wall pixels between it and its neighbour
            L[m > 0] = j
            near_j = cv2.dilate((L == j).astype(np.uint8), np.ones((reach, reach), np.uint8)) > 0
            L[(grown > 0) & (walls[cs] > 0) & near_j] = j
            keep.remove(i)
            changed = True
        if not changed:
            break
    return lab, keep


def _immersion(dt: np.ndarray, m: np.ndarray, lbl: np.ndarray, top: float, levels: int = 12) -> np.ndarray:
    """Watershed by immersion on a distance transform: lower the water level step by step and grow every
    labelled basin into the space that surfaces and is connected to it; basins meet at the narrowest
    saddles (doorways). (OpenCV floods by gradient and scipy's IFT ties on plateaus — neither fits.)"""
    from scipy import ndimage
    lbl = lbl.copy()
    lbl[m == 0] = 0
    for t in np.linspace(top, 0, levels + 1)[1:]:
        R = ((dt > t) | (lbl > 0)) & (m > 0)
        ncomp, comp = cv2.connectedComponents(R.astype(np.uint8), connectivity=8)
        has = np.zeros(ncomp, bool)
        has[np.unique(comp[lbl > 0])] = True
        todo = R & (lbl == 0) & has[comp]
        if not todo.any():
            continue
        _, (iy, ix) = ndimage.distance_transform_edt(lbl == 0, return_indices=True)
        near = lbl[iy, ix]
        # never take a label from another component (that would leak through a wall)
        ok = todo & (comp[iy, ix] == comp)
        lbl[ok] = near[ok]
    rest = (m > 0) & (lbl == 0)
    if rest.any():
        _, (iy, ix) = ndimage.distance_transform_edt(lbl == 0, return_indices=True)
        lbl[rest] = lbl[iy, ix][rest]
    return lbl


def split_necks(lab: np.ndarray, keep: list[int], unit: float):
    """Split rooms that are really two spaces joined through a narrow neck — an unbridged door, typically
    one next to a corner where the wall stub is too short to bridge. Scale-free: a neck must be much
    narrower than both spaces it joins (distance-transform peaks), so open-plan halls and corridors stay
    whole. Returns (lab, keep, necks) with necks = [{x, y, width, horiz, a, b}] as door candidates."""
    lab = lab.copy()
    keep = list(keep)
    necks = []
    min_room = (6.0 * unit) ** 2
    nxt = int(lab.max()) + 1
    from scipy import ndimage
    objs = ndimage.find_objects(lab)  # new labels are only written inside the room being split
    counts = np.bincount(lab.ravel())
    for i in list(keep):
        if i >= len(counts) or counts[i] < 2.2 * min_room:
            continue
        cs = _crop(lab, i, 2, objs)
        if cs is None:
            continue
        m = (lab[cs] == i).astype(np.uint8)
        dt = cv2.distanceTransform(m, cv2.DIST_L2, 5)
        peak = float(dt.max())
        if peak < 2 * unit:
            continue
        nseed, seeds = cv2.connectedComponents((dt > 0.45 * peak).astype(np.uint8), connectivity=8)
        if nseed - 1 < 2:
            continue
        # a neck is a coarse feature: flood on a copy ≤ 360 px, then map the basins back
        sc = min(1.0, 240.0 / max(m.shape))
        if sc < 1:
            ms = cv2.resize(m, None, fx=sc, fy=sc, interpolation=cv2.INTER_NEAREST)
            ss = cv2.resize(seeds.astype(np.uint16), (ms.shape[1], ms.shape[0]), interpolation=cv2.INTER_NEAREST).astype(np.int32)
            dts = cv2.distanceTransform(ms, cv2.DIST_L2, 5)
            mk = _immersion(dts, ms, ss, 0.45 * peak * sc)
            markers = cv2.resize(mk.astype(np.uint16), (m.shape[1], m.shape[0]), interpolation=cv2.INTER_NEAREST).astype(np.int32)
            # pixels the coarse grid missed (thin slivers) take the nearest basin
            hole = (m > 0) & (markers == 0)
            if hole.any():
                from scipy import ndimage
                _, (iy, ix) = ndimage.distance_transform_edt(markers == 0, return_indices=True)
                markers[hole] = markers[iy, ix][hole]
        else:
            markers = _immersion(dt, m, seeds.astype(np.int32), 0.45 * peak)
        parts = {k: ((markers == k) & (m > 0)) for k in range(1, nseed)}
        parts = {k: p for k, p in parts.items() if p.sum() > 0}
        peaks = {k: float(dt[p].max()) for k, p in parts.items()}
        # union parts whose shared boundary is not a neck (wide opening → same space)
        parent = {k: k for k in parts}

        def find(k):
            while parent[k] != k:
                parent[k] = parent[parent[k]]; k = parent[k]
            return k
        dil = {k: cv2.dilate(p.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0 for k, p in parts.items()}
        ks = sorted(parts)
        pair_neck = {}
        for a_i, a in enumerate(ks):
            for b in ks[a_i + 1:]:
                B = dil[a] & dil[b] & (m > 0)
                if not B.any():
                    continue
                ys, xs = np.nonzero(B)
                width = float(max(xs.max() - xs.min(), ys.max() - ys.min()) + 1)
                small = min(peaks[a], peaks[b])
                if width > 0.6 * 2 * small or parts[a].sum() < min_room or parts[b].sum() < min_room:
                    parent[find(b)] = find(a)
                else:
                    pair_neck[(a, b)] = (float(xs.mean()), float(ys.mean()), width, bool(xs.max() - xs.min() >= ys.max() - ys.min()))
        groups = {}
        for k in ks:
            groups.setdefault(find(k), []).append(k)
        if len(groups) < 2:
            continue
        # relabel: the largest group keeps id i, the others get new labels; watershed lines join a neighbour
        order = sorted(groups.values(), key=lambda g: -sum(parts[k].sum() for k in g))
        new_of = {}
        L = lab[cs]
        for n, g in enumerate(order):
            nid = i if n == 0 else nxt
            if n:
                nxt += 1; keep.append(nid)
            for k in g:
                new_of[k] = nid
                L[parts[k]] = nid
        ridge = (markers == -1) & (m > 0)
        for k in ks:
            L[ridge & dil[k]] = new_of[k]
        for (a, b), (x, y, w, horiz) in pair_neck.items():
            if new_of[a] != new_of[b]:
                # the neck's long axis runs ACROSS the opening; a horizontal opening sits in a horizontal wall
                necks.append({"x": x + cs[1].start, "y": y + cs[0].start, "width": w, "horiz": horiz,
                              "a": new_of[a], "b": new_of[b]})
    return lab, keep, necks


def polygon_of(mask: np.ndarray, unit: float) -> list[list[float]]:
    cs, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    c = max(cs, key=cv2.contourArea)
    p = cv2.approxPolyDP(c, max(1.5, 0.35 * unit), True)[:, 0, :]
    return [[float(x), float(y)] for x, y in p]


def wall_polygons(walls: list, openings: list, doors: list, bmask: np.ndarray, unit: float, min_px: float | None = None,
                  ink: np.ndarray | None = None):
    """One clean wall solid for the 3D view: interior walls at their drawn thickness, an exterior ring
    inside the building outline, door openings cut out. Corners and T-junctions join because everything
    is unioned in a raster before tracing. Returns (polys, ext_doors):
    polys = [{"outer": [[x, y], …], "holes": [[[x, y], …], …]}] and ext_doors = [{x, y, w, horiz}] (px)."""
    H, W = bmask.shape
    m = np.zeros((H, W), np.uint8)
    ts = [s[4] for s in walls] or [0.5 * unit]
    # drawn line weight is the thickness, but single-line plans would give paper-thin walls:
    # with a scale estimate, never thinner than ~15 cm
    lo = max(2.0, 0.25 * unit, min_px or 0.0)
    hi = max(1.2 * unit, 3 * lo)
    t_int = lambda t: int(round(np.clip(t, lo, hi)))  # noqa: E731
    for s in walls:
        cv2.line(m, (int(round(s[0])), int(round(s[1]))), (int(round(s[2])), int(round(s[3]))), 1, t_int(s[4]))
    # exterior ring: inside the footprint, so the outer face sits on the drawn outer wall line
    T = int(round(np.clip(1.3 * float(np.median(ts)), max(0.4 * unit, 1.3 * lo), max(1.2 * unit, 2 * lo))))
    if bmask.any():
        ring = bmask & (1 - cv2.erode(bmask, np.ones((2 * T + 1, 2 * T + 1), np.uint8)))
        m |= ring
    def cut(cx, cy, along, half_len, half_w):
        u = np.array([np.cos(along), np.sin(along)]); n = np.array([-u[1], u[0]])
        c = np.array([cx, cy])
        pts = np.array([c - u * half_len - n * half_w, c + u * half_len - n * half_w, c + u * half_len + n * half_w, c - u * half_len + n * half_w])
        cv2.fillConvexPoly(m, np.rint(pts).astype(np.int32), 0)
    for s in openings:
        a, b = np.array(s[:2]), np.array(s[2:4])
        L = float(np.hypot(*(b - a)))
        if L < 1:
            continue
        mid = (a + b) / 2
        cut(mid[0], mid[1], float(np.arctan2(*(b - a)[::-1])), L / 2, t_int(s[4]) + 3)
    ext_doors = []
    if bmask.any():
        near_ring = cv2.dilate(m & bmask & (1 - cv2.erode(bmask, np.ones((2 * T + 1, 2 * T + 1), np.uint8))), np.ones((int(1.5 * unit) | 1,) * 2, np.uint8))
        for d in doors:
            if d.get("b"):
                continue
            x, y = int(round(d["x"])), int(round(d["y"]))
            if not (0 <= x < W and 0 <= y < H and near_ring[y, x]):
                continue
            w = float(np.clip(d["width_px"], 0.6 * unit, 8 * unit))
            if ink is not None:
                # a window: the gap in the outer wall is filled with lines drawn along the wall (glazing);
                # a doorway is empty there (its leaf swings inside). Windows keep the wall closed.
                hw, hl = max(2, T // 2), max(2, int(w / 2) - 2)
                x0, x1 = (x - hl, x + hl) if d["horiz"] else (x - hw, x + hw)
                y0, y1 = (y - hw, y + hw) if d["horiz"] else (y - hl, y + hl)
                box = ink[max(0, y0):min(H, y1 + 1), max(0, x0):min(W, x1 + 1)]
                if box.size:
                    # glazing = straight lines along the wall spanning the gap; door arcs, leaves and photo
                    # speckle don't survive an opening with a line half the gap long
                    kl = max(3, int(hl))
                    k = cv2.getStructuringElement(cv2.MORPH_RECT, (kl, 1) if d["horiz"] else (1, kl))
                    glaze = cv2.morphologyEx(box.astype(np.uint8), cv2.MORPH_OPEN, k)
                    # a window is ≥ 2 parallel lines spanning the gap (frame + glass); CAD draws a roller or
                    # dock door as ONE line across the opening, which must stay a door
                    rows = glaze if d["horiz"] else glaze.T          # rows run along the wall
                    full = rows.mean(axis=1) >= 0.75
                    n_lines = int(np.count_nonzero(np.diff(np.concatenate(([0], full.astype(np.int8), [0]))) == 1))
                    if n_lines >= 2:
                        continue
            cut(d["x"], d["y"], 0.0 if d["horiz"] else np.pi / 2, w / 2, T * 2 + 4)
            ext_doors.append({"x": float(d["x"]), "y": float(d["y"]), "w": w, "horiz": bool(d["horiz"])})
    cs, hier = cv2.findContours(m, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_SIMPLE)
    polys = []
    if hier is not None:
        hier = hier.reshape(-1, 4)
        for i, c in enumerate(cs):
            if hier[i][3] != -1 or cv2.contourArea(c) < 4:
                continue
            outer = cv2.approxPolyDP(c, 0.8, True).reshape(-1, 2)
            holes = []
            j = hier[i][2]
            while j != -1:
                if cv2.contourArea(cs[j]) >= 4:
                    holes.append(cv2.approxPolyDP(cs[j], 0.8, True).reshape(-1, 2).tolist())
                j = hier[j][0]
            if len(outer) >= 3:
                polys.append({"outer": outer.tolist(), "holes": [h for h in holes if len(h) >= 3]})
    return polys, ext_doors


def _smooth_runs(runs: list[list], min_len: float) -> list[list]:
    """runs = [[key, start, end], …] along one edge. Absorb short flickers into their neighbours."""
    changed = True
    while changed and len(runs) > 1:
        changed = False
        for k, r in enumerate(runs):
            if r[2] - r[1] >= min_len:
                continue
            prev = runs[k - 1] if k > 0 else None
            nxt = runs[k + 1] if k + 1 < len(runs) else None
            if prev and nxt and prev[0] == nxt[0]:
                prev[2] = nxt[2]; del runs[k:k + 2]
            elif prev and (not nxt or prev[2] - prev[1] >= nxt[2] - nxt[1]):
                prev[2] = r[2]; del runs[k]
            elif nxt:
                nxt[1] = r[1]; del runs[k]
            else:
                continue
            changed = True
            break
    return runs


def wall_segments(solid: np.ndarray, lab: np.ndarray, keep: list[int], unit: float, bmask: np.ndarray):
    """Interior walls for the 3D view, derived from the room partition itself so 3D matches the 2D check.

    Every building pixel is given to its nearest room; a wall runs wherever two different rooms meet.
    Along that boundary it is a solid wall where the drawing has wall ink (`solid`, un-bridged), and an
    opening where the vision pass bridged a gap (a door). Rooms merged by the AI or the reviewer share a
    label, so no wall is built between them. The exterior wall comes from the building outline.
    Returns (walls, openings) as [x0, y0, x1, y1, thickness_px] lists in drawing pixels."""
    from scipy import ndimage
    H, W = lab.shape
    if not keep:
        return [], []
    lut = np.zeros(int(lab.max()) + 1, np.int32)
    lut[keep] = keep
    roomm = lut[lab] > 0
    dist, (iy, ix) = ndimage.distance_transform_edt(~roomm, return_indices=True)
    owner = lut[lab[iy, ix]]
    # only a wall's width of space belongs to a room: wide unclassified areas (dense machinery, hatching)
    # stay unowned, so no arbitrary wall is invented through them
    far = dist > 1.25 * unit
    owner[(bmask == 0) | far] = 0
    # unclassified interior (not hugging the exterior wall, which the outline already builds) is -1:
    # a room facing it gets a wall only where the drawing has wall ink at the room's edge
    rim = cv2.morphologyEx(bmask, cv2.MORPH_GRADIENT, np.ones((3, 3), np.uint8))
    near_rim = cv2.dilate(rim, np.ones((int(3.2 * unit) | 1, int(3.2 * unit) | 1), np.uint8)) > 0
    owner[far & (bmask > 0) & ~near_rim] = -1
    del iy, ix
    solid_n = cv2.dilate(solid, np.ones((3, 3), np.uint8)) > 0
    keyset = set(keep)
    eps = max(1.5, 0.2 * unit)
    probe = eps + 2.5
    min_wall, max_open = 0.8 * unit, 9.0 * unit
    walls, opens = [], []
    objs = ndimage.find_objects(np.maximum(owner, 0))

    def at(arr, pts, fill):
        """Sample arr at float points (N×2, x/y); out-of-image samples get `fill`."""
        xi, yi = np.rint(pts[:, 0]).astype(int), np.rint(pts[:, 1]).astype(int)
        ok = (xi >= 0) & (xi < W) & (yi >= 0) & (yi < H)
        out = np.full(len(pts), fill, dtype=arr.dtype)
        out[ok] = arr[yi[ok], xi[ok]]
        return out

    for i in keep:
        sl = objs[i - 1] if i - 1 < len(objs) else None
        if sl is None:
            continue
        y0, x0 = max(0, sl[0].start - 2), max(0, sl[1].start - 2)
        m = (owner[y0:sl[0].stop + 2, x0:sl[1].stop + 2] == i).astype(np.uint8)
        cs, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
        for c in cs:
            if cv2.contourArea(c) < 4 * unit * unit:
                continue
            poly = cv2.approxPolyDP(c, eps, True)[:, 0, :].astype(np.float64) + (x0, y0)
            for k in range(len(poly)):
                p, q = poly[k], poly[(k + 1) % len(poly)]
                d = q - p
                L = float(np.hypot(*d))
                if L < 2:
                    continue
                u = d / L
                nrm = np.array([-u[1], u[0]])
                mid = (p + q) / 2
                if cv2.pointPolygonTest(poly.astype(np.float32), tuple(map(float, mid + nrm * 1.5)), False) > 0:
                    nrm = -nrm  # make the normal point out of room i
                # walk the edge one px at a time: who is on the other side, and is there wall ink?
                pts = p + np.outer(np.arange(int(L) + 1), u)
                nbs = at(owner, pts + nrm * probe, 0)
                if not np.any((nbs > i) | (nbs == -1)):
                    continue  # nothing on this edge is emitted by room i (owner: kept room id, 0 or -1)
                halves = at(dist, pts + nrm * 1.0, 0.0)
                reach = np.minimum(2.5 * unit, halves * 2 + probe)
                inks = np.zeros(len(pts), bool)
                for r in range(-2, int(2.5 * unit) + 1, 2):  # step 2: solid_n is dilated 3 px
                    inks |= at(solid_n, pts + nrm * r, False) & (r <= reach)
                runs: list[list] = []
                for s in range(len(pts)):
                    key = (int(nbs[s]), bool(inks[s]))
                    if runs and runs[-1][0] == key:
                        runs[-1][2] = s + 1
                    else:
                        runs.append([key, s, s + 1])
                runs = _smooth_runs(runs, 0.45 * unit)
                for (nb, ink), s0, s1 in runs:
                    if nb == -1:
                        if ink and s1 - s0 >= 1.5 * unit:      # room edge against unclassified space
                            a, b = p + u * s0 + nrm * 2, p + u * s1 + nrm * 2
                            walls.append([float(a[0]), float(a[1]), float(b[0]), float(b[1]), float(0.5 * unit)])
                        continue
                    if nb == 0 or nb not in keyset or nb <= i:   # outside, or the other room emits it
                        continue
                    seg_len = s1 - s0
                    t = float(np.clip(2 * np.median(halves[s0:s1]) + 1, 2.0, 1.8 * unit))
                    # the shared boundary sits half a wall outward from room i's edge
                    off = nrm * min(t / 2, probe)
                    a, b = p + u * s0 + off, p + u * s1 + off
                    seg = [float(a[0]), float(a[1]), float(b[0]), float(b[1]), t]
                    if ink and seg_len >= min_wall:
                        walls.append(seg)
                    elif not ink and 0.5 * unit <= seg_len <= max_open:
                        opens.append(seg)
    rnd = lambda ss: [[round(v, 1) for v in s] for s in ss]  # noqa: E731
    return rnd(walls), rnd(opens)


DOOR_M = 0.9  # typical personnel door leaf, m


def _scale_from_doors(doors: list, unit: float, width_px: float):
    """Rough building width from door widths (doors are drawn at a near-universal ~0.9 m). Only offered
    when the doorways agree on one size — in dense industrial drawings most bridged gaps are between
    machines, and there is no trustworthy guess."""
    w = np.array([d["width_px"] for d in doors if d.get("b")], dtype=float)
    w = w[(w > 0.5 * unit) & (w < 10 * unit)]
    if len(w) < 4:  # 3 doorways agreeing by chance gave a 70 % wrong width on a real apartment plan
        return None
    med = float(np.median(w))
    agree = float(np.mean(np.abs(w - med) <= 0.2 * med))
    if agree < 0.6:
        return None
    width_m = width_px * DOOR_M / med
    if not 3 <= width_m <= 800:
        return None
    return {"building_width_m": round(width_m, 1), "basis": f"{len(w)} doorways ≈ {DOOR_M} m wide ({agree:.0%} agree)"}


def _structure(g: np.ndarray, unit: float, extra_walls, gap) -> dict:
    """Walls (with bridged doors), building footprint and room labels for one wall-reading setting."""
    bh, bv, ink, used_gap = wall_mask(g, unit, gap)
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
    lab, keep, bmask = drop_outside_rooms(lab, keep, walls, bmask, unit, ink)
    # quality: how much of the drawn wall structure the building footprint actually encloses
    pts = cv2.findNonZero(walls)
    ext_area = cv2.boundingRect(pts)[2] * cv2.boundingRect(pts)[3] if pts is not None else 1
    quality = float(min(1.0, bmask.sum() / max(1, ext_area)))
    return {"bh": bh, "bv": bv, "ink": ink, "gh": gh, "gv": gv, "walls": walls, "bmask": bmask,
            "lab": lab, "keep": keep, "quality": quality, "gap": used_gap}


def _single_room(ink: np.ndarray, bmask: np.ndarray, unit: float):
    """Fallback: one room covering the building (or the main body of ink when no footprint was found)."""
    m = bmask.copy()
    if m.sum() < 0.02 * m.size:
        k = int(3 * unit) | 1
        blob = cv2.morphologyEx(ink, cv2.MORPH_CLOSE, np.ones((k, k), np.uint8))
        cs, _ = cv2.findContours(blob, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        m = np.zeros_like(ink)
        if cs:
            x, y, w, h = cv2.boundingRect(max(cs, key=cv2.contourArea))
            m[y:y + h, x:x + w] = 1
        else:
            H, W = ink.shape
            m[int(0.05 * H):int(0.95 * H), int(0.05 * W):int(0.95 * W)] = 1
    lab = cv2.erode(m, np.ones((5, 5), np.uint8)).astype(np.int32)
    return lab, [1], m.astype(np.uint8)


def extract_geometry(g: np.ndarray, extra_walls: list | None = None, merges: list | None = None) -> dict:
    """Rooms, doors and equipment from a grey drawing.

    extra_walls: [[x0, y0, x1, y1], …] drawing-pixel segments the reviewer added (re-segments rooms).
    merges: [["R3", "R7"], …] groups of room ids (from a run with the same extra_walls) that are one room.
    Room ids are stable for a given drawing + extra_walls, so merges refer to them safely.
    """
    H, W = g.shape
    unit = max(H, W) / 100.0
    # default reading first; the drawing-measured double-line spacing only if the default visibly fails
    # (building outline much smaller than the drawn structure, or < 2 rooms). Same input → same choice.
    s = _structure(g, unit, extra_walls, None)
    if s["quality"] < 0.6 or len(s["keep"]) < 2:
        alt = _structure(g, unit, extra_walls, "auto")
        if alt["gap"] != s["gap"] and (alt["quality"] > s["quality"] + 0.1 or (len(s["keep"]) < 2 <= len(alt["keep"]))):
            s = alt
    bh, bv, ink, gh, gv, walls, bmask, lab, keep = (s[k] for k in ("bh", "bv", "ink", "gh", "gv", "walls", "bmask", "lab", "keep"))
    if not keep:
        # nothing enclosed was found (sketchy or very busy drawing): the whole building is one room,
        # so the user still gets a plant to review, rename, split with walls and simulate
        lab, keep, bmask = _single_room(ink, bmask, unit)
    fallback = len(keep) == 1 and not s["keep"]
    lab, keep, necks = split_necks(lab, keep, unit)
    from scipy import ndimage
    _objs = ndimage.find_objects(lab)
    keep = sorted(keep, key=lambda i: (_objs[i - 1][0].start, _objs[i - 1][1].start))  # stable order: top-left first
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
        # sparse linework is not a machine: room-sized line frames, dimension/loop lines, hatching
        # (it would be extruded as a room-filling block in 3D). Machines cover ≥ ~25% of their box.
        fill = a / max(1, w * h)
        if fill < 0.15 or (max(w, h) > 12 * unit and fill < 0.25):
            continue
        if min(w, h) < 0.75 * unit and max(w, h) > 8 * min(w, h):   # a single drawn line
            continue
        if _looks_like_text(eq_ink[y:y + h, x:x + w], unit):          # room names, dimensions ("14' x 12'")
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
            m = (lab == j)
            near = cv2.dilate(m.astype(np.uint8), np.ones((reach, reach), np.uint8)) > 0
            near_t = cv2.dilate((lab == tgt).astype(np.uint8), np.ones((reach, reach), np.uint8)) > 0
            lab[m] = tgt
            lab[near & near_t & (walls > 0)] = tgt
            alias[j] = tgt
            keep.remove(j)
    # a merged room must be ONE region: walls thicker than `reach` (or members joined only through each
    # other) leave it in pieces, and only the largest piece would become its polygon / 3D floor. Close
    # the gaps across wall and unclassified pixels only — never across another room.
    kc = int(2.6 * unit) | 1
    for tgt in {t for j, t in alias.items() if j != t}:
        m = (lab == tgt).astype(np.uint8)
        closed = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((kc, kc), np.uint8)) > 0
        free = ~np.isin(lab, [k for k in keep if k != tgt]) & (bmask > 0)
        lab[closed & free] = tgt

    rooms = []
    objs = ndimage.find_objects(lab)
    for i in keep:
        cs = _crop(lab, i, 3, objs)
        m0 = (lab[cs] == i).astype(np.uint8)
        m = cv2.dilate(m0, np.ones((3, 3), np.uint8))  # give back the wall clearance
        x, y, w, h = cv2.boundingRect(m)
        ox, oy = cs[1].start, cs[0].start
        members = [rid_of[j] for j, t in alias.items() if t == i]
        poly = [[px + ox, py + oy] for px, py in polygon_of(m, unit)]
        rooms.append({"id": rid_of[i], "members": members, "polygon": poly,
                      "bbox": [int(x + ox), int(y + oy), int(w), int(h)], "area_px": int(m0.sum())})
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
    # narrow necks the room splitter cut are doorways too (unless a merge joined both sides again)
    for nk in necks:
        a, b = alias.get(nk["a"], nk["a"]), alias.get(nk["b"], nk["b"])
        if a == b or a not in rid_of or b not in rid_of:
            continue
        key = (round(nk["x"] / (2 * unit)), round(nk["y"] / (2 * unit)))
        if key in seen:
            continue
        seen.add(key)
        doors.append({"id": f"D{len(doors) + 1}", "x": nk["x"], "y": nk["y"], "width_px": nk["width"],
                      "horiz": nk["horiz"], "a": rid_of[a], "b": rid_of[b]})

    solid = ((bh | bv) > 0).astype(np.uint8)
    for seg in extra_walls or []:
        x0, y0, x1, y1 = [int(round(v)) for v in seg[:4]]
        cv2.line(solid, (x0, y0), (x1, y1), 1, max(3, int(0.35 * unit)))
    wall_segs, openings = wall_segments(solid, lab, keep, unit, bmask)
    occ0 = cv2.findNonZero(np.isin(lab, keep).astype(np.uint8))
    sg = _scale_from_doors(doors, unit, cv2.boundingRect(occ0)[2] if occ0 is not None else W)
    min_px = (0.15 / (sg["building_width_m"] / cv2.boundingRect(occ0)[2])) if sg and occ0 is not None else None
    wpolys, ext_doors = wall_polygons(wall_segs, openings, doors, bmask, unit, min_px, ink)
    cs, _ = cv2.findContours(bmask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    outline = []
    if cs:
        c = max(cs, key=cv2.contourArea)
        outline = [[float(x), float(y)] for x, y in cv2.approxPolyDP(c, max(2.0, 0.5 * unit), True)[:, 0, :]]
    # building extent = rooms ∪ exterior wall outline ("building width" is measured outer wall to outer wall)
    occ = np.isin(lab, keep).astype(np.uint8)
    if outline:
        cv2.fillPoly(occ, [np.array(outline, np.int32)], 1)
    pts = cv2.findNonZero(occ)
    bx = cv2.boundingRect(pts) if pts is not None else (0, 0, W, H)
    return {
        "width_px": W, "height_px": H, "unit_px": unit,
        "building_bbox_px": [int(v) for v in bx],
        "fallback": fallback,
        "scale_guess": _scale_from_doors(doors, unit, bx[2]),
        "rooms": rooms, "doors": doors, "equipment": equipment, "walls": wall_segs, "openings": openings,
        "wall_polys": wpolys, "ext_doors": ext_doors,
        "outline": outline,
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
        msg = str(exc)
        if "429" in msg or "RESOURCE_EXHAUSTED" in msg or "quota" in msg.lower():
            why = "the Gemini quota for this API key is used up for now — try again later or check the key's plan"
        elif not msg:
            why = "the AI provider timed out" if isinstance(exc, TimeoutError) else type(exc).__name__
        else:
            why = msg.split("{")[0].strip().rstrip(".") or type(exc).__name__  # drop raw JSON payloads
        return {"used": False, "reason": f"Labelling failed: {why}"[:200]}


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
            # room ids are stable for the same drawing + extra walls: match by id (the merged room's own id
            # first), and only then by the smallest old box containing the centre (L-shaped rooms' boxes
            # contain their neighbours' centres, so "first box that contains it" picks the wrong name)
            by_id = {c.get("id"): c for c in carry if c.get("id") and c.get("name")}
            hit = next((by_id[m] for m in [r["id"], *r["members"]] if m in by_id), None)
            if hit is None:
                cx, cy = r["bbox"][0] + r["bbox"][2] / 2, r["bbox"][1] + r["bbox"][3] / 2
                inside = [c for c in carry if c.get("name") and c["bbox"][0] <= cx <= c["bbox"][0] + c["bbox"][2]
                          and c["bbox"][1] <= cy <= c["bbox"][1] + c["bbox"][3]]
                hit = min(inside, key=lambda c: c["bbox"][2] * c["bbox"][3], default=None)
            if hit:
                name = hit["name"]; src = {"kind": hit.get("kind")}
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
        "notes": ([("No enclosed rooms were found — the drawing may be a sketch, a photo of something other "
                    "than a plan, or very busy. The building is shown as one room: add walls with "
                    "'Add a wall' to split it.")] if geo.get("fallback") else [])
                 + ((ai.get("notes") if ai.get("used") else None) or []),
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
