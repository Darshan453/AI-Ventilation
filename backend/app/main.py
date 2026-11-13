import asyncio
import json
import time
import uuid
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, File, Form, HTTPException, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from . import config, db, orchestrator
from .hub import hub
from .models import ProjectCreate

MIME_EXT = {
    "image/png": ".png", "image/jpeg": ".jpg", "image/jpg": ".jpg",
    "image/webp": ".webp", "image/gif": ".gif",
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


def _save_upload(project_id: str, kind: str, upload: UploadFile, label: str) -> dict:
    mime = (upload.content_type or "").lower()
    if mime not in MIME_EXT:
        raise HTTPException(415, f"Unsupported file type: {mime or 'unknown'}")
    data = upload.file.read()
    if not data:
        raise HTTPException(400, "Empty file")
    if len(data) > config.MAX_PHOTO_BYTES:
        raise HTTPException(413, "File exceeds size limit")
    ext = MIME_EXT[mime]
    name = f"{kind}_{uuid.uuid4().hex[:10]}{ext}"
    rel = Path("projects") / project_id
    (config.STORAGE_DIR / rel).mkdir(parents=True, exist_ok=True)
    (config.STORAGE_DIR / rel / name).write_bytes(data)
    asset = {
        "resourceType": "MediaAsset", "id": db.new_id("ast"), "project_id": project_id,
        "kind": kind, "filename": upload.filename or name,
        "path": (rel / name).as_posix(), "mime": mime, "size": len(data),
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


@app.post("/api/projects/{project_id}/run")
async def start_run(project_id: str):
    project = _project_or_404(project_id)
    assets = db.list_resources("MediaAsset", project_id)
    if not any(a["kind"] == "floorplan" for a in assets):
        raise HTTPException(400, "Upload a floor plan before running the pipeline")
    if orchestrator.is_running(project_id):
        raise HTTPException(409, "A reconstruction is already running")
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
