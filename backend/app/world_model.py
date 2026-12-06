"""World Labs Atlas reconstruction adapter.

Chain: upload photos as Atlas assets -> images2PosedRGBD (cameras + depth) ->
optional atlasGenerate -> posedImages2Splats (metric Gaussian splat, SPZ).

The splat job costs credits, so it stays behind ATLAS_AUTO_SPLATS. The pose
stage alone is enough to validate framing, spawn and walking bounds.
"""

from __future__ import annotations

import asyncio
import base64
import json
import math
import mimetypes
import time
from pathlib import Path
from typing import Any, Awaitable, Callable

import httpx

from . import config

ProgressFn = Callable[[str, dict[str, Any] | None], Awaitable[None]]

BASE64_LIMIT = 9 * 1024 * 1024
IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp"}


class WorldModelUnavailable(RuntimeError):
    pass


def _unwrap_asset(body: dict[str, Any]) -> dict[str, Any]:
    asset = body.get("asset")
    return asset if isinstance(asset, dict) else body


def _jpeg_size(path: Path) -> tuple[int, int] | None:
    """Read width/height from a JPEG header without pulling in Pillow."""
    try:
        with path.open("rb") as fh:
            if fh.read(2) != b"\xff\xd8":
                return None
            while True:
                byte = fh.read(1)
                while byte and byte != b"\xff":
                    byte = fh.read(1)
                if not byte:
                    return None
                marker = fh.read(1)
                while marker == b"\xff":
                    marker = fh.read(1)
                if not marker:
                    return None
                code = marker[0]
                if code in (0xD8, 0xD9):
                    continue
                length = int.from_bytes(fh.read(2), "big")
                if length < 2:
                    return None
                if code in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF):
                    fh.read(1)
                    height = int.from_bytes(fh.read(2), "big")
                    width = int.from_bytes(fh.read(2), "big")
                    return (width, height) if width and height else None
                fh.seek(length - 2, 1)
    except OSError:
        return None


def _target_resolution(first_frame: Path) -> tuple[int, int]:
    target = config.ATLAS_TARGET_RESOLUTION
    size = _jpeg_size(first_frame)
    if size and size[1] > size[0] and target == (1280, 720):
        return (720, 1280)
    return target


def _splat_entries(refined: Any) -> list[dict[str, Any]]:
    if isinstance(refined, dict):
        out = []
        for key, value in refined.items():
            if not isinstance(value, dict):
                continue
            entry = dict(value)
            try:
                entry["_count"] = int(key)
            except (TypeError, ValueError):
                entry["_count"] = 0
            out.append(entry)
        return out
    if isinstance(refined, list):
        return [e for e in refined if isinstance(e, dict)]
    return []


def _rotate(q: list[float], v: list[float]) -> list[float]:
    x, y, z, w = q
    vx, vy, vz = v
    tx = 2 * (y * vz - z * vy)
    ty = 2 * (z * vx - x * vz)
    tz = 2 * (x * vy - y * vx)
    return [
        vx + w * tx + (y * tz - z * ty),
        vy + w * ty + (z * tx - x * tz),
        vz + w * tz + (x * ty - y * tx),
    ]


def _camera_pose(frame: dict[str, Any]) -> tuple[list[float], float] | None:
    cam = frame.get("camera") or {}
    ext = cam.get("extrinsics") or {}
    pos = ext.get("position")
    quat = ext.get("quaternion")
    if not (isinstance(pos, list) and len(pos) == 3):
        return None
    position = [float(pos[0]), float(pos[1]), float(pos[2])]
    yaw = 0.0
    if isinstance(quat, list) and len(quat) == 4:
        q = [float(v) for v in quat]
        rdf = str(ext.get("coordinateSystem") or "rub").lower() == "rdf"
        forward = _rotate(q, [0.0, 0.0, 1.0] if rdf else [0.0, 0.0, -1.0])
        if rdf:
            forward = [forward[0], -forward[1], -forward[2]]
            position = [position[0], -position[1], -position[2]]
        yaw = math.atan2(-forward[0], -forward[2])
        if math.hypot(forward[0], forward[2]) < 0.1:
            yaw = 0.0
    return position, yaw


def _error_text(body: dict[str, Any]) -> str:
    err = body.get("error")
    if isinstance(err, dict):
        return str(err.get("message") or err.get("code") or err)
    if err:
        return str(err)
    return "unknown Atlas error"


class AtlasWorldModel:
    provider = "atlas"

    def __init__(self) -> None:
        self.base = config.ATLAS_API_BASE
        self.key = config.WORLD_LABS_API_KEY

    def _headers(self, idempotency: str | None = None) -> dict[str, str]:
        headers = {"WLT-Api-Key": self.key, "Content-Type": "application/json"}
        if idempotency:
            headers["Idempotency-Key"] = idempotency
        return headers

    async def _call(
        self,
        client: httpx.AsyncClient,
        method: str,
        path: str,
        body: dict[str, Any] | None = None,
        idempotency: str | None = None,
        timeout: float = 180,
    ) -> dict[str, Any]:
        resp = await client.request(
            method,
            f"{self.base}{path}",
            headers=self._headers(idempotency),
            json=body,
            timeout=timeout,
        )
        if resp.status_code >= 400:
            raise WorldModelUnavailable(
                f"Atlas {method} {path} -> {resp.status_code}: {resp.text[:600]}"
            )
        if not resp.content:
            return {}
        return resp.json()

    async def _create_asset(
        self, client: httpx.AsyncClient, path: Path, display_name: str, mime: str
    ) -> str:
        data = path.read_bytes()
        if not data:
            raise WorldModelUnavailable(f"Empty image: {path.name}")
        if len(data) <= BASE64_LIMIT:
            body = await self._call(
                client,
                "POST",
                "/assets",
                {"asset": {"displayName": display_name, "base64": base64.b64encode(data).decode()}},
            )
            asset = _unwrap_asset(body)
            if not asset.get("id"):
                raise WorldModelUnavailable(f"Atlas did not return an asset id: {body}")
            return str(asset["id"])

        body = await self._call(
            client, "POST", "/assets", {"asset": {"displayName": display_name}}
        )
        asset = _unwrap_asset(body)
        asset_id = str(asset.get("id") or "")
        if not asset_id:
            raise WorldModelUnavailable(f"Atlas did not return an asset id: {body}")
        upload = await self._call(
            client,
            "POST",
            f"/assets/{asset_id}:createUploadUrl",
            {"contentType": mime, "contentLength": len(data)},
        )
        upload_url = str(upload.get("uploadUrl") or upload.get("url") or "")
        if not upload_url:
            raise WorldModelUnavailable(f"Atlas did not return an upload URL: {upload}")
        method = str(upload.get("method") or "PUT").upper()
        headers = {
            str(k): str(v) for k, v in (upload.get("headers") or {}).items()
        }
        put = await client.request(method, upload_url, content=data, headers=headers, timeout=600)
        if put.status_code >= 400:
            raise WorldModelUnavailable(
                f"Atlas upload -> {put.status_code}: {put.text[:400]}"
            )
        await self._call(client, "POST", f"/assets/{asset_id}:completeUpload", {})
        return asset_id

    async def _wait(
        self,
        client: httpx.AsyncClient,
        operation_id: str,
        timeout_s: float,
        progress: ProgressFn,
        label: str,
    ) -> dict[str, Any]:
        started = time.monotonic()
        delay = 4.0
        last_state = ""
        while True:
            body = await self._call(client, "GET", f"/operations/{operation_id}")
            if body.get("done"):
                if body.get("error"):
                    raise WorldModelUnavailable(f"{label} failed: {_error_text(body)}")
                return body.get("response") or {}
            state = str((body.get("metadata") or {}).get("state") or "")
            elapsed = int(time.monotonic() - started)
            if state != last_state:
                last_state = state
                await progress(f"{label}: {state or 'running'} ({elapsed}s)", {"state": state})
            if elapsed > timeout_s:
                raise WorldModelUnavailable(f"{label} timed out after {elapsed}s")
            await asyncio.sleep(delay)
            delay = min(delay * 1.25, 15.0)

    async def _download(
        self, client: httpx.AsyncClient, asset_id: str, url: str, dest: Path
    ) -> int:
        candidates = [url] if url else []
        if asset_id:
            try:
                body = await self._call(client, "POST", f"/assets/{asset_id}:createReadUrl", {})
                signed = body.get("url") or body.get("readUrl")
                if signed:
                    candidates.append(str(signed))
            except WorldModelUnavailable:
                pass
        last_error = ""
        for candidate in candidates:
            try:
                resp = await client.get(candidate, timeout=600)
                if resp.status_code < 400 and len(resp.content) > 1000:
                    dest.write_bytes(resp.content)
                    return len(resp.content)
                last_error = f"{resp.status_code} ({len(resp.content)} bytes)"
            except httpx.HTTPError as exc:
                last_error = str(exc)
        raise WorldModelUnavailable(f"Could not download splat: {last_error or 'no URL'}")

    async def build(
        self,
        project: dict[str, Any],
        photos: list[dict[str, Any]],
        on_stage: ProgressFn | None = None,
        *,
        key: str | None = None,
        allow_splat: bool | None = None,
    ) -> dict[str, Any]:
        if not self.key:
            raise WorldModelUnavailable("WORLD_LABS_API_KEY is not configured")
        splat_allowed = config.ATLAS_AUTO_SPLATS if allow_splat is None else allow_splat
        frames = [p for p in photos if Path(str(p.get("path", ""))).suffix.lower() in IMAGE_EXTS]
        if len(frames) < 2:
            raise WorldModelUnavailable(
                "Atlas needs at least 2 walkthrough photos for pose reconstruction"
            )
        frames = frames[: config.ATLAS_MAX_FRAMES]

        async def progress(message: str, extra: dict[str, Any] | None = None) -> None:
            if on_stage:
                await on_stage(message, extra)

        project_id = str(project["id"])
        stem = f"{project_id}-{key}" if key else project_id
        operations: dict[str, str] = {}
        started = time.monotonic()

        async with httpx.AsyncClient(timeout=httpx.Timeout(180, connect=30)) as client:
            await progress(f"Uploading {len(frames)} photos to Atlas")
            asset_ids: list[str] = []
            for i, photo in enumerate(frames, start=1):
                path = config.STORAGE_DIR / str(photo["path"])
                if not path.exists():
                    raise WorldModelUnavailable(f"Missing uploaded photo: {photo['path']}")
                ext = path.suffix.lower() or ".jpg"
                mime = str(photo.get("mime") or mimetypes.guess_type(path.name)[0] or "image/jpeg")
                asset_id = await self._create_asset(
                    client, path, f"walkthrough_{i:02d}{ext}", mime
                )
                asset_ids.append(asset_id)
            await progress(f"Uploaded {len(asset_ids)} photos", {"assets": len(asset_ids)})

            await progress("Estimating cameras and depth (images2PosedRGBD)")
            target_resolution = _target_resolution(
                config.STORAGE_DIR / str(frames[0]["path"])
            )
            pose_op = await self._call(
                client,
                "POST",
                "/tasks:images2PosedRGBD",
                {
                    "frames": [{"imageAsset": {"assetId": aid}} for aid in asset_ids],
                    "targetResolution": list(target_resolution),
                    "refinePoses": config.ATLAS_REFINE_POSES,
                    "canonicalizeToFirstFrame": False,
                },
                idempotency=f"pose-{stem}-{int(started)}",
                timeout=300,
            )
            pose_op_id = str(pose_op.get("id") or "")
            if not pose_op_id:
                raise WorldModelUnavailable(f"Atlas did not return an operation id: {pose_op}")
            operations["images2PosedRGBD"] = pose_op_id
            await progress("Camera solve submitted", {"operation": pose_op_id})
            pose = await self._wait(
                client, pose_op_id, config.ATLAS_POSE_TIMEOUT_S, progress, "Camera solve"
            )
            posed_frames = pose.get("frames") or []
            if not posed_frames:
                raise WorldModelUnavailable("Atlas returned no posed frames")

            poses = [p for p in (_camera_pose(f) for f in posed_frames) if p]
            positions = [p[0] for p in poses]
            capture_span = 0.0
            if positions:
                xs = [p[0] for p in positions]
                zs = [p[2] for p in positions]
                capture_span = round(max(max(xs) - min(xs), max(zs) - min(zs)), 2)
                # A splat only exists where the photos looked. Keep the walk
                # envelope hugging the camera track (with a small margin) so
                # players cannot walk out into empty reconstruction.
                pad = 1.5
                bounds = {
                    "minX": round(min(xs) - pad, 2),
                    "maxX": round(max(xs) + pad, 2),
                    "minZ": round(min(zs) - pad, 2),
                    "maxZ": round(max(zs) + pad, 2),
                }
            else:
                bounds = {"minX": -25.0, "maxX": 25.0, "minZ": -25.0, "maxZ": 25.0}

            if poses:
                spawn = {"position": poses[0][0], "yaw": poses[0][1]}
                # The opening frame often looks sideways at shelving. When the
                # walk is long, face down it instead so the twin opens on the
                # space you can actually explore.
                if len(positions) >= 2:
                    far = max(
                        positions[1:],
                        key=lambda p: math.hypot(
                            p[0] - positions[0][0], p[2] - positions[0][2]
                        ),
                    )
                    dx = far[0] - positions[0][0]
                    dz = far[2] - positions[0][2]
                    if math.hypot(dx, dz) >= 3.0:
                        aim = math.atan2(-dx, -dz)
                        turn = (aim - spawn["yaw"] + math.pi) % (2 * math.pi) - math.pi
                        if abs(turn) > math.radians(20):
                            spawn["yaw"] = aim
            else:
                spawn = {"position": [0.0, 1.65, 0.0], "yaw": 0.0}

            # A splat only exists where a camera actually went. The AABB above
            # lets a straight walk leave a curved track, so also publish the
            # track itself for the viewer to clamp against.
            track = [
                [round(p[0], 2), round(p[2], 2)]
                for p in positions
            ]
            result: dict[str, Any] = {
                "provider": self.provider,
                "status": "posed",
                "frames": len(posed_frames),
                "spawn": spawn,
                "bounds": bounds,
                "track": track,
                "walk_radius": 1.0,
                "capture_span_m": capture_span,
                "operations": operations,
                "elapsed_s": round(time.monotonic() - started, 1),
            }
            await progress(
                f"Camera solve complete — {len(posed_frames)} posed frames",
                {"frames": len(posed_frames)},
            )
            if positions and capture_span < 4.0:
                await progress(
                    f"Photos are clustered within {capture_span:.1f} m — the walkable "
                    "area will hug that track. Photograph from separate parts of the "
                    "floor for a room-scale twin."
                )

            result["key"] = key
            result["allow_splat"] = splat_allowed
            if not splat_allowed:
                result["note"] = (
                    "Pose stage complete. Splat reconstruction is gated "
                    "(ATLAS_AUTO_SPLATS=false or zone budget exhausted)."
                )
                return result

            await progress(
                "Submitting splat reconstruction (draft pass, 2M splats)"
                if not config.ATLAS_SPLAT_REFINE
                else "Submitting refined splat reconstruction (5,000 credits, 15-25 min)",
                {"refine": config.ATLAS_SPLAT_REFINE},
            )
            posed_payload = []
            for frame in posed_frames:
                entry = {
                    "imageAsset": frame.get("imageAsset"),
                    "camera": frame.get("camera"),
                    "depth": frame.get("depth"),
                }
                if frame.get("maskAsset"):
                    entry["maskAsset"] = frame["maskAsset"]
                posed_payload.append(entry)
            splat_op = await self._call(
                client,
                "POST",
                "/tasks:posedImages2Splats",
                {
                    "posedFrames": posed_payload,
                    "prompt": (
                        f"{project.get('name', 'Industrial facility')} — "
                        f"{project.get('facility_type', 'factory')} interior"
                    ),
                    "enhancePrompt": True,
                    "refine": config.ATLAS_SPLAT_REFINE,
                },
                idempotency=f"splats-{stem}-{int(started)}",
                timeout=300,
            )
            splat_op_id = str(splat_op.get("id") or "")
            if not splat_op_id:
                raise WorldModelUnavailable(
                    f"Atlas did not return a splat operation id: {splat_op}"
                )
            operations["posedImages2Splats"] = splat_op_id
            await progress("Splat job submitted", {"operation": splat_op_id})
            splat = await self._wait(
                client, splat_op_id, config.ATLAS_SPLAT_TIMEOUT_S, progress, "Splat reconstruction"
            )
            entries = _splat_entries(splat.get("refinedSplats"))
            draft = splat.get("draftSplat")
            if not entries and isinstance(draft, dict):
                entries = [{**draft, "_count": 2_000_000}]
            if not entries:
                raise WorldModelUnavailable("Atlas returned no splats")
            entry = max(entries, key=lambda e: int(e.get("_count") or 0))
            asset_id = str(entry.get("assetId") or "")
            url = str(entry.get("url") or "")
            dest = config.WORLDS_DIR / f"{stem}.spz"
            size = await self._download(client, asset_id, url, dest)
            result.update(
                {
                    "status": "ready",
                    "splat_url": f"/files/worlds/{dest.name}",
                    "splat_asset_id": asset_id,
                    "splat_count": entry.get("_count") or None,
                    "splat_bytes": size,
                    "elapsed_s": round(time.monotonic() - started, 1),
                }
            )
            meta_path = config.WORLDS_DIR / f"{stem}.json"
            meta_path.write_text(
                json.dumps(
                    {
                        "project_id": project_id,
                        "frames": len(posed_frames),
                        "camera_positions": positions,
                        "bounds": bounds,
                        "operations": operations,
                        "splat_asset_id": asset_id,
                        "splat_bytes": size,
                        "created_at": time.time(),
                    },
                    indent=2,
                )
            )
            await progress("Splat reconstruction ready", {"bytes": size})
            return result


class ProceduralWorldModel:
    provider = "procedural"

    async def build(
        self,
        project: dict[str, Any],
        photos: list[dict[str, Any]],
        on_stage: ProgressFn | None = None,
        *,
        key: str | None = None,
        allow_splat: bool | None = None,
    ) -> dict[str, Any]:
        if on_stage:
            await on_stage("Building procedural twin from the fused scene graph", None)
        return {
            "provider": self.provider,
            "status": "ready",
            "note": "Procedural geometry from the reconstructed scene graph.",
            "photo_count": len(photos),
            "key": key,
            "allow_splat": False,
        }


def get_provider() -> AtlasWorldModel | ProceduralWorldModel:
    if config.WORLD_MODEL_PROVIDER in {"atlas", "marble"}:
        return AtlasWorldModel()
    return ProceduralWorldModel()
