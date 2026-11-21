# VentTwin — demo run book

Two things live here: the **5-minute recorded narration** (matches `demo/venttwin-demo.mp4`,
4:25 long) and the **3-minute live run checklist** for judging.

Project used in both: `prj_ddbc7ce812` — "BEC Chemicals factory (CAD)", 107 zones,
1 015 walls, 66 equipment, 53 traced doors, 8 vent candidates.

---

## Part 1 — Video narration

Timestamps match `demo/venttwin-demo.mp4`. The script is ~690 words: about 4:25 at
150–160 words per minute, so it lands as the video ends. The last 38 seconds are a
static closing shot — time spent there is free.

### [0:00] Opening — what you are looking at

This is VentTwin. It turns an existing factory drawing into a working digital twin —
not a picture of the plant, a model you can query and change.

The drawing is a real chemical plant: a hundred and seven rooms, just over a
thousand walls, sixty-six machines placed from their labels, and fifty-three doors
traced from the drawing's own arcs.

### [0:16] Orbit up — the twin from above

Everything here comes from that one PDF. We orbit toward plan view so you can
compare it with the drawing in a moment. Walls, rooms and equipment are vector
geometry, so the twin is dimensionally honest: sixty metres of footprint, traced
at eight point seven centimetres per point.

### [0:28] Zoom in — the production hall

Zooming in on the production floor. The coloured floors are rooms; the pale
surfaces are machines, each placed from the text label on the drawing.

### [0:52] The source drawing

This inset is the original sheet. Every wall, opening and room boundary you just
flew over was traced from this drawing — put the two side by side.

### [1:07] Doors — the air paths

Here is the part a picture can't do. Fifty-three doors, each an opening between
two rooms, with width, height and the wall it sits in.

### [1:18] Close one door

Watch the flow meter change. Closing one door drops the count to fifty-two and the
plant-wide exchange from six point seven to six point two thousand cubic metres an
hour.

That's not a guess. Each open doorway exchanges air by buoyancy — hot air out at
the top, cool air in at the bottom — so the flow scales with the door's width, its
height and the temperature difference across it. Close the door and that path
leaves the solve.

### [1:32] Reopen it

Reopen it and the path comes back. Same door, same rooms, same flow.

### [1:47] First-person walk

Now we step inside. First-person walks the traced geometry at eye height. The
walker card in the corner reads the local flow grid — here, a few centimetres per
second: still air.

### [2:00] Milling room

This is the milling room. Ninety-six percent of it sits under the still-air
threshold, and you can see it: the streamlines skim past, the heat and the dust
stay put. That's the spot the advisor will target.

### [2:17] Flow advisor

Back to the overview, and the Flow Advisor. It ranks every room by how much of its
volume is still air. Nine in ten of the whole floor is below the still-air line.

### [2:28] Pick the milling room

Take MILLING ROOM 2 — a hundred percent still. The advisor runs a placement
search: real solves around the still-air hotspot.

### [2:37] The suggestion

The result: a supply fan at twenty-two metres by twenty-eight, aimed at the still
air, sized at three thousand cubic metres an hour.

### [2:50] Show the spot

Show the proposed spot drops a ghost of the machine into the scene, right where it
would go.

### [3:02] Apply

Apply, and the model re-solves live: the room goes from a hundred percent still to
zero, the floor figure drops a point, and every number in the list updates.

### [3:20] Vent report

Last piece: the vent report — before against after, for exactly the fan placement
we just made.

### [3:27] The numbers

Air speed at the work zone up from zero point one three to zero point one six
metres per second. Exposure down five percent, temperature down two tenths. These
are modelled estimates across a hundred and twenty-one nodes — not meter readings.

### [3:36] Air changes — what is known and what is not

And this is the honest box. Baseline air changes: not measured. There's no
anemometer on site, so the model estimates baseline from the doorways, and the
fans add zero point two air changes on top. The report won't claim a saving it did
not meter — baseline energy says "not metered", and the kWh figure is the fans'
annual load, nothing more.

### [3:40] Close the report

Close it. Back to the plant, back to the plan it was traced from.

### [3:47] Close — what this is and what comes next

One drawing in, a factory out. A queryable twin where you can close a door, walk a
room, place a fan and see the result — all on the same geometry.

Next: swap the procedural machines for real GLB meshes, swap the screen solver for
CFD when the numbers need to be bankable, and feed live sensor readings into the
same rooms and doors. The product is the loop.

---

## Part 2 — 3-minute live run (judging)

Target exactly under 3:00. Camera state resets on page load, so reload first.

### Pre-flight (2 min before)

1. Backend up: `cd backend && python -m uvicorn app.main:app --port 8010`
2. Web up: `cd apps/web && npm run dev`
3. Open `http://localhost:3000/projects/prj_ddbc7ce812` in a fresh tab.
4. Wait until the doors chip says **53/53 OPEN** and VENT REPORT is enabled.
5. Close other apps and notifications. Full screen the browser (F11).

### The run

| When | Do | Say (one line) |
|------|-----|----------------|
| 0:00 | Hold overview | "Real plant drawing, traced into a queryable twin — 107 rooms, 53 doors." |
| 0:15 | Drag up to plan view | "Walls and rooms are vector geometry from the PDF." |
| 0:25 | Scroll-wheel zoom in twice | "Production floor, machines placed from drawing labels." |
| 0:32 | Click **FLOOR PLAN** | "Every wall traced from this sheet." |
| 0:40 | Drag back to 3/4 | — |
| 0:43 | Click **DOORS** | "53 openings, each an air path." |
| 0:50 | Click the first **OPEN** door row | "Count drops to 52, exchange 6.7k to 6.2k m3/h — buoyancy through the doorway." |
| 1:05 | Click the same row again (now **SHUT**) | "Reopen — path returns." |
| 1:12 | Close the doors panel | — |
| 1:15 | Click **Click to walk** | "First-person, eye height." |
| 1:20 | Look left, hold **W** 1 s | "Walker card: a few cm/s — still air, 96% of the milling room." |
| 1:40 | **Esc** | — |
| 1:45 | Click **FLOW ADVISOR** | "Ranks rooms by still-air share — 91% of the floor." |
| 1:52 | Click **MILLING ROOM 2** | "100% still — worst room." |
| 1:57 | Scroll panel down, **SUGGEST A FIX** | "A real placement search, not a rule of thumb." |
| 2:07 | **Show the proposed spot** | "Ghost sits exactly where the fan goes." |
| 2:18 | **APPLY** | "Room 100% to 0%, floor 91% to 90%, live." |
| 2:25 | Scroll panel to top, **CLOSE** | — |
| 2:30 | Click **VENT REPORT** | "Before and after, for exactly this fan." |
| 2:36 | Scroll down slightly (air changes box visible) | "Baseline ACH not measured — modelled, and the report says so." |
| 2:45 | Scroll back up, **CLOSE** | — |
| 2:50 | Click **FLOOR PLAN** | "One drawing in, a factory out." Stop. |

### Rules for the live run

- **Never** say "measured" for temperature, air speed, PM2.5, CO₂, exposure or ACH.
  Everything except the sensing-spine demo is modelled. Say "modelled" yourself
  before anyone asks.
- Baseline ACH is "not measured" and kWh is the proposed fans' annual load —
  don't upgrade it to a saving.
- If the advisor panel isn't scrolled to the fix card, scroll before clicking
  APPLY; APPLY is at the panel bottom.
- If a click doesn't register, re-click once — do not double-click (it toggles
  the door back).
- Reload is the reset: reload the page, wait for 53/53, start again.
- Known perf: ~20 fps on this laptop. Do not mention or apologise for it.

### Fallback

If the live tab misbehaves, play `demo/venttwin-demo.mp4` (same path, same
numbers) and narrate live over it.
