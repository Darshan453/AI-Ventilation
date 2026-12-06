# VentTwin: how this history was recovered

This history holds **VentTwin**, the Next.js + FastAPI + sensing rewrite that Team Saiyans showed in the
**Sakthi Hackathon Round 2 demo** (problem statement PS-24, air flow and ventilation). It was built
between 14 and 29 November 2026 with AI coding agents (Qoder, then Claude Code), and was not committed to
Git at the time.

On 6 December 2026 the history was rebuilt from evidence still on the development machine. **The commits
are a reconstruction, not commits made at the time.** Each one says what it is based on.

## How to read the history

Each commit message says what changed, in the usual `type(scope): summary` form, and ends with
trailers that say what it is based on:

| Trailer | Meaning |
|---|---|
| `Evidence: verified` | Every changed file's content is evidenced at or before the commit time: a full-file write in an agent log, an editor file-history backup, an entry in a zip made at the time, or the file on disk with its modification time. |
| `Evidence: reconstructed` | Some files were rebuilt by replaying the edits (old text → new text) that the agents logged. The trailer says how many. |
| `Snapshot-Time`, `Source` | When the state is evidenced and where the evidence comes from. |
| `Recovered-On` | The date the commit object was created. |

- **Author date** = when the state is evidenced to have existed (IST, +05:30).
- **Committer date** = when the commit object was created during the recovery (December 2026).
- Commit boundaries are work sessions in the agent logs (a gap of more than an hour) plus the two zip
  anchors. They are not moments someone chose to commit, so one commit can touch more than one area;
  the message lists everything it contains.
- No commits were made for days with no recorded work.

## Branches

`round2-demo` is the main line. Each feature was given its own branch, merged into `round2-demo`
with a merge commit when the feature's last commit was made. **The branch structure was added during
the recovery:** the work was not done on separate Git branches at the time. The commits on each branch
are the same evidenced states, in the same order, with the same dates.

| Branch | Dates | What it adds |
|---|---|---|
| `feature/core-app-scaffold` | 14 Nov | Next.js web app, FastAPI backend, first-person viewer |
| `feature/ventilation-layer` | 15 Nov | Airflow field, streamlines, sensors, doors, flow advisor, CAD plant-twin tools |
| `feature/sensing-pilot` | 15 Nov | Sensing service (MQTT, Postgres, rules, simulator, firmware) |
| `feature/marketing-site` | 19–20 Nov | Marketing site pages and landing page |
| `feature/demo-runbook` | 21–25 Nov | Demo run book, on-screen polish, HANDOFF.md |
| `feature/thermal-twin` | 25 Nov | Heat and airflow solver, calibration, benchmark, evidence page |
| `feature/studio-home` | 25 Nov | Sketch-a-room studio and new home page |
| `feature/plan-upload` | 27–28 Nov | Floor-plan extraction (OpenCV) and 3D plant view |
| `feature/plant-twin-app` | 28 Nov | One product at `/app`, real 3D assets, sensing interlock |
| `feature/cinematic-tour` | 28 Nov | Cinematic plant tour, demo script v2 |
| `docs/demo-voiceover` | 29 Nov | Voiceover scripts; the Round 2 demo state |
| `docs/recovery-notes` | 6 Dec | This file and the evidence manifest |

## Evidence

| Period | Source |
|---|---|
| 14 to 25 Nov | Qoder agent session log (Write/Edit operations with timestamps) and Qoder file-history backups |
| 15 Nov 19:17 | `venttwin-source.zip`, made from the project at that time (per-file timestamps) |
| 19 Nov 22:45 | `venttwin-testbed.zip` |
| 25 to 29 Nov | Claude Code session logs and file-history backups |
| 29 Nov | The final project folder |

**The last commit on `docs/demo-voiceover` (29 Nov 16:55) is byte-identical to the 29 November project
folder** for all 312 files it contains (checked by Git blob hash). `docs/recovery-notes` only adds this file
and `evidence/manifest.csv`.

`apps/web/src/components/SplatWorld.tsx`, `backend/app/world_model.py` and
`backend/tools/make_twin_survey.py` were added on 6 December to every commit from the point they existed:
an earlier recovery attempt had left them out, which broke the build at every commit. From 15 Nov 03:04
onward they are the versions verified by `venttwin-source.zip`; in the two 14 Nov commits they are
replayed from the Qoder log (`world_model.py`: 28 logged versions, whose replay ends byte-identical to the
zip copy).

## What is not in the history

- **Other teams' work.** The MedSim hackathon project was used as a reference only. None of its code or
  assets are here.
- **Secrets.** `.env` and `.env.local` are never committed; only `.env.example` templates with empty keys.
  Every file version in every commit was scanned for API keys and for the project's real key values: none.
- **Runtime data and generated files.** `backend/storage`, `backend/data`, `sensing/data`, `node_modules`,
  `.next`, `__pycache__`.
- **Photos.** The 12 photos in `apps/web/public/app/` and `apps/web/public/media/` were removed from every
  commit. The pages that show them (home page steps, factory preset thumbnails, product, about) leave
  those image spaces empty; put your own JPGs at the same paths to fill them.
- **Recording material and deliverables.** Videos, audio, slides, PDFs, screenshots, `samples/`, zips,
  `_backup/`, `_incoming/` and the unrelated `Threejs-page` experiment.

## Third-party material that is included

| What | Where | License |
|---|---|---|
| 3D models, textures, HDRI | `apps/web/public/assets/ph/` (see `credits.json`; re-download with `node scripts/fetch-assets.mjs`) | Poly Haven, CC0 |
| BlurText, CountUp, SpotlightCard, TiltedCard | `apps/web/src/components/ui/reactbits/` | React Bits, MIT |
| Flow field | `apps/web/src/components/ui/kokonut/` | Kokonut UI, MIT |
| FAQ layout idea | `apps/web/src/components/site/HomeFaq.tsx` | adapted from Watermelon UI |
| Host Grotesk font | `apps/web/public/fonts/` | SIL Open Font License |

## Run the Round 2 demo

Needs Node 20+ and Python 3.11+. API keys are optional; without them the backend runs on deterministic
demo output.

```bash
# web (the demo itself)
cd apps/web
npm ci
npm run dev                     # open http://localhost:3000/app

# optional: sensing testbed (live sensor panel), separate terminal
cd sensing
npm ci
npm start                       # REST 8020, MQTT 1883
npm test                        # rule tests

# optional: backend (plan upload / extraction), separate terminal
cd backend
python -m pip install -r requirements.txt
cp .env.example .env            # add keys if you have them
python -m uvicorn app.main:app --port 8010
# then create apps/web/.env.local with NEXT_PUBLIC_API_BASE=http://127.0.0.1:8010
```

See `HANDOFF.md` for the full architecture and `REAL-VS-SIMULATED.md` for exactly what is real software
and what is simulated data.

### Checked on 6 December 2026, from a fresh checkout of the Round 2 demo state

- `apps/web`: `npm ci` and `next build` pass (Next.js 15.5, Node 24); `next start` serves `/`, `/app`,
  `/evidence` and the demo data.
- `sensing`: `npm test` passes 13 of 13.
- `backend`: starts with no API keys (Python 3.13), and `POST /api/plan/extract` traces `demo/floorplan.png`.

## Known limitations

- Commits before 25 Nov describe the product as it was then; their run instructions may differ.
- Files that no agent wrote (downloaded assets, lock files) first appear at their file timestamp. They may
  have existed earlier.
- Edits made outside the agents (shell commands, hand edits) are only visible where a backup, zip or the
  final file captured them; between those points such changes are folded into the next verified state.

`evidence/manifest.csv` lists every commit with its branch, time, evidence and source.
