# VentTwin — Ventilation Intelligence

**One flow at `/app`:** upload a 2D floor plan (or open the built-in sample) → OpenCV traces walls, rooms,
doors and equipment, AI names them → the whole plant is built in 3D, inside and out → a live 3D heat-and-airflow
simulation of the whole plant runs inside that model → the advisor's fixes are applied in place with
before / after → printable report and the live sensor pilot. See `HANDOFF.md` §6.20.

Turn a factory floor plan and 5–6 walkthrough photos into an interactive 3D digital twin with a
first-person walkthrough — the foundation for ventilation planning, airflow analysis and scenario
comparison.

This mirrors the reference world-model architecture (IRIS resource fabric → vision → parallel agent
swarms → consensus synthesis → 3D frontend), adapted to industrial ventilation with **Gemini Vision**
in place of Claude Vision and an optional **World Labs Atlas** reconstruction path (posed cameras +
metric Gaussian splat) alongside the procedural builder.

```
Layer 0  Resource fabric      SQLite resource store (FacilityProject / MediaAsset / DigitalTwin /
                              AuditEvent), append-only audit log. IRIS-shaped; swap the driver.
Layer 1  Image acquisition    Floor plan + tagged interior photos, size/type validated.
Layer 2  World model           Gemini Vision → surveyed plan (walls, openings, zones) → metric
                              scene graph → procedural geometry. Optional Atlas → posed RGBD → .spz.
Layer 3  Agent orchestration   6 domain teams in parallel (asyncio.gather) → Consensus Synthesis
                              Engine (OpenAI) → sanitized scene graph → WebSocket stream.
Layer 4  Frontend             Next.js 15 · React Three Fiber · Zustand · pointer-lock FPS walkthrough.
                              Spark renders the Atlas splat; procedural geometry is the fallback.
```

## Quickstart

### Backend (Python 3.11+)

```bash
cd backend
python -m pip install -r requirements.txt
cp .env.example .env        # add GEMINI_API_KEY / OPENAI_API_KEY, or leave empty for demo mode
python -m uvicorn app.main:app --port 8010
```

Without keys the pipeline still runs end-to-end: a demo survey and canned agent findings exercise the
full orchestrator, WebSocket stream and 3D viewer (marked `demo` / `deterministic` in the UI).

### Frontend (Node 20+)

```bash
cd apps/web
npm install
NEXT_PUBLIC_API_BASE=http://127.0.0.1:8010 npm run dev   # http://localhost:3000
```

If 3000 is taken, run `npx next dev -p <port>`. Put `NEXT_PUBLIC_API_BASE` in `apps/web/.env.local`
instead of prefixing it each time.

### Demo dataset

`demo/` contains a generated floor plan and four interior photos (production floor, storage,
loading dock, welding station). Tag them `Production Floor`, `Storage`, and `Loading Dock` when
uploading to see area binding in action.

### Use it

The marketing site is `/`; the project index and the twin live under `/projects`.

1. **New project** → facility name, type, footprint width (this sets the metric scale), ceiling height.
2. Upload the **floor plan image**, then **5–6 interior photos**, tagging each with the area it was
   taken in (or leave `Auto`).
3. **Reconstruct twin** → live pipeline view: survey stage, six agent team cards, consensus stage.
4. **Open walkthrough** → click the canvas to lock the pointer. `WASD` move, mouse look, `Shift`
   sprint, `Esc` release. Bottom HUD shows zones / walls / equipment / openings / ventilation
   candidates.

## How the reconstruction works

1. **Survey** — Gemini returns a normalized (0–1) plan model: footprint polygon, wall centerlines,
   openings as fractions along each wall, named zones, dimension labels. The backend scales it to
   meters using the project width and the plan's aspect ratio.
2. **Six agent teams** run concurrently against the plan + photos: Structure & Geometry, Equipment &
   Heat Sources, Openings & Obstructions, Ventilation Systems, Materials & Surfaces, Safety &
   Navigation. Each returns structured findings (objects with zone/wall hints, heat load, notes).
3. **Consensus Synthesis Engine** (OpenAI) places findings in metric space, deduplicates, chooses a
   spawn point and ventilation candidates. Structural truth (walls/zones/footprint) always comes from
   the survey; the CSE fills contents. If the CSE is unavailable or fails, a deterministic fusion
   builder produces the twin instead.
4. **Frontend** builds the geometry (extruded wall segments with door/window/vent openings, floor,
   ceiling, equipment primitives) and drives the FPS controller with segment-based wall collision.

Everything is streamed over `/ws/projects/{id}`; events are persisted and replayable via
`GET /api/projects/{id}/events`.

## Airflow advisor (still-air hotspots + placements)

The viewer opens from above so the whole field is readable before you walk. Every change — a rack
dropped on the floor, a proposed fan or extract — re-solves the steady field in the browser
(`apps/web/src/lib/flow.ts`) and the numbers below update with it.

`apps/web/src/lib/advisor.ts` turns that field into a decision:

1. **Hotspots.** Each 0.7 m grid cell is compared against a still-air line you can switch between
   0.15 / 0.25 / 0.40 m/s (0.25 by default: below it, heat and welding fume stop lifting at the work
   zone in this model). Still air is reported per surveyed room as m² and % of floor, with halos
   drawn where it sits. A dropped rack's shadow counts as still air.
2. **Placements.** Around the worst still air the advisor tries a fan or an extract on 8 bearings × 4
   radii, re-solving each one, and keeps the placement that clears the most (26 placements in the
   demo survey, ~0.2 s). It reports the room and floor before/after as now/after bars, the number of
   placements tested, and an indicative 0.75 kW / 3,000 m³/h.
3. **See it, then apply.** The suggestion appears in the twin as a ghost marker with the predicted
   drop; `show the proposed spot in 3D` eases the overview camera onto it. `APPLY` installs it
   (cyan, distinct from the amber rack), re-solves the field and updates the live still-air share.
   Remove it and the numbers return.

Every figure is modelled on a 56×32 grid at 1 m height. This is a screening estimate, not CFD — one
measured point should confirm a final layout before anything is bought or moved.

## API surface

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/projects` | create facility project |
| GET | `/api/projects` | list projects + twin stats |
| GET | `/api/projects/{id}` | project, assets, latest twin, latest run |
| POST | `/api/projects/{id}/floorplan` | upload plan image |
| POST | `/api/projects/{id}/photos` | upload photos + `labels` JSON array |
| POST | `/api/projects/{id}/run` | start pipeline (409 if already running) |
| GET | `/api/projects/{id}/scene` | latest scene graph |
| GET | `/api/projects/{id}/events?after=` | event history |
| WS | `/ws/projects/{id}` | live pipeline events |
| GET | `/api/health` | provider/key status |

## Atlas reconstruction (Gaussian splats)

Set `WORLD_MODEL_PROVIDER=atlas` and `WORLD_LABS_API_KEY` in `backend/.env`. The pipeline then:

1. uploads the walkthrough photos as Atlas assets;
2. runs `images2PosedRGBD` (cameras + linear depth);
3. optionally runs `posedImages2Splats`, downloads the `.spz` into `backend/storage/worlds/` and
   serves it from `/files/worlds/…` (the browser never sees the World Labs key);
4. writes the splat URL, metric spawn and walking bounds into the twin metadata.

The step is credit-gated: `ATLAS_AUTO_SPLATS=false` stops after the pose solve, which is enough to
validate framing. Set it to `true` when you want the splat. `ATLAS_SPLAT_REFINE=false` uses the draft
pass (500 credits, ~$0.50); `true` runs the refiner (5,000 credits, ~$5). Failed runs are free.
The frontend switches to the Spark renderer when a splat is present and falls back to procedural
geometry on any Atlas error. Splat mode is free-walk inside the captured bounds; wall collision stays
with the procedural twin until the splat and surveyed plan are co-registered.

### Putting the survey in the twin's own frame

A splat is captured in its own metric frame — the walkthrough path and spawn live in
`meta.world_model`, which has nothing to do with the millimeters of the uploaded plan. The advisor,
the hotspots and the fan proposals are all surveyed geometry, so on the raw plan they float in the
wrong place next to the splat.

`backend/tools/make_twin_survey.py` builds that geometry in the world frame instead:

```bash
cd backend
PYTHONPATH=. python tools/make_twin_survey.py --source prj_<atlas-project>
```

It reads the source project's `world_model` (splat URL, bounds, walk track, spawn, scale), lays a
footprint, three zones (west bays / mid aisle / dock cross aisle), rack banks, a forklift and a bench
along the captured aisle, adds dock-end vent candidates and writes a new project tagged
`scene.meta.twin_frame = true` + `source_project`. Running it again reuses that project. The HUD then
reads `solved in twin frame`, and walking the splat shows the live speed under your feet. No Atlas
call, no credits — it only reuses an existing splat.

## MVP scope

Delivered: upload → Gemini survey → six agent teams → consensus scene graph → top-down airflow map →
first-person walkthrough with collision, HUD, ventilation-candidate markers, still-air hotspots and
the placement advisor (fan / extract candidates tested against the solved field).

Phase 2 (next, matching the ventilation problem statement): fan placement/rotation UI, airflow and
dead-zone analysis, scenario comparison, energy estimates and recommendations. The scene graph already
carries equipment heat loads, openings and ventilation candidates these features need.
