"""Layer 3: agent orchestration.

Six domain teams run concurrently with asyncio.gather (Gemini Vision), then the
Consensus Synthesis Engine (OpenAI) merges everything into one scene graph.
"""

import asyncio
import time

from . import config, db, llm, scene, vision, world_model
from .hub import hub
from .prompts import TEAMS

RUNNING: set[str] = set()


def is_running(project_id: str) -> bool:
    return project_id in RUNNING


async def _emit(project_id: str, run_id: str, etype: str, data: dict) -> None:
    await hub.emit(project_id, run_id, etype, data)


def _read(path: str) -> bytes:
    return (config.STORAGE_DIR / path).read_bytes()


async def _run_team(team: dict, ctx: dict, project_id: str, run_id: str):
    await _emit(project_id, run_id, "team", {"id": team["id"], "name": team["name"], "status": "running"})
    try:
        if llm.gemini_ready():
            findings = await llm.with_retry(lambda: vision.run_team(team, ctx))
        else:
            findings = vision.mock_team(team["id"])
        await _emit(project_id, run_id, "team", {
            "id": team["id"], "name": team["name"], "status": "completed",
            "summary": findings.summary, "confidence": findings.confidence,
            "object_count": len(findings.objects), "notes": findings.notes[:4],
            "labels": [o.label for o in findings.objects][:8],
        })
        return findings
    except Exception as exc:  # noqa: BLE001
        await _emit(project_id, run_id, "team", {
            "id": team["id"], "name": team["name"], "status": "failed",
            "summary": f"Team failed: {exc}",
        })
        return vision.TeamFindings(team=team["id"], summary="Team failed.", confidence=0.0)


async def run_pipeline(project: dict, run_id: str) -> None:
    pid = project["id"]
    RUNNING.add(pid)
    try:
        assets = db.list_resources("MediaAsset", pid)
        floorplan = next((a for a in assets if a["kind"] == "floorplan"), None)
        photos = [a for a in assets if a["kind"] == "photo"]
        if not floorplan:
            raise RuntimeError("No floor plan uploaded for this project.")

        # ---- Stage 1: survey --------------------------------------------------
        await _emit(pid, run_id, "stage", {"stage": "floorplan", "status": "running",
                                           "message": "Parsing floor plan with Gemini Vision"})
        fp, source = await vision.analyze_floorplan(_read(floorplan["path"]), floorplan["mime"])
        survey = scene.scale_survey(fp, project["width_m"], project["ceiling_m"])
        await _emit(pid, run_id, "stage", {
            "stage": "floorplan", "status": "completed",
            "message": f"{len(fp.walls)} walls, {len(fp.zones)} zones, ceiling {survey['ceiling']:.1f} m",
            "source": source, "zones": [z.name for z in survey["zones"]],
            "ceiling": survey["ceiling"],
        })
        if source == "mock":
            await _emit(pid, run_id, "warning", {
                "message": "Gemini key not configured or unreadable plan — using demo survey.",
            })

        # ---- Stage 2: six agent teams in parallel -----------------------------
        await _emit(pid, run_id, "stage", {"stage": "teams", "status": "running",
                                           "message": "Dispatching six domain agent teams"})
        ctx = {
            "zone_names": [z.name for z in survey["zones"]],
            "facility_type": project["facility_type"],
            "width_m": round(survey["width"], 1),
            "ceiling_m": round(survey["ceiling"], 1),
            "floorplan_mime": floorplan["mime"],
            "floorplan_bytes": _read(floorplan["path"]),
            "photos": [(p.get("area_label") or "Auto", p["mime"], _read(p["path"])) for p in photos[:8]],
        }
        results = await asyncio.gather(
            *[_run_team(t, ctx, pid, run_id) for t in TEAMS],
            return_exceptions=False,
        )
        findings = [f for f in results if f.confidence > 0]
        await _emit(pid, run_id, "stage", {
            "stage": "teams", "status": "completed",
            "message": f"{len(findings)}/{len(TEAMS)} teams reported",
        })

        # ---- Stage 3: consensus synthesis -------------------------------------
        await _emit(pid, run_id, "stage", {"stage": "cse", "status": "running",
                                           "message": "Merging findings into the digital twin"})
        graph, synthesis, warnings = await scene.synthesize(project, fp, findings, survey)
        for w in warnings:
            await _emit(pid, run_id, "warning", {"message": w})
        graph.meta.update({
            "facility": project["name"],
            "facility_type": project["facility_type"],
            "vision_model": config.GEMINI_MODEL if llm.gemini_ready() else "mock",
            "cse_model": config.OPENAI_MODEL if llm.openai_ready() else "deterministic",
            "photo_count": len(photos),
            "updated_at": time.time(),
        })
        # ---- Stage 4: world model (Atlas splat / procedural) -------------------
        provider = world_model.get_provider()
        await _emit(pid, run_id, "stage", {"stage": "world", "status": "running",
                                           "message": f"World model: {provider.provider}"})

        async def world_progress(message: str, extra: dict | None = None) -> None:
            await _emit(pid, run_id, "stage", {
                "stage": "world", "status": "running", "message": message,
                **(extra or {}),
            })

        try:
            wm = await provider.build(project, photos, on_stage=world_progress)
            graph.meta["world_model"] = wm
            if wm.get("splat_url"):
                graph.spawn.position = wm["spawn"]["position"]
                graph.spawn.yaw = wm["spawn"]["yaw"]
                graph.meta["walk_bounds"] = wm["bounds"]
                if wm.get("track"):
                    graph.meta["walk_track"] = wm["track"]
                    graph.meta["walk_radius"] = wm.get("walk_radius", 1.0)
            await _emit(pid, run_id, "stage", {
                "stage": "world", "status": "completed",
                "message": (
                    f"Splat ready — {wm.get('splat_bytes', 0) / 1e6:.1f} MB"
                    if wm.get("splat_url")
                    else f"{wm.get('frames', 0)} posed frames — splat step gated"
                ),
                "provider": wm.get("provider"),
                "splat": bool(wm.get("splat_url")),
            })
        except Exception as exc:  # noqa: BLE001
            graph.meta["world_model"] = {
                "provider": "procedural",
                "attempted": provider.provider,
                "note": "World model unavailable — procedural geometry used.",
                "error": str(exc)[:500],
            }
            await _emit(pid, run_id, "warning", {"message": f"World model fallback: {exc}"})
            await _emit(pid, run_id, "stage", {
                "stage": "world", "status": "failed",
                "message": "Falling back to procedural twin",
            })
        twin = {"resourceType": "DigitalTwin", "id": f"twin-{pid}",
                "project_id": pid, **graph.model_dump()}
        db.put_resource("DigitalTwin", f"twin-{pid}", twin, pid)

        project.update({"status": "ready", "updated_at": time.time()})
        db.put_resource("FacilityProject", pid, project, pid)
        db.finish_run(run_id, "completed", source=synthesis)
        db.audit("pipeline", "twin.build", f"{pid} synthesis={synthesis}")

        await _emit(pid, run_id, "stage", {"stage": "cse", "status": "completed",
                                           "message": "Scene graph committed"})
        await _emit(pid, run_id, "scene", {
            "scene": graph.model_dump(), "stats": graph.stats.model_dump(),
            "synthesis": synthesis,
        })
    except Exception as exc:  # noqa: BLE001
        db.finish_run(run_id, "failed", error=str(exc))
        project.update({"status": "error"})
        db.put_resource("FacilityProject", pid, project, pid)
        await _emit(pid, run_id, "error", {"message": str(exc)})
    finally:
        RUNNING.discard(pid)
