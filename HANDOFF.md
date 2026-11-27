# VentTwin — project handoff (state as of 2026-11-25)

## 1. What this is

VentTwin is the entry for hackathon problem statement **PS-24 (air flow and ventilation)**,
built for **BEC Chemicals Pvt Ltd, Plot 24, MIDC Dhatav, Raigad**, from their own drawing
**sheet BEC-PLAN09/001**.

It does three things:

1. **Rebuilds the factory as a 3D twin** by tracing the vector CAD sheet (not by guessing from a
   photo), and renders it in a browser with first-person walking.
2. **Models ventilation on a fast screening grid**: cross-draft, machine plumes, existing fans and
   ducts, plus door openings that physically move air; then finds still air and proposes a fan
   placement.
3. **Runs a sensing testbed** that exercises the real data pipeline — MQTT → ingestion → Postgres
   → rules → fan controller → UI — on **simulated readings**.

Two deliverables matter for judging:

| Path | What it is |
| --- | --- |
| `demo/venttwin-demo.mp4` | 5:17.8, 1080p30, narrating voice-over, 34.5 MB |
| `demo/DEMO-RUN.md` | Run book: video transcript + a 3:30 live run with timings and rules |

Honesty references, read before changing any claim:

- `REAL-VS-SIMULATED.md` — exactly what is real software versus simulated data.
- `demo/DEMO-RUN.md` — what may and may not be said out loud.
- `README.md` — general product architecture (⚠ stale in places, see §9).

---

## 2. Stack, ports, and a warning

| Piece | Tech | Where | Port |
| --- | --- | --- | --- |
| Web / 3D viewer | Next.js 15 (App Router), React 19, R3F, Zustand, Tailwind 4, Spark, TypeScript | `apps/web` | 3000 |
| API / pipeline | FastAPI + uvicorn, SQLite resource store, Gemini + OpenAI SDKs, World Labs Atlas client | `backend` | 8010 |
| Sensing testbed | Node/Express, Aedes MQTT, PGlite (Postgres engine as a library) | `sensing` | REST 8020, MQTT 1883 |
| Demo recorder (scratch) | Node scripts + Chrome DevTools Protocol | `.shots` | Chrome CDP 9223 |

**This workspace is not a git repository.** There is no diff, no reset, no undo. Copy a file
before any destructive edit, and never bulk-delete `backend/data/`, `backend/storage/`,
`sensing/data/pg/`, or `.shots/`.

Node is v24; the backend expects Python 3.11+.

---

## 3. Repo map

```
apps/web/src/app/                     Next.js routes
  (site)/                             marketing site at /
    notes/…                           three technical notes (doorway exchange, still-air rack halls, ACH)
  landing/                            alternative /landing page (design-harness look)
  projects/page.tsx                   project index
  projects/new/page.tsx               create project
  projects/[id]/page.tsx              THE TWIN VIEWER
apps/web/src/components/              viewer UI
  SceneViewer.tsx, SceneBuilder.tsx   canvas + geometry build
  Hud.tsx, DoorPanel.tsx, VentPanel.tsx, FlowAdvisor.tsx,
  SensingPanel.tsx, SensingNodes.tsx, SplatWorld.tsx,
  FirstPersonController.tsx, PlanInset.tsx, VideoImport.tsx, …
apps/web/src/lib/                     client logic
  flow.ts          screening airflow solver (56×32 grid)
  advisor.ts       still-air ranking + placement search
  doorflow.ts      doorway buoyancy exchange
  sensing.ts       testbed client
  store.ts         Zustand state
backend/app/                          FastAPI service
  main.py          routes + WebSocket
  orchestrator.py  six agent teams + consensus synthesis
  vision.py        Gemini survey
  world_model.py   Atlas (World Labs) path
  vent.py          ventilation report
  scene.py, models.py, db.py, hub.py, llm.py, assets.py, video.py, prompts.py, config.py
backend/tools/                        offline builders (see §6.1)
sensing/src/                          MQTT sim, ingestion, rules, controller, REST
  config.js        pilot zone, 10 nodes, thresholds
  controller.js    hysteresis + interlock + override
  physics.js       simulated readings
  rules.js         hotspot + ACH rules
  db.js            PGlite (only DB-specific module)
sensing/firmware/node.ino             ESP32 + DS18B20 + DHT22, same payload
sensing/test/rules.test.js            9 tests
demo/                                 video, run book, demo photos/plan
.shots/                               ~120 scratch scripts and screenshots from building/verifying
```

---

## 4. Run it

```bash
# 1. backend
cd backend
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --port 8010

# 2. sensing testbed (separate terminal)
cd sensing
npm install
npm start            # REST 8020, MQTT 1883

# 3. web (separate terminal)
cd apps/web
npm install
npm run dev          # http://localhost:3000
```

Open **http://localhost:3000/projects/prj_ddbc7ce812**.

Pre-flight before a live run or recording: wait until the doors chip reads **53/53 OPEN**, VENT
REPORT is enabled, and **SENSING · LIVE** opens without errors. Full-screen the browser.

Environment files (both gitignored, **never print, never commit, never copy into a zip**):

- `apps/web/.env.local` — `NEXT_PUBLIC_API_BASE` only.
- `backend/.env` — `GEMINI_API_KEY`, `OPENAI_API_KEY`, World Labs/Atlas settings
  (`WORLD_MODEL_PROVIDER`, `WORLD_LABS_API_KEY`, `ATLAS_AUTO_SPLATS`, `ATLAS_SPLAT_REFINE`,
  and related timeouts/sizes).

Without provider keys the backend still runs end to end on a demo survey and deterministic
findings, marked `demo` in the UI.

Tests: `cd sensing && npm test` (9 tests: shift mapping, hotspot rule, ACH availability,
hysteresis band, interlock, node physics).

---

## 5. The demo (the thing that will be shown)

### 5.1 Video

`demo/venttwin-demo.mp4` — 5:17.80, H.264 1080p30, AAC 192k 48 kHz stereo, 34.5 MB,
mean −16.9 dB / peak −1.3 dB. Chapters:

| Time | Segment |
| --- | --- |
| 0:00 | Opening: BEC Chemicals, Dhatav, Raigad, PS-24, sheet BEC-PLAN09/001 |
| 0:22 | Orbit to plan view |
| 0:32 | Screening airflow field, zoomed |
| 0:57 | Source drawing under the twin |
| 1:10 | Doors: close one, 6.7k → 6.2k m³/h, reopen |
| 1:46 | Walk the milling room (still air) |
| 2:12 | Flow advisor: 91% still, MILLING ROOM 2 100%, 26 placements, 0.75 kW supply fan, APPLY |
| 3:09 | Vent report, 1.6× zoom on the three honest boxes |
| 3:48 | Whole floor, 121 modelled nodes |
| 3:57 | Pilot card: technical area vs zone-019 milling/sifting, said aloud |
| 4:12 | SENSING: 10 nodes, shift table, D6 09:30 STOP refused with fan ON |
| 4:59 | Close: "next — the measured pilot in the milling sifting room" |

### 5.2 Live run

`demo/DEMO-RUN.md` Part 2. Target under 3:30, camera state resets on reload. One floor-plan shot
at 0:27 and one at the end. Sensing occupies 2:33–3:08.

The interlock beat: sensing runs at **30 simulated minutes per second**, so shifts occupy 16 s of
every 24 s (shift A 06:00–14:00, shift B 14:00–22:00). STOP FAN is refused **only while a shift is
active and the fan is on**. If the clock shows no shift, wait ~10 s, PAUSE during a shift, then
click STOP FAN. If the stop is wrongly accepted, RESET RUN and repeat.

Fallback: play the video and stop talking.

---

## 6. What has been built

### 6.1 CAD-traced twin — project `prj_ddbc7ce812`

- Source: one-page vector CAD PDF, stored **rotated 270°**. `get_drawings()` returns unrotated
  coordinates while `get_text()` returns rotated ones; call `page.set_rotation(0)` first.
- Scale: plot 125.5 × 97 m from the printed 125.5 m dimension line (1448.9 pt) →
  **0.08662 m/pt**, cross-checked against the 97 m depth and the printed plot area.
- Result: **107 named zones, 1,015 wall segments, 66 equipment objects, 53 traced doors,
  8 ventilation candidates**. HUD shows `CAD · VECTOR TRACE`.
- Tools:
  - `backend/tools/build_twin.py` — CAD → scene graph + `twin-overlay.png` (run with `--help` for flags).
  - `backend/tools/pdf_plan.py` — room-only probe.
  - `backend/tools/load_twin.py` — creates the project, uploads the plan PNG, writes the twin row.
  - `backend/tools/update_twin.py prj_ddbc7ce812 <twin.json>` — replaces a twin in place.
- Backup of the trace: `.shots/twin-doors2/twin.json` (and `.shots/twin-doors/twin.json`).
  Keep it; it is the only copy of the 107-zone trace.
- Guard: `POST /api/projects/{id}/run` returns 409 when the twin's `meta.source` contains
  `vector`, so a photo-pipeline run cannot silently overwrite the CAD twin.
- Doors: grey leaf/arc symbols clustered and snapped to the nearest wall; each room is flood-filled
  with its doorways sealed first so two rooms are not welded together.
- Machines: 45 sized from drawn footprints (`fit: drawn`), 21 placed at their label at archetype
  default size (`fit: label`, confidence 0.55). Unmatched: ST-05, TANK-A, TERTIARY TANK, VTD.
- The twin must carry `scene.meta.updated_at`, or the project page never fetches `/vent` and the
  report buttons stay disabled.

### 6.2 Viewer and walkthrough

Top-down open, orbit-to-plan, zoom, first-person walk with segment-based wall collision, HUD chips,
floor-plan inset, door panel, vent report, sensing pins, sensor pods, still-air wash, airflow
streamlines/wakes.

Pointer lock is **blocked in the Chrome instance used here**. The controller therefore falls back
to drag-look, and in drag mode only an `Escape` keydown deactivates it —
`document.exitPointerLock()` is a no-op. Any scripted exit must send Escape and then verify the
`WALKTHROUGH ACTIVE` text is gone.

### 6.3 Screening airflow + doors

- `apps/web/src/lib/flow.ts` solves a steady field on a 56×32 grid at 1 m height.
- `apps/web/src/lib/doorflow.ts`: buoyancy counterflow through an open aperture,
  `q = ⅓·Cd·W·H^1.5·√(g·ΔT/T)` each way (Cd 0.62, H 2.1 m); warm lane out along the top, cool lane
  back along the bottom; ΔT from the twin's heat classes (ambient 26 °C, clamp 15 K). A closed door
  gives q = 0 and becomes a collider.
- Open doors inject two opposite lanes offset across the wall in the solver; closed doors remove
  the opening and add field barriers, so the field re-routes instead of flowing through.
- Door exchange is computed live, so quote whatever the HUD chip shows. The video's numbers
  (6.7k → 6.2k m³/h for 53 → 52 open) and an earlier verification (6.1k for 53/53) differ because
  ΔT and the open set differ between runs.

### 6.4 Still air + flow advisor

- Still air = below **0.25 m/s** by default (switchable 0.15 / 0.25 / 0.40). A dropped rack's
  shadow counts as still air.
- Demo survey figures, all **screening model**: **91%** of floor still → **MILLING ROOM 2 at 100%**
  → **26 placements** tested (8 bearings × 4 radii, ~0.2 s) → **0.75 kW / 3,000 m³/h** supply fan
  → room **100% → 0%**, floor **91% → 90%**.
- `APPLY` installs the fan (cyan, distinct from the amber rack), re-solves, updates the share;
  removing it restores the numbers. `show the proposed spot in 3D` eases the camera onto it.

### 6.5 Vent report

Per-room and whole-floor report: baseline ACH (**"not measured"** — no anemometer grid on site),
modelled exposure index (0.32 → 0.30) and average temperature (26.6 → 26.4 °C), proposed fan
energy (kW × hours), baseline energy (**"not metered"**, so no saving is claimed), and 121 modelled
sensor nodes. The pilot card names the **technical area** while the measured testbed runs in
**zone-019 MILLING SIFTING** — the amber box on the card says so, and the video says it at 3:57.

### 6.6 Sensing testbed — `sensing/`

Pilot zone-019 MILLING SIFTING: **197.5 m², 5.5 m ceiling, 1,086 m³**; 10 nodes; 12-point velocity
grid over 5.4 m² of openings.

Real software:

- Aedes MQTT broker, topics `venttwin/pilot/<node>/reading`, `…/fan/cmd`, `…/fan/state`.
- Batched ingestion into Postgres (PGlite) tables `readings`, `fan_samples`, `fan_events`.
- Hotspot rule on stored rows per (day, shift): above **34.0 °C** for ≥10% of the 480 occupied
  minutes, in ≥2 shifts.
- Controller hysteresis: ON 33.5 °C / OFF 32.0 °C on the mean of the three worker nodes at 1.2 m;
  logs `fan_on` / `fan_off` with the reason.
- Interlock: an API stop during an occupied shift is refused (`override_blocked`); the ESP32 relay
  refuses it too.
- Override: 60 min TTL, then `override_expired` and back to automatic.
- ACH: mean of the 12-point grid × 5.4 m² × 3600 ÷ 1086 m³; **unavailable under 8 usable points**.
- Energy: on-minutes × 0.75 kW per shift.
- REST: `/api/health`, `/api/state`, `/api/readings`, `/api/fan`, `/api/sim` (`start|pause|reset`).

Simulated: the readings themselves (outdoor sinusoid 28 ± 4.5 °C, role offsets, two Gaussian heat
plumes, fan gain per role, ±0.5 °C noise) and time (1 s = 30 simulated minutes; shift 16 s, day
48 s). D-2 and D-1 are replayed with the fan off as baseline; control starts at D0.

Live readings drift: never quote hotspot counts from the card (they move with simulated days); the
before→after tile carries the numbers.

Tests: 9, all passing.

### 6.7 Atlas / Gaussian splat path

Draft splat exists for the rack hall; the viewer switches to Spark when a splat is present and
falls back to procedural geometry on error. `backend/tools/make_twin_survey.py --source
prj_<atlas-project>` lays surveyed geometry in the splat's own frame without calling Atlas.
The refined splat has **not** been run (credit rule in §10). Wall collision stays with the
procedural twin until splat and plan are co-registered.

### 6.8 Marketing site and landing page

`/` is the marketing site (about, docs, FAQ, contact, three technical notes). `/landing` is the
alternative design-harness landing page, all ten sections built.

### 6.9 Demo recording toolkit — `.shots/`

Scratch, not product code, but it is how the video was made:

```bash
node .shots/take-driver.mjs     # CDP screencast, writes .shots/take/frames.json
node .shots/encode.mjs          # frames -> .shots/take/video/video-only.mp4
node .shots/vo.mjs              # 23 TTS cues via edge_tts (en-IN-PrabhatNeural) into .shots/vo
node .shots/retime.mjs          # aligns cue times to frame marks in vo.mjs
node .shots/mux.mjs             # mixes + muxes -> demo/venttwin-demo.mp4
```

Chrome runs kiosk/fullscreen on CDP port 9223 with profile `.shots/chrome-prof`. ffmpeg comes from
`.shots/tools/node_modules/ffmpeg-static` (no ffprobe; parse `Duration:` from `ffmpeg -i` stderr).
`edge-tts` must be installed for `vo.mjs`.

Recording landmines, all previously hit:

- The screencast emits frames only while the page is visible. A minimized Chrome reports
  `visibilityState: hidden` even in a "fullscreen" window state and yields **0 frames**. Recover
  with `Browser.getWindowForTarget` → `Browser.setWindowBounds` (normal → 1920×1080 → fullscreen)
  and bring the window to the front.
- Driver marks are driver-absolute; `frames.json` times are relative. Subtract the
  `recording started` mark before choosing frames.
- If pointer lock is blocked, the walkthrough will not exit via `exitPointerLock()`; send Escape
  and verify.
- Run the interlock beat only when the sim is inside a shift **and** `fan.on` is true, otherwise the
  refusal looks hollow.
- `POST /api/sim {action:"reset"}` right before a take for clean tables.
- Do not double-click UI buttons (a door toggles back; APPLY may install twice).

---

### 6.10 3D thermal twin — `/thermal` (added 2026-11-25)

New route, independent of the CAD twin and `flow.ts` (neither was changed). A representative
melt & pour bay (48×24×10 m) with a real 3D buoyant-flow + heat solver, baseline vs retrofit over
a full shift, WBGT/hotspot/ACH/kWh KPIs, the write-up's "saving counts only if thermal does not
worsen" verdict, section/slice/sensor-IDW views, airflow particles, walk mode with a live probe,
and a 7-step **Demo tour** whose captions read the live KPIs. Linked from `/projects`.

- Code: `apps/web/src/lib/thermal/*` (solver, run, physics, kpi, worker, precomputed, pilot) and
  `apps/web/src/components/thermal/*`.
- Default runs ship precomputed in `apps/web/public/thermal/` (9.4 MB) so the page opens instantly;
  any change to the measures re-runs live in two Web Workers (slow in background/headless Chrome —
  the OS parks it on efficiency cores; foreground is faster).
- Honesty: see `REAL-VS-SIMULATED.md` § "3D thermal twin". The layout is NOT Plant 4/5.

### 6.11 Plan → live 3D, website, and a 4-minute run-of-show (added 2026-11-25)

- `/simulate`: load a plan (project `?project=ID`, twin JSON, or sample factory) → click a room → edit
  heat loads → live 3D. The project viewer HUD has a **3D THERMAL SIM** button that opens it.
- `/thermal`: pilot bay — Live / Shift report switch, 7-step Demo tour (report mode).
- Site: nav now has Live twin · Simulate a plan · Method & Q&A; home hero points at them; `/method`
  holds the jury Q&A; FAQ "Is this CFD?" updated.
- Code: `lib/thermal/{solver (AIR/SOLID/SPACE cells, wall fans, envelope), fromScene, sampleScene,
  liveWorker, useLiveSim}`, `components/thermal/{ZoneModel, LivePanel, PlanSimulate}`.
- Checks: `npx tsx scripts/zone-check.ts <twin.json> [zoneId] [hours]` (lists rooms or runs one).

Run-of-show (≈4 min): `/thermal` → **Demo tour** (90 s, captions read live KPIs) → switch to **Live**,
drag the clock to 15:00, untick a door, watch the field respond (30 s) → `/simulate` → **sample
factory** (or load the BEC twin JSON) → pick the hottest room → **Open in live 3D** → raise the
PROPOSED fan, point at ACH and WBGT changing, and at the energy-balance line (60 s) → `/method` for
questions. Say "in our model" for every number; the layout is representative.

Updated run-of-show (§6.12): `/simulate` now opens **your plant drawing** — show the trace over the
drawing, pick **Production hall**, keep weather **Coimbatore · 2 May 2024**, Open in live 3D, raise the
three proposed extracts → then `/evidence` to answer "where is your data from?".

### 6.12 The team's plant drawing, real weather, and calibration (added 2026-11-25)

- **Plant drawing → scene.** `public/plans/plant-drawing.png` (650 × 400 px raster, Spanish labels, no
  dimensions) was traced by hand into `lib/thermal/plantScene.ts`: 10 rooms, 25 doors + 3 wall windows, 28 objects.
  Scale from the docked trailers (~60 px ≈ 13.6 m → 0.225 m/px, 9 m bays, building ≈ 90 × 67.5 m).
  Process names are our reading of the symbols; doors sit at breaks/marks on the drawing. Both need
  site confirmation. `/simulate` opens this plant by default, with the drawing as an underlay.
  The auto-trace pipeline was not used: the raster is too small/busy, and the Atlas provider is set.
- **Advisor** now proposes up to four high-level extracts, sized Q = load / (ρ·cp·4 K), split ≤ 9 m³/s each.
- **Real weather.** `lib/thermal/weather.ts` holds ERA5 hourly outdoor data (Open-Meteo archive) for
  the Coimbatore grid cell: 2 May 2024 (hot + humid, default) and 29 Apr 2024 (hottest), plus daily
  max/min for Mar–May 2024. `climate.hourly` drives outdoor air and scales roof gain by measured GHI.
- **Calibration.** `scripts/calibrate.ts --synthesize` runs an identical-twin test (hidden heat ×1.30,
  σ 0.3 K noise, +0.25 K bias on one node), fits a heat multiplier on all-but-one worker node, scores
  the held-out node, and writes `lib/thermal/reference/calibration.json` and
  `public/reference/demo-loggers-2024-05-02.csv` (header says SYNTHETIC). With real loggers:
  `--loggers file.csv` (`timestamp,node,temp_c,rh_pct`).
- **Benchmark vs measured foundry WBGT.** `scripts/benchmark.ts` runs the pilot baseline on both ERA5
  days, 10:00–14:00, and writes `lib/thermal/reference/benchmark.json`. Against published measurements
  (Sharma et al., Work 2025, doi:10.1177/10519815241289664: furnace 33.54 ± 0.78, pouring 32.93 ± 0.66 °C;
  Jafari et al., Int J Biometeorol 2020, doi:10.1007/s00484-020-01874-4: foundry 32.97 ± 3.22 °C):
  pouring 33.8 / 32.8 and whole bay 32.6 / 31.6 are inside the bands; furnace operator 36.0 / 35.1 is
  1.5–2.5 K above the measured mean. Section ranking matches. Other plants — a benchmark, not validation.
- **`/evidence` (nav: Data)** shows the three layers — REAL weather, PUBLISHED studies
  (Krishnamurthy 2017 doi:10.1016/j.shaw.2016.08.005; Venugopal 2016 doi:10.3390/ijerph13010089),
  SYNTHETIC loggers — and what the calibration does and does not prove.

### 6.13 Guided app `/app` and new home page (added 2026-11-25)

- **`/app` (nav: Heat check)** — the product for non-engineers, four steps: Pick a floor (demo foundry,
  traced plant hall, or a 30-second **sketcher**) → See the heat (live sim on ERA5 2 May 2024, 10:00;
  worker rings + labels coloured by an ACGIH-style work/rest schedule; time-of-day slider) → Fix it
  (advisor's extract fans, radiant shields, smart fan speed at 60%; Before / With-fixes toggle; settles
  30 sim-min) → one-page printable report. Code: `components/studio/{Studio,SketchRoom,factories,HeroTwin}.tsx`,
  `lib/thermal/workrest.ts`, `app/app/{page.tsx,studio.css}`, images in `public/app/`.
- **Work/rest table** (`workrest.ts`): moderate 28.0/29.0/30.0/31.5 °C, heavy 26.0/27.5/29.0/30.5 °C →
  continuous / 45-15 / 30-30 / 15-45 / stop. Screening only; labelled as such in the app.
- **Verified in Chrome (10:00, 2 May 2024):** foundry hottest WBGT 34.1 → 30.7 °C, safe working time
  30 → 35 %, fan power 4.40 → 6.85 kW; plant hall 33.3 → 32.5 °C, safe time 0 → 20 % (+60 min/h ≈ 8
  worker-hours per shift), fans 0 → 2.9 kW; sketch room builds and runs.
- **Home** (`components/harness/HomeV2.tsx`, `home.css`): live foundry sim behind the headline, sourced
  problem stats, three steps, why-different, model-vs-measured table. Nav cut to Heat check · How it
  works · Evidence · For engineers. The old `LandingSections.tsx` is no longer used.
- `ThermalScene` gained optional `markers`, `autoRotate`, `home`, `xray`, `showPods` props; `/thermal`
  unchanged (re-checked: −39 % fan energy, −4.1 peak WBGT).

### 6.14 Upload a plan → rooms (vision + GenAI) (added 2026-11-27)

- **Backend** `backend/app/plan_extract.py` + `POST /api/plan/extract` (multipart `file`, `options` JSON:
  `use_ai`, `extra_walls`, `merges`, `carry`). Nothing is stored. CLI: `python -m app.plan_extract <plan> <outdir> [--no-ai]`.
- **Vision (OpenCV, deterministic):** PDF page rendered with PyMuPDF or image loaded; walls = long bold
  strokes ∪ double-line bands (thickness-capped so merged machinery is dropped); collinear gaps bridged and
  wall ends snapped to nearby walls (each bridge = an opening); building = convex hull of the wall network
  clipped to the exterior-wall frame; rooms = free-space components (tiny fragments merged); equipment =
  clusters of non-wall ink. Room ids are stable for a given drawing + extra walls.
- **GenAI (Gemini, set-of-marks):** sees the drawing with R#/E# marks; returns room names/kinds, equipment
  category + heat class + real/not, groups of marks that are one room, and a scale estimate. It never
  outputs coordinates. Falls back to placeholders without a key.
- **Review UI** `apps/web/src/components/studio/UploadPlan.tsx` (in `/app`, card "Upload your floor plan"):
  vision result in seconds, AI labels arrive later; set building width (AI estimate pre-filled), ceiling,
  rename, merge (shift-click + Merge), add a wall (two clicks → re-run), mark "not a room", fix equipment;
  then Simulate → `buildZoneSpec` → the same heat / fix / report flow. Needs the backend on :8010.
- **Tested on the team's ground-floor raster (965×839 px):** vision 26 candidate rooms / 80 equipment in
  ~1.4 s CLI (~13 s through the browser on this laptop); Gemini merged 3 split areas → 21 named rooms and
  estimated the width at 82.5 m from dock doors and trucks (~100 s); plant room simulated live in 3D.
  Room names on a drawing without text labels are the AI's inference — say so.
- Limits: tuned on CAD-style drawings (bold walls). Thin-line or hand-drawn plans need more manual walls;
  curved walls are approximated; multi-page PDFs use page 1.

## 7. Numbers used in the demo and what they actually are

| Figure | Where | What it is |
| --- | --- | --- |
| 107 zones, 1,015 walls, 66 machines, 53 doors | video opening, HUD | traced from the drawing |
| 91% of floor still, room 100% → 0%, floor 91% → 90% | advisor | **screening model** at 0.25 m/s |
| 26 placements, 0.75 kW, 3,000 m³/h | advisor | search result / indicative spec |
| 6.7k → 6.2k m³/h door exchange | video | computed buoyancy estimate for the current open set |
| Baseline ACH "not measured" | report | no anemometer grid — not a number |
| Exposure 0.32 → 0.30, 26.6 → 26.4 °C | report | **modelled** estimates |
| Baseline energy "not metered" | report | no saving claimed |
| 121 nodes | report | modelled placement across traced rooms |
| 10 nodes, 34.0 °C, ≥10% of 480 min, ≥2 shifts | sensing | hotspot rule on **simulated** readings |
| 8.1 ACH | sensing | 12-point **simulated** velocity grid |
| 0.75 kW fan energy | sensing | on-minutes × rated kW |
| D6 09:30 `override_blocked` | sensing log | real controller refusal, simulated clock |

---

## 8. What has been verified, and how

- Twin, doors, advisor, vent report and sensing panel were driven through a **real Chrome
  instance over CDP**, with screenshots and frame inspection (`!20 fps` on this laptop).
- Door mechanics: 53/53 open ≈ 6.1k m³/h at the time of the test; closing the top door dropped it
  to 5.6k; CLOSE ALL → 0.0k; panel matched the formula within ~2%; clicking a shut leaf in 3D
  opened exactly that door.
- Sensing: 9 rule tests pass; the interlock refusal was observed live with the fan ON and state
  RUNNING, and the event log showed `override_blocked`.
- The final video was checked frame by frame at the report zooms, the sensing segment, and the
  closing shot.
- Audio was verified by level probes throughout (mean −16.9 dB, peak −1.3 dB). It was **not**
  listened to by ear end to end.

Not verified: behaviour on other browsers, on a phone, or on a second machine; a full manual
click-through by a human; the video's spoken timing against a judge's perception.

---

## 9. Known gaps and stale documentation

Functional gaps:

- One zone is instrumented (10 nodes) out of 107 zones modelled — it is a testbed, not plant
  evidence. No plant, no boards, no multi-week trial.
- No CFD. OpenFOAM would replace only the fast solver; it is not installed and not approved.
- Walls are double-drawn on the sheet, so a door sits on one of the two lines and its far side can
  read as the same room or OUTSIDE (20 doors labelled OUTSIDE, 17 single-side names).
- The plot fence exists only along roads; unlabelled furniture is not modelled; big open halls can
  merge into one zone; hatch/step detail lines appear as walls.
- The whole tracing pipeline is tuned to this one drawing. A jury-uploaded plan is not guaranteed
  to trace well.
- Refined splat not run; draft splat is not co-registered to the plan frame.
- `README.md` quickstart says port 3001; `apps/web` actually runs on 3000.
- `README.md` "MVP scope / Phase 2 (next)" is out of date: fan placement, dead-zone analysis and
  energy estimates already exist.
- `README.md` does not mention the CAD twin or the sensing testbed.
- `venttwin-source.zip` (Nov 15), `venttwin-testbed.zip` (Nov 19) and `Threejs-page.zip` (Nov 20)
  all predate the Nov 21 demo video. Rebuild them before shipping anything.

---

## 10. Hard rules — do not break these

1. Never print, repeat, log or commit the World Labs / Atlas key. It lives only in the gitignored
   `backend/.env`.
2. Never print any `.env` file. Never put a `.env` in a zip; ship `.env.example` only.
3. Never run a refined Atlas splat (~5,000 credits / ~$5) and never enable the zone splat budget
   without explicit per-run approval. Keep `ATLAS_SPLAT_REFINE=false`.
4. Never start an OpenFOAM install or run, and never start a paid photoreal capture, without
   confirmation.
5. The MedSim hackathon project is **reference only**. Do not copy its code or assets.
6. Never call temperature, air speed, PM2.5, CO₂, exposure or ACH "measured" in the demo. The
   sensing readings are simulated; only the pipeline is real. Say "in our screening model".
7. Do not claim a saving: baseline energy is not metered.
8. Do not claim browser testing that was not done. Evidence means a real Chrome session and
   inspected frames.

---

## 11. If you pick this up in Claude Code

Read in this order: `HANDOFF.md` (this file) → `REAL-VS-SIMULATED.md` → `demo/DEMO-RUN.md` →
`README.md` → `sensing/README.md`.

Then, first checks:

1. Start the three services (§4) and open `http://localhost:3000/projects/prj_ddbc7ce812`.
2. Confirm the HUD: 107 zones / 1,015 walls / 66 equipment / 53 doors, doors chip `53/53 OPEN`,
   VENT REPORT enabled, SENSING panel opens with no errors.
3. Run `cd sensing && npm test`.
4. If anything is edited, re-verify in a real browser via CDP — do not trust code reading alone.

Safe areas to work on: UI copy and layout, report honesty labels, run-book text, sensing rules and
tests, viewer performance. Ask before touching the CAD trace, the flow model's constants, Atlas
settings, or anything in §10.

Before re-recording the demo, refresh `demo/DEMO-RUN.md` timestamps and re-run the full chain in
§6.9 — the video and the run book must agree.
