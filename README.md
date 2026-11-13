# VentTwin — Ventilation Intelligence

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
NEXT_PUBLIC_API_BASE=http://127.0.0.1:8010 npx next dev -p 3001   # http://localhost:3001
```

If 3001 is also taken, choose any free port. Put `NEXT_PUBLIC_API_BASE` in `apps/web/.env.local`
instead of prefixing it each time.

### Demo dataset

`demo/` contains a generated floor plan and four interior photos (production floor, storage,
loading dock, welding station). Tag them `Production Floor`, `Storage`, and `Loading Dock` when
uploading to see area binding in action.

### Use it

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

## MVP scope

Delivered: upload → Gemini survey → six agent teams → consensus scene graph → first-person walkthrough
with collision, HUD and ventilation-candidate markers.

Phase 2 (next, matching the ventilation problem statement): fan placement/rotation UI, airflow and
dead-zone analysis, scenario comparison, energy estimates and recommendations. The scene graph already
carries equipment heat loads, openings and ventilation candidates these features need.
