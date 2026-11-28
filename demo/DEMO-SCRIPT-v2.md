# VentTwin — demo v2 voice-over script

Video: `demo/venttwin-demo-v2.mp4` · 4:46 · 1080p30 · silent (record your voice over it).
Pace: about 140 words a minute. Each block fits its window with a breath to spare.
**Bold** = stress the word. `[pause]` = let the visual land.

Honesty rules (from `REAL-VS-SIMULATED.md`): every temperature, WBGT, or rupee figure is "in our model".
The weather is real (ERA5, 2 May 2024). The sensor readings are simulated; the pipeline that handles them is real.
Never say "measured" or "saves".

---

### 0:00 – 0:10 · Hook (start page)
> Factories in India lose hours of work every hot afternoon, and nobody can see where the heat actually sits.
> VentTwin turns a plain floor plan into a live 3D ventilation twin, right in the browser.

### 0:10 – 0:25 · The plan (OpenCV trace)
> We start from the team's real ground-floor drawing. Computer vision traces it:
> **fourteen rooms**, a hundred and seven openings, and eighty-one pieces of equipment, each laid over the drawing so an engineer can check and correct them before anything is simulated.

### 0:25 – 0:37 · Build-up (drawing → building)
> One click. `[pause]` The drawing lies on the ground, and the plant **rises out of it**:
> walls, then machines, then the roof drops on.

### 0:37 – 0:45 · The twin, outside
> That's eighty-two by seventy metres, an eight-metre roof, thirty-three outside doors and thirty-nine heat sources, all from one image.

### 0:45 – 1:22 · Cinematic tour
- **0:46 aerial:** "Here's the whole plant from above, roof off, every rack and machine where the drawing put it."
- **0:54 Production hall A:** "Now we drop to eye level: Production Hall A. Steel trusses, high-bay lamps, the overhead crane."
- **1:00 Central warehouse:** "The racking aisles in the central warehouse. Watch the blueprint, top left: it tracks where we are on the **original drawing**."
- **1:07 Main corridor:** "Down the main corridor, the spine that connects every room."
- **1:13 reveal:** "Every room, wall and machine is now ready for the airflow simulation." `[pause]`

### 1:23 – 1:56 · Walk inside
> You can also walk it yourself, first person, with keyboard and mouse. The camera picks its routes automatically: inside the rooms, through the real doorways, clear of every machine.
> The minimap is the plant manager's own drawing, so they always know where they're standing.
> This is what we mean by a **twin**: you can stand inside the space before you spend a rupee on it.

### 1:57 – 2:35 · Airflow & heat
> Now the physics. A live 3D heat-and-airflow model of the **whole plant** runs on real weather, 1 p.m. on the 2nd of May 2024. Outdoors it's thirty-nine and a half degrees.
> In our model, **all fourteen workstations** need long rest breaks or have to stop. Only about four percent of each hour can be worked safely.
> The hottest room is the utility block, with the DG sets and the compressor. `[pause]`
> The smoke trails are the air itself: where it comes in, where it stalls, where heat piles up.
> *(Section view at ~2:20)* "A section through the building shows the hot layer building up under the roof."

### 2:36 – 2:52 · Fixes: the advisor
> The advisor proposes **six fixes**. The first is three roof extract fans over the DG sets. They pull about ninety-four kilowatts of machine heat out at the roof before it reaches the workers. Each fix shows an indicative installed cost.
> *(2:41, zoom)* "Here's exactly where those fans go."

### 2:52 – 3:20 · Apply, before / after
> Apply them, `[pause]` and watch the heat **drain out** of the model in real time.
> Toggle before and after: room by room, the utility block drops by about three degrees, and Hall A by almost two.

### 3:20 – 3:38 · Design your own + payback
> Engineers can also place their own fan anywhere under the roof, and the air re-routes in seconds.
> Then the money: in our model, about seven lakh rupees a year of regained working time, against about three lakh of fan electricity, a payback of around **nineteen months**.
> And there's one rule: the gain only counts if **no workstation got hotter**. Here, none did.

### 3:38 – 3:54 · Report
> Everything lands in a one-page report: plus thirty safe working minutes an hour across the fourteen workstations, the hottest spot down by one point seven degrees, and the hot floor area cut from seventy-three percent to twenty-nine. All of these are model estimates, and the report says so.

### 3:54 – 4:27 · Prove it on site: the sensor pilot
> A model is only a hypothesis, so the last step is a pilot. This is the real data pipeline: sensor nodes over MQTT, ingestion into Postgres, a hotspot rule, and a fan controller. The readings here are **simulated**; the software is real.
> *(4:14)* Watch: it's 7:30 in the morning, shift A is on the floor, and someone presses **STOP FAN**. `[pause]`
> **Refused.** "Interlock: mandatory extract stays on during the occupied shift", and it's logged as `override_blocked`. Safety first, then energy.

### 4:27 – 4:46 · Close
> So: a floor plan in, a 3D twin out. You can see where the heat is, test the fix, and check the payback, all before anyone climbs onto the roof.
> Next step: the measured pilot in one hot room. **VentTwin.** `[hold to fade]`

---

## Numbers on screen in this cut (all from the live model; quote as "in our model")

| Time | Figure |
| --- | --- |
| 0:15 | Vision: 14 rooms, 107 openings, 81 equipment |
| 0:37 | 14 rooms · 4,793 m² · 56 machines & fittings · 82.5 × 69.6 m · 8 m roof · 33 outside doors · 39 heat sources |
| 1:57 | 13:00, outdoor 39.5 °C · 14 of 14 workstations need long breaks or stop · 4% safe · floor 73% ≥ 2 °C above outdoor |
| 2:36 | 6 recommendations · utility block: 3 roof fans, 94 kW, 19.8 m³/s, ₹135k–₹240k indicative |
| 3:25 | ₹7.20 L/yr regained · ₹3.05 L/yr fan electricity · 19.4 months payback · ✓ no workstation hotter |
| 3:40 | +30 safe min/h · −1.7 °C hottest workstation · 73% → 29% hot floor |
| 4:14 | D5 07:30 · STOP FAN → refused · `override_blocked` (simulated clock, real controller) |

The live model re-settles on every run, so these figures can shift slightly between takes. Read them off this video, not an earlier one.

## Re-recording

`node .shots/rec.mjs` (needs web :3000, sensing :8020, Chrome on CDP :9223, mains power, RTX GPU), then
`node .shots/rec-encode.mjs`, then trim the tail if needed. Marks print to `.shots/rec.log`.
