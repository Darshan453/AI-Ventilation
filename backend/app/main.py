import asyncio
import json
import time
import uuid
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, File, Form, HTTPException, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from . import assets, config, db, orchestrator, vent, video
from .hub import hub
from .models import ProjectCreate, VideoSplitRequest, ZoneAlignRequest

MIME_EXT = {
    "image/png": ".png", "image/jpeg": ".jpg", "image/jpg": ".jpg",
    "image/webp": ".webp", "image/gif": ".gif",
}
MIME_VIDEO_EXT = {
    "video/mp4": ".mp4", "video/quicktime": ".mov",
    "video/webm": ".webm", "video/x-matroska": ".mkv",
}


@asynccontextmanager
async def lifespan(app: FastAPI):
    db.init()
    db.reset_stale_runs()
    yield


app = FastAPI(title="VentTwin — Ventilation Intelligence", version="0.1.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=config.CORS_ORIGINS or ["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)
app.mount("/files", StaticFiles(directory=str(config.STORAGE_DIR)), name="files")


def _project_or_404(project_id: str) -> dict:
    project = db.get_resource(project_id)
    if not project or project.get("resourceType") != "FacilityProject":
        raise HTTPException(404, "Project not found")
    return project


def _asset_out(asset: dict) -> dict:
    return {**asset, "url": f"/files/{asset['path']}"}


def _save_upload(
    project_id: str,
    kind: str,
    upload: UploadFile,
    label: str,
    *,
    mime_map: dict[str, str] | None = None,
    limit: int | None = None,
) -> dict:
    mime_map = mime_map or MIME_EXT
    limit = limit or config.MAX_PHOTO_BYTES
    mime = (upload.content_type or "").lower()
    if mime not in mime_map:
        raise HTTPException(415, f"Unsupported file type: {mime or 'unknown'}")
    ext = mime_map[mime]
    name = f"{kind}_{uuid.uuid4().hex[:10]}{ext}"
    rel = Path("projects") / project_id
    (config.STORAGE_DIR / rel).mkdir(parents=True, exist_ok=True)
    dest = config.STORAGE_DIR / rel / name
    size = 0
    try:
        with dest.open("wb") as fh:
            while chunk := upload.file.read(1 << 20):
                size += len(chunk)
                if size > limit:
                    raise HTTPException(413, "File exceeds size limit")
                fh.write(chunk)
        if size == 0:
            raise HTTPException(400, "Empty file")
    except BaseException:
        dest.unlink(missing_ok=True)
        raise
    asset = {
        "resourceType": "MediaAsset", "id": db.new_id("ast"), "project_id": project_id,
        "kind": kind, "filename": upload.filename or name,
        "path": (rel / name).as_posix(), "mime": mime, "size": size,
        "area_label": label or "Auto", "created_at": time.time(),
    }
    db.put_resource("MediaAsset", asset["id"], asset, project_id)
    db.audit("engineer", f"asset.upload.{kind}", f"{project_id} {asset['filename']}")
    return asset


@app.get("/api/health")
def health():
    from . import llm
    return {
        "status": "ok",
        "gemini": llm.gemini_ready(),
        "openai": llm.openai_ready(),
        "gemini_model": config.GEMINI_MODEL,
        "openai_model": config.OPENAI_MODEL,
        "world_model_provider": config.WORLD_MODEL_PROVIDER,
        "atlas": bool(config.WORLD_LABS_API_KEY),
        "atlas_splats": config.ATLAS_AUTO_SPLATS,
        "zone_splat_budget": config.ATLAS_ZONE_SPLAT_BUDGET,
        "video_frames_per_zone": config.VIDEO_FRAMES_PER_ZONE,
    }


@app.post("/api/projects")
def create_project(body: ProjectCreate):
    pid = db.new_id("prj")
    project = {
        "resourceType": "FacilityProject", "id": pid,
        "name": body.name.strip(), "facility_type": body.facility_type,
        "width_m": body.width_m, "ceiling_m": body.ceiling_m,
        "status": "draft", "created_at": time.time(),
    }
    db.put_resource("FacilityProject", pid, project, pid)
    db.audit("engineer", "project.create", f"{pid} {project['name']}")
    return project


@app.get("/api/projects")
def list_projects():
    out = []
    for project in db.list_resources("FacilityProject"):
        twin = db.get_resource(f"twin-{project['id']}")
        assets = db.list_resources("MediaAsset", project["id"])
        out.append({
            **project,
            "has_twin": bool(twin),
            "stats": (twin or {}).get("stats"),
            "asset_count": len(assets),
        })
    return out


@app.get("/api/projects/{project_id}")
def get_project(project_id: str):
    project = _project_or_404(project_id)
    assets = [_asset_out(a) for a in db.list_resources("MediaAsset", project_id)]
    twin = db.get_resource(f"twin-{project_id}")
    return {
        "project": project,
        "assets": assets,
        "scene": twin,
        "run": db.latest_run(project_id),
    }


@app.delete("/api/projects/{project_id}")
def delete_project(project_id: str):
    _project_or_404(project_id)
    db.delete_project(project_id)
    db.audit("engineer", "project.delete", project_id)
    return {"deleted": project_id}


@app.post("/api/projects/{project_id}/floorplan")
def upload_floorplan(project_id: str, file: UploadFile = File(...)):
    _project_or_404(project_id)
    return _asset_out(_save_upload(project_id, "floorplan", file, "Floor plan"))


@app.post("/api/projects/{project_id}/photos")
def upload_photos(
    project_id: str,
    files: list[UploadFile] = File(...),
    labels: str = Form("[]"),
):
    _project_or_404(project_id)
    try:
        parsed = json.loads(labels)
    except json.JSONDecodeError:
        parsed = []
    if not isinstance(parsed, list):
        parsed = []
    out = []
    for i, upload in enumerate(files):
        label = parsed[i] if i < len(parsed) and isinstance(parsed[i], str) else "Auto"
        out.append(_asset_out(_save_upload(project_id, "photo", upload, label)))
    return out


@app.post("/api/projects/{project_id}/videos")
def upload_video(project_id: str, file: UploadFile = File(...)):
    _project_or_404(project_id)
    asset = _save_upload(
        project_id, "video", file, "Walkthrough video",
        mime_map=MIME_VIDEO_EXT, limit=config.MAX_VIDEO_BYTES,
    )
    path = config.STORAGE_DIR / asset["path"]
    try:
        asset["duration_s"] = round(video.probe_duration(path), 2)
        poster_rel = Path("projects") / project_id / f"poster_{asset['id']}.jpg"
        video.write_poster(path, config.STORAGE_DIR / poster_rel)
        asset["poster_url"] = f"/files/{poster_rel.as_posix()}"
    except video.VideoError as exc:
        asset["duration_s"] = 0
        asset["probe_error"] = str(exc)[:300]
    db.put_resource("MediaAsset", asset["id"], asset, project_id)
    db.audit("engineer", "asset.upload.video", f"{project_id} {asset['filename']}")
    return _asset_out(asset)


@app.post("/api/projects/{project_id}/videos/{asset_id}/zones")
def split_video(project_id: str, asset_id: str, body: VideoSplitRequest):
    """Cut the clip into doorway zones and extract frames for each zone."""
    _project_or_404(project_id)
    asset = db.get_resource(asset_id)
    if not asset or asset.get("project_id") != project_id or asset.get("kind") != "video":
        raise HTTPException(404, "Video not found")
    path = config.STORAGE_DIR / str(asset["path"])
    try:
        duration = float(asset.get("duration_s") or video.probe_duration(path))
    except video.VideoError as exc:
        raise HTTPException(422, str(exc)) from exc
    windows = video.normalize_windows([w.model_dump() for w in body.zones], duration)
    if not windows:
        raise HTTPException(400, "No usable zone windows")

    folder = config.STORAGE_DIR / "projects" / project_id
    for old in db.list_resources("MediaAsset", project_id):
        if old.get("video_id") != asset_id:
            continue
        db.delete_resource(old["id"])
        (config.STORAGE_DIR / str(old["path"])).unlink(missing_ok=True)

    zones = []
    for index, window in enumerate(windows, start=1):
        zone_id = f"z{asset_id[-6:]}{index}"
        try:
            frames = video.extract_zone_frames(
                path, folder, window["start_s"], window["end_s"],
                config.VIDEO_FRAMES_PER_ZONE, f"{zone_id}-f",
            )
        except video.VideoError as exc:
            raise HTTPException(
                422, f"Frame extraction failed for {window['name']}: {exc}"
            ) from exc
        if len(frames) < 2:
            raise HTTPException(
                422, f"{window['name']} yielded {len(frames)} frame(s) — mark longer zones"
            )
        for frame in frames:
            media = {
                "resourceType": "MediaAsset", "id": db.new_id("ast"),
                "project_id": project_id, "kind": "photo", "filename": frame.name,
                "path": frame.relative_to(config.STORAGE_DIR).as_posix(),
                "mime": "image/jpeg", "size": frame.stat().st_size,
                "area_label": window["name"], "zone_id": zone_id,
                "video_id": asset_id, "created_at": time.time(),
            }
            db.put_resource("MediaAsset", media["id"], media, project_id)
        zones.append({**window, "zone_id": zone_id, "frames": len(frames)})

    asset["zones"] = zones
    db.put_resource("MediaAsset", asset_id, asset, project_id)
    db.audit("engineer", "video.split", f"{project_id} {asset_id} zones={len(zones)}")
    return {"asset": _asset_out(asset), "zones": zones, "duration_s": round(duration, 2)}


@app.post("/api/projects/{project_id}/zones/{zone_id}/align")
def align_zone(project_id: str, zone_id: str, body: ZoneAlignRequest):
    """Pin one zone splat onto the floor plan (similarity transform)."""
    _project_or_404(project_id)
    twin = db.get_resource(f"twin-{project_id}")
    if not twin:
        raise HTTPException(404, "No reconstructed twin yet")
    meta = twin.get("meta") or {}
    world = meta.get("world_model") or {}
    zones = world.get("zones") or []
    zone = next((z for z in zones if z.get("id") == zone_id), None)
    if not zone:
        raise HTTPException(404, "Zone not found on this twin")
    zone["align"] = {**body.model_dump(), "saved_at": time.time()}
    world["zones"] = zones
    meta["world_model"] = world
    twin["meta"] = meta
    db.put_resource("DigitalTwin", f"twin-{project_id}", twin, project_id)
    db.audit("engineer", "zone.align", f"{project_id} {zone_id} scale={body.scale:.3f}")
    return zone


@app.post("/api/projects/{project_id}/run")
async def start_run(project_id: str):
    project = _project_or_404(project_id)
    assets = db.list_resources("MediaAsset", project_id)
    if not any(a["kind"] == "floorplan" for a in assets):
        raise HTTPException(400, "Upload a floor plan before running the pipeline")
    if orchestrator.is_running(project_id):
        raise HTTPException(409, "A reconstruction is already running")
    twin = db.get_resource(f"twin-{project_id}") or {}
    if "vector" in str((twin.get("meta") or {}).get("source", "")):
        raise HTTPException(
            409,
            "This twin was traced from the CAD plan; a photo run would replace it. "
            "Create a new project to reconstruct from photos.",
        )
    run = db.create_run(project_id)
    project.update({"status": "running"})
    db.put_resource("FacilityProject", project_id, project, project_id)
    db.audit("engineer", "pipeline.run", f"{project_id} run={run['id']}")
    asyncio.get_running_loop().create_task(orchestrator.run_pipeline(project, run["id"]))
    return run


@app.get("/api/projects/{project_id}/scene")
def get_scene(project_id: str):
    _project_or_404(project_id)
    twin = db.get_resource(f"twin-{project_id}")
    if not twin:
        raise HTTPException(404, "No reconstructed twin yet")
    return twin


@app.get("/api/assets")
def asset_library(project_id: str | None = None):
    """The machine library behind every twin, with placements counted per plant."""
    rows = db.list_assets()
    counts: dict[str, dict] = {}
    if project_id:
        _project_or_404(project_id)
        twin = db.get_resource(f"twin-{project_id}") or {}
        for o in twin.get("objects", []):
            c = counts.setdefault(o.get("category", "machine"), {"units": 0, "drawn": 0, "label": 0})
            c["units"] += 1
            c["drawn" if o.get("fit") == "drawn" else "label"] += 1
    return {
        "assets": [
            {**r, "units": counts.get(r["id"], {}).get("units", 0),
             "drawn": counts.get(r["id"], {}).get("drawn", 0),
             "label": counts.get(r["id"], {}).get("label", 0)}
            for r in rows
        ],
        "source": assets.SOURCE,
        "license": assets.LICENSE,
        "total": sum(c["units"] for c in counts.values()),
    }


@app.get("/api/projects/{project_id}/vent")
def get_vent_report(project_id: str):
    """Modelled baseline vs. proposed-extraction report for the pilot area."""
    _project_or_404(project_id)
    data = vent.report(project_id)
    if not data:
        raise HTTPException(404, "No reconstructed twin yet")
    return data


@app.get("/api/projects/{project_id}/events")
def get_events(project_id: str, after: int = 0):
    _project_or_404(project_id)
    return db.list_events(project_id, after_id=after)


@app.websocket("/ws/projects/{project_id}")
async def project_stream(ws: WebSocket, project_id: str):
    if not db.get_resource(project_id):
        await ws.close(code=4404)
        return
    await hub.connect(project_id, ws)
    try:
        while True:
            await ws.receive_text()
    except WebSocketDisconnect:
        pass
    finally:
        await hub.disconnect(project_id, ws)


# --------------------------------------------------------------------------- plan → rooms (vision + GenAI)

MAX_PLAN_BYTES = 25 * 1024 * 1024


@app.post("/api/plan/extract")
async def extract_plan(file: UploadFile = File(...), options: str = Form("{}")):
    """Floor plan (PDF/PNG/JPG) → rooms, doors, equipment. OpenCV finds the geometry; Gemini only labels
    the numbered marks and groups rooms that heavy machinery outlines split. Nothing is stored."""
    from . import plan_extract

    data = await file.read()
    if not data:
        raise HTTPException(400, "Empty file")
    if len(data) > MAX_PLAN_BYTES:
        raise HTTPException(413, "Plan too large (25 MB max)")
    try:
        opt = json.loads(options or "{}")
    except json.JSONDecodeError:
        opt = {}
    try:
        return await plan_extract.analyze(
            data, file.filename or "plan",
            extra_walls=opt.get("extra_walls"), merges=opt.get("merges"),
            use_ai=bool(opt.get("use_ai", True)), carry=opt.get("carry"),
        )
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
