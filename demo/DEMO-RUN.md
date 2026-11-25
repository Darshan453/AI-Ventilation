# VentTwin — demo run book

Two things live here: the **5-minute narrated video** (`demo/venttwin-demo.mp4`,
5:17, voice-over mixed in) and the **3½-minute live run** for judging.

Project in both: `prj_ddbc7ce812` — "BEC Chemicals factory (CAD)", 107 zones,
1 015 walls, 66 equipment, 53 traced doors. Pilot testbed: zone-019
MILLING SIFTING.

Three sentences to have ready before anyone asks:

- **"Is that measured?"** — Geometry is traced from the drawing. Airflow,
  exposure and temperature are a *screening model*, said out loud every time.
  Only the sensing testbed measures anything — and its readings are simulated;
  the pipeline is real.
- **"Why does one fan fix a whole room?"** — In the screening model the jet is
  given the whole zone; the far corner will not be zero in reality. That gap is
  what the measured pilot is for.
- **"Pilot area?"** — The report's worst room is the technical area. The
  measured testbed runs in the milling/sifting room instead; the report says so
  in the amber box, and the video says it at 3:59.

---

## Part 1 — the video (5:17, narrated)

Timestamps are the actual recording. The voice track is mixed at −16 LUFS; no
speaker needed — but the transcript is below if you want to narrate over it
muted.

### [0:00] Opening — plant and problem statement

> This is a digital twin of the BEC Chemicals factory at Dhatav, Raigad — the
> plant behind problem statement PS-24, air flow and ventilation. It is traced
> from their own drawing, sheet BEC-PLAN09/001: a hundred and seven rooms, a
> thousand walls, fifty-three doors, sixty-six machines.

### [0:22] Orbit to plan view

> Every room and every door comes from the vector line-work of that sheet, so
> the geometry is the plant as drawn.

### [0:32] Zoom in — the screening airflow field

> The arrows are our screening airflow field — cross-draft, machine plumes,
> existing fans and ducts, solved on a grid. A fast model, not CFD: it answers
> a what-if in about a second.

### [0:57] The source drawing under the twin

> The source drawing sits under the twin — rooms, doors, machines, all on the
> same coordinates.

### [1:10] Doors — buoyancy exchange

> Doors are not decoration. Each of the fifty-three is a traced opening, and it
> moves air: buoyancy exchange, q = ⅓·Cd·W·H^1.5·√(gΔT/T). Close this one —
> fifty-two open — and the estimate drops from 6.7 to 6.2 thousand cubic metres
> per hour. Reopen it, and it comes back.

### [1:46] Walk — the milling room

> Now walk the aisle — this is what the operator sees. This is the milling
> room, and in our screening model its work zone is still air: under a quarter
> metre per second.
>
> Still air is what a dust or heat problem looks like before anyone measures it.

### [2:12] Flow advisor

> So the advisor finds the still air first. Still means under 0.25 m/s — and in
> our screening model, ninety-one percent of this floor is still air.
>
> Take this room — in our screening model, a hundred percent of its work zone
> is still.
>
> It searches eight directions and four distances — twenty-six placements
> tested — and proposes one supply fan, 0.75 kilowatts.
>
> It shows the fan's position in the twin before you commit.
>
> In our screening model this room goes from fully still to moving air. Why does
> one fan fix a whole room? The model gives the jet the whole zone — the far
> corner will not be zero in reality. That is what the measured pilot is for.

### [3:09] Vent report — the honest boxes (zoomed)

> The report writes the model down honestly. Baseline air changes per hour —
> not measured: there is no anemometer grid on site.
>
> Exposure and temperature after the fix are modelled estimates, not metered.
>
> Per-room baselines come from the traced doorways. The testbed measures air
> changes from a twelve-point anemometer grid instead.
>
> Proposed fan energy we can count — kilowatts times hours. Baseline energy:
> not metered, so we claim no saving.

### [3:48] Whole floor

> The whole floor, room by room — a hundred and twenty-one modelled sensor
> nodes across every traced room.

### [3:57] Pilot area — said out loud

> The pilot card names the worst room, the technical area. The measured testbed
> runs in the milling sifting room instead — the report says so. Open sensing:
> that is where the real pipeline lives.

### [4:12] SENSING — simulated readings, real pipeline

> This is the testbed. Ten nodes publish over MQTT into a real broker, a real
> ingestion service, real Postgres — the same payload an ESP32 sends. The
> readings are simulated; the pipeline is real.
>
> Two untouched baseline days, then control days — once control kicks in the
> hotspot count falls, and each shift's fan energy is counted.
>
> The fan is mandatory extract while a shift is occupied.
>
> Try to stop it. Refused — the interlock, and the log records the blocked
> override.

### [4:59] Close

> So: a twin from their drawing, doors that move air, a screening model that
> answers what-if in a second, and a sensing pipeline that will prove it on the
> floor. Next — the measured pilot in the milling sifting room. Thank you.

---

## Part 2 — the live run (judging)

Target: **under 3:30**. Camera state resets on page load, so reload first.
One plan shot only (0:27) and one at the end — no repeats.

### Pre-flight (2 min before)

1. Backend: `cd backend && python -m uvicorn app.main:app --port 8010`
2. Sensing testbed: `cd sensing && npm start` (port 8020, broker 1883)
3. Web: `cd apps/web && npm run dev`
4. Open `http://localhost:3000/projects/prj_ddbc7ce812` in a fresh tab.
5. Wait until the doors chip says **53/53 OPEN**, VENT REPORT is enabled, and
   **SENSING · LIVE** opens without errors.
6. Full-screen the browser (F11). Close notifications.

### The run

| When | Do | Say (one line) |
|------|-----|----------------|
| 0:00 | Hold overview | "BEC Chemicals, Dhatav — PS-24. 107 rooms, 53 doors, traced from their drawing." |
| 0:12 | Drag up to plan view | "Rooms and doors are vector geometry from the sheet." |
| 0:20 | Wheel zoom in twice | "Production floor; machines placed from their labels." |
| 0:27 | Click **FLOOR PLAN** | "Every wall traced from this sheet." |
| 0:33 | FLOOR PLAN off, drag back to 3/4 | — |
| 0:37 | Click **DOORS** | "53 openings, each an air path." |
| 0:42 | Click the first **OPEN** door row | "52 open — exchange 6.7k to 6.2k m³/h. Buoyancy through the doorway." |
| 0:52 | Click the same row (now **SHUT**) | "Reopen — path back." |
| 0:57 | Close the doors panel | — |
| 1:00 | Click **Click to walk**, look left, hold **W** 1 s | "Walker card: about 2 cm/s — still air in the screening model." |
| 1:18 | **Esc** | — |
| 1:22 | Click **FLOW ADVISOR** | "Ranks rooms by still-air share — in our screening model, 91% of the floor." |
| 1:30 | Click **MILLING ROOM 2** | "100% still — in the screening model." |
| 1:36 | Scroll panel, **SUGGEST A FIX** | "26 placements tested, not a rule of thumb." |
| 1:46 | **Show the proposed spot** | "Ghost where the fan goes." |
| 1:54 | **APPLY** | "In our screening model: room 100% to 0%, floor 91% to 90%. Why one fan? The model gives the jet the whole zone — the pilot is the reality check." |
| 2:06 | Scroll top, **CLOSE** | — |
| 2:09 | Click **VENT REPORT** | "Baseline ACH not measured. Exposure and temperature modelled, 121 nodes." |
| 2:18 | Scroll to air-changes + energy boxes | "Baseline energy not metered — no saving claimed." |
| 2:26 | Scroll to the pilot card | "Card says technical area; the measured testbed is the milling/sifting room — different zone, not in these numbers." |
| 2:31 | **CLOSE** | — |
| 2:33 | Click **SENSING · LIVE** | "Simulated readings, real pipeline: MQTT to ingestion to Postgres." |
| 2:38 | Hold — nodes streaming | "Hotspots 7 to 4; measured ACH 8.1 from the 12-point grid." |
| 2:46 | Scroll to before/after by shift | "Two untouched baseline days, then control days — per-shift energy counted." |
| 2:55 | Scroll to top, **PAUSE** on a shift, click **STOP FAN** | "Mandatory extract during an occupied shift — refused, and the log records it." |
| 3:05 | **RESUME**, **CLOSE** | — |
| 3:08 | Click **FLOOR PLAN** | "One drawing in, a factory out." Stop. |

### Rules for the live run

- **Never** say "measured" for temperature, air speed, PM2.5, CO₂, exposure or
  ACH. Say "in our screening model" yourself — before anyone asks.
- The sensing clock runs 30 simulated minutes per second; shifts occupy 16 of
  every 24 seconds. **STOP FAN is only refused while a shift is active.** If
  the clock shows no shift, wait ~10 s for one to start, then PAUSE and click
  STOP FAN. If you forget and the stop is accepted, RESET RUN and go again.
- Baseline ACH is "not measured" and kWh is the proposed fans' annual load —
  don't upgrade either to a saving.
- APPLY sits at the bottom of the advisor panel — scroll first if it isn't
  visible.
- If a click doesn't register, re-click once — do not double-click (it toggles
  the door back).
- Reload is the reset; SENSING RESET RUN reseeds the testbed data.
- Known perf: ~20 fps on this laptop. Do not mention or apologise for it.

### Fallback

If the live tab misbehaves — or sensing won't start — play
`demo/venttwin-demo.mp4` (same path, same numbers, narrated) and stop talking.
