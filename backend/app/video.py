"""Video walkthrough ingest.

A phone clip is cut at the doorways the operator marked, every cut becomes a
zone, and each zone yields a fixed number of frames. Atlas then reconstructs
each zone independently, so a whole-floor walk becomes several room-scale
splats pinned onto one floor plan.
"""

from __future__ import annotations

import math
import re
import shutil
import subprocess
from pathlib import Path

from . import config

_DURATION = re.compile(r"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)")


class VideoError(RuntimeError):
    pass


def ffmpeg_exe() -> str:
    try:
        import imageio_ffmpeg

        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:  # noqa: BLE001
        exe = shutil.which("ffmpeg")
        if exe:
            return exe
        raise VideoError("ffmpeg is not available on this machine") from None


def _run(args: list[str], timeout: float = 900) -> None:
    proc = subprocess.run(
        [ffmpeg_exe(), "-hide_banner", "-loglevel", "error", *args],
        capture_output=True,
        text=True,
        timeout=timeout,
    )
    if proc.returncode != 0:
        detail = (proc.stderr or proc.stdout or "ffmpeg failed").strip()
        raise VideoError(detail[:400])


def probe_duration(path: Path) -> float:
    proc = subprocess.run(
        [ffmpeg_exe(), "-hide_banner", "-i", str(path)],
        capture_output=True,
        text=True,
        timeout=120,
    )
    match = _DURATION.search(proc.stderr or "")
    if not match:
        raise VideoError("Could not read the video duration")
    hours, minutes, seconds = match.groups()
    return int(hours) * 3600 + int(minutes) * 60 + float(seconds)


def write_poster(path: Path, dest: Path, at: float = 1.0) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    _run(
        [
            "-ss", f"{max(0.0, at):.2f}",
            "-i", str(path),
            "-frames:v", "1",
            "-vf", "scale='min(1280,iw)':-2",
            "-q:v", "3",
            str(dest),
        ],
        timeout=180,
    )


def extract_zone_frames(
    path: Path,
    out_dir: Path,
    start: float,
    end: float,
    count: int,
    prefix: str,
) -> list[Path]:
    span = max(0.4, end - start)
    fps = max(0.2, min(6.0, count / span))
    out_dir.mkdir(parents=True, exist_ok=True)
    pattern = out_dir / f"{prefix}_%02d.jpg"
    _run(
        [
            "-ss", f"{start:.2f}",
            "-t", f"{span:.2f}",
            "-i", str(path),
            "-vf", f"fps={fps:.4f},scale='min(1280,iw)':-2",
            "-frames:v", str(count),
            "-q:v", "3",
            str(pattern),
        ]
    )
    return sorted(out_dir.glob(f"{prefix}_*.jpg"))


def normalize_windows(
    windows: list[dict], duration: float
) -> list[dict]:
    """Clamp marked zones to the clip and subdivide anything over the cap."""
    max_span = max(5.0, config.VIDEO_MAX_SECONDS_PER_ZONE)
    out: list[dict] = []
    for i, window in enumerate(windows):
        start = max(0.0, float(window.get("start_s", 0.0)))
        end = min(duration, float(window.get("end_s", duration)))
        if end - start < 0.4:
            continue
        name = str(window.get("name") or f"Zone {i + 1}").strip()[:60] or f"Zone {i + 1}"
        parts = max(1, math.ceil((end - start) / max_span))
        step = (end - start) / parts
        for j in range(parts):
            out.append(
                {
                    "name": name if parts == 1 else f"{name} ({j + 1})",
                    "start_s": round(start + step * j, 2),
                    "end_s": round(start + step * (j + 1), 2),
                }
            )
    return out
