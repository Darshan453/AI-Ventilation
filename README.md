# VentTwin

**Explore how ventilation changes affect heat and airflow across a factory floor.**

VentTwin turns a floor plan into a 3D workspace where you can inspect equipment, follow airflow and compare changes at individual workstations. The model runs in the browser, so you can try the prepared floor without a backend, API keys or sensor hardware.

[Run the sample](#run-the-sample) · [How it works](#how-it-works) · [Model assumptions](REAL-VS-SIMULATED.md) · [Sensor testbed](sensing/README.md)

## Run the sample

Use Node.js 24 and npm. Run these commands from the repository root.

```sh
npm ci --prefix apps/web
npm run dev
```

Open [localhost:3000/app](http://localhost:3000/app) in a WebGL-capable browser.

1. Choose **Open the sample**. Review the prepared 14-room floor and its estimated 82.5 m width. Select **Build the 3D twin**.
2. Inspect the cutaway, then select **See airflow & heat**. Let the simulation establish its baseline.
3. Choose **See the fixes**. Select a proposed change and apply it in the model. Compare workstation heat, the area above outdoor temperature and fan power.
4. Open the report to review the comparison and the proposed sensor pilot.

**How to interpret the results.** Temperatures, air movement and fan demand are estimates. A cooler average can hide a warmer workstation, so inspect individual locations. Confirm dimensions, heat loads and opening states on site before relying on the results.

## How it works

```mermaid
flowchart LR
    A[Prepared floor] --> C[Review geometry and scale]
    B[Drawing upload] --> D[FastAPI and OpenCV]
    D --> C
    C --> E[3D floor]
    C --> F[Airflow and heat solver]
    F --> E
    E --> G[Select ventilation changes]
    G --> F
    F --> H[Before and after report]
```

| Component | Responsibility |
|---|---|
| [Plan extraction](backend/app/plan_extract.py) | Trace walls, room boundaries, equipment and potential openings. |
| [Plan review](apps/web/src/components/studio/UploadPlan.tsx) | Check labels and scale, add walls and merge regions. |
| [3D interface](apps/web/src/components/plant/PlantTwin.tsx) | Explore the floor and apply proposed changes using React Three Fiber. |
| [Thermal solver](apps/web/src/lib/thermal/solver.ts) | Model heat transport and air movement on a coarse grid. A [web worker](apps/web/src/lib/thermal/liveWorker.ts) advances the simulation. |
| [Sensing](sensing/README.md) | Exercise telemetry ingestion and control rules with a separate simulated sensor testbed. |

## Upload a drawing

The prepared sample is the simplest way to evaluate the application. A separate [example drawing](examples/floorplan.png) is included for testing extraction. To trace a drawing, start the Python API in a second terminal. Use Python 3.11 or later.

```sh
cd backend
python -m venv .venv
```

Activate the environment with `.\.venv\Scripts\Activate.ps1` in PowerShell or `source .venv/bin/activate` on macOS or Linux. Then run

```sh
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

The web client defaults to port 8000 for API calls. Use a single-floor image or PDF and check the traced perimeter, room boundaries and openings against the drawing.

**Drawing privacy.** This version automatically requests AI labelling after local extraction. When Gemini is configured, an annotated drawing can be sent to Google. Use only drawings approved for that purpose. Keep credentials in local backend settings.

## Development checks

- `npm test` runs the sensor rule tests. It does not validate the thermal model.
- `npm run build` creates the production web build after web dependencies are installed.
- [Model assumptions](REAL-VS-SIMULATED.md) explain which inputs are simulated and what a physical pilot would need to measure.
- [Development notes and credits](docs/HISTORY.md) explain how to interpret the project history.
