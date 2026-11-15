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
        sem = asyncio.Semaphore(2)  # free-tier Gemini quotas dislike six at once

        async def _guarded(team: dict):
            async with sem:
                return await _run_team(team, ctx, pid, run_id)

        results = await asyncio.gather(
            *[_guarded(t) for t in TEAMS],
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
            # A video walkthrough arrives pre-split into doorway zones. Each
            # zone is reconstructed in its own coordinate frame, then pinned
            # onto the floor plan in the viewer.
            zone_photos: dict[str, list[dict]] = {}
            zone_names: dict[str, str] = {}
            for photo in photos:
                zid = photo.get("zone_id")
                if not zid:
                    continue
                zone_photos.setdefault(zid, []).append(photo)
                zone_names.setdefault(zid, photo.get("area_label") or "Zone")

            previous = db.get_resource(f"twin-{pid}") or {}
            previous_zones = ((previous.get("meta") or {}).get("world_model") or {}).get("zones") or []
            previous_align = {
                z.get("id"): z.get("align") for z in previous_zones if z.get("align")
            }

            if zone_photos:
                budget = config.ATLAS_ZONE_SPLAT_BUDGET if provider.provider == "atlas" else 0
                zones_out: list[dict] = []
                for index, (zid, frames) in enumerate(zone_photos.items(), start=1):
                    name = zone_names[zid]
                    await _emit(pid, run_id, "stage", {
                        "stage": "world", "status": "running",
                        "message": f"Zone {index}/{len(zone_photos)} · {name} · {len(frames)} frames",
                    })

                    async def zone_progress(message: str, extra: dict | None = None) -> None:
                        await world_progress(f"{name}: {message}", extra)

                    try:
                        solved = await provider.build(
                            project, frames, on_stage=zone_progress,
                            key=zid, allow_splat=budget > 0,
                        )
                    except Exception as exc:  # noqa: BLE001
                        zones_out.append({
                            "id": zid, "name": name, "photo_count": len(frames),
                            "error": str(exc)[:300],
                        })
                        continue
                    if budget > 0:
                        budget -= 1
                    zones_out.append({
                        "id": zid, "name": name, "photo_count": len(frames),
                        "splat_url": solved.get("splat_url"),
                        "spawn": solved.get("spawn"),
                        "track": solved.get("track"),
                        "bounds": solved.get("bounds"),
                        "walk_radius": solved.get("walk_radius", 1.0),
                        "frames": solved.get("frames"),
                        "align": previous_align.get(zid),
                        "gated": not solved.get("allow_splat", False),
                        "note": solved.get("note"),
                    })

                with_splat = next((z for z in zones_out if z.get("splat_url")), None)
                wm = {
                    "provider": provider.provider,
                    "status": "ready",
                    "zones": zones_out,
                    "portals": scene.zone_portals(graph.zones, graph.walls),
                    "splat_url": (with_splat or {}).get("splat_url"),
                    "gated_zones": sum(1 for z in zones_out if z.get("gated")),
                    "note": (
                        "Zone splats are gated — set ATLAS_ZONE_SPLAT_BUDGET to allow "
                        "spending ~500 credits per zone."
                        if any(z.get("gated") for z in zones_out)
                        else None
                    ),
                }
                graph.meta["world_model"] = wm
                if with_splat:
                    graph.spawn.position = with_splat["spawn"]["position"]
                    graph.spawn.yaw = with_splat["spawn"]["yaw"]
                ready = sum(1 for z in zones_out if z.get("splat_url"))
                await _emit(pid, run_id, "stage", {
                    "stage": "world", "status": "completed",
                    "message": (
                        f"{len(zones_out)} zones · {ready} splats ready · "
                        f"{len(wm['portals'])} doorways linked"
                    ),
                    "provider": wm.get("provider"),
                    "splat": ready > 0,
                    "zones": len(zones_out),
                    "portals": len(wm["portals"]),
                })
            else:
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
