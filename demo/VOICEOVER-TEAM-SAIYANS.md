# VentTwin voice-over, Team Saiyans (read over `demo/venttwin-demo-v2.mp4`)

Video: 4:46, silent. Play it muted and read each block when its timestamp comes up.
Pace: calm, about 140 words a minute. **Bold** = stress the word. [pause] = one beat of silence.
Start speaking on the very first frame: the opening is tight.

---

**[0:00] Start page**
Hi, we're **Team Saiyans**. Every hot afternoon, factories lose working hours, and nobody can see where the heat sits.
VentTwin turns a floor plan into a live 3D ventilation twin, right in the browser.

**[0:10] Plan check**
We start from a real ground-floor drawing. Computer vision traces it:
**fourteen rooms**, a hundred and seven openings, and eighty-one pieces of equipment,
all drawn over the plan, so an engineer can check and correct them before anything is simulated.

**[0:25] Build**
One click. [pause]
The drawing lies on the ground, and the plant **rises out of it**: walls, then machines, then the roof.

**[0:37] The twin, outside**
Eighty-two by seventy metres, an eight-metre roof, thirty-three outside doors and thirty-nine heat sources,
all from **one drawing**.

**[0:46] Aerial**
Here's the whole plant from above, roof off, every rack and machine where the drawing put it.

**[0:54] Production Hall A**
Down to eye level: Production Hall A. Steel trusses, high-bay lamps, the overhead crane.

**[1:00] Central warehouse**
The racking aisles of the central warehouse. Top left, the blueprint tracks where we are on the **original drawing**.

**[1:07] Main corridor**
Down the main corridor, the spine that connects every room.

**[1:13] Reveal**
Every room, wall and machine is now ready for the airflow simulation. [pause]

**[1:23] Walk inside**
You can also walk it yourself, first person, with keyboard and mouse.
You move through the rooms and the real doorways, and the walls stop you, just like real walls.
The minimap is the plant's own drawing, so you always know where you're standing.
That's what we mean by a **twin**: you can stand inside the space before you spend a single rupee on it.

**[1:57] Airflow and heat**
Now the physics. A live heat-and-airflow model of the **whole plant**, running on real weather:
one p.m. on the second of May, 2024. Outside, it's thirty-nine and a half degrees. [pause]
In our model, **all fourteen workstations** need long rest breaks or have to stop work.
Only about **four percent** of each hour can be worked safely.
The hottest room is the utility block, with the DG sets and the air compressor.
The smoke trails are the air itself: where it comes in, where it stalls, and where the heat piles up.

*(when the section view appears, about 2:20)*
A section through the building shows the hot layer building up under the roof.

**[2:36] The advisor**
The advisor proposes **six fixes**. The first: three roof extract fans over the DG sets.
They pull about ninety-four kilowatts of machine heat out at the roof, before it reaches the workers.
Each fix shows an indicative installed cost.

*(2:41, camera zooms in)*
Here's exactly where those fans go.

**[2:52] Apply, before and after**
Apply them, [pause] and watch the heat **drain out** of the model in real time. [pause]
Now toggle before and after. Room by room, the utility block comes down by about **three degrees**,
and Production Hall A by almost **two**.

**[3:20] Design your own, and payback**
Engineers can also drop their own fan anywhere under the roof, and the air re-routes in seconds.
Then the money. In our model: about **seven lakh rupees** a year of working time regained,
against about three lakh of fan electricity. Payback in around **nineteen months**.
And it only counts if **no workstation got hotter**. Here, none did.

**[3:38] Report**
It all lands in a one-page report: **thirty** more safe working minutes an hour,
the hottest workstation down by **one and a half degrees**,
and the hot floor area cut from seventy-three percent to twenty-nine.
These are model estimates, and the report says so.

**[3:54] Sensor pilot**
A model is only a hypothesis, so the last step is a pilot.
This is the real data pipeline: sensor nodes over MQTT, ingestion into Postgres, a hotspot rule, and a fan controller.
The readings here are **simulated**; the software is real.

*(4:14)*
Watch: it's seven-thirty in the morning, shift A is on the floor, and someone presses **STOP FAN**. [pause]
**Refused.** The mandatory extract stays on during an occupied shift, and the attempt is logged.
Safety first, then energy.

**[4:27] Close**
So: a floor plan in, a 3D twin out. See where the heat is, test the fix, and check the payback,
all before anyone climbs onto the roof. Next step: a measured pilot in one hot room. [pause]
This was **VentTwin**, from **Team Saiyans**. Thank you. [hold until the fade]

---

## If a judge asks

- **"Is that measured?"** No. The geometry is traced from the drawing. Temperatures, WBGT and rupees come from our model.
  The weather is real (ERA5, 2 May 2024). The sensor readings are simulated, but the pipeline that handles them is real.
- **"Did AI name the rooms?"** For this sample, room names and equipment types were labelled in advance. The wall, room and door geometry is the live OpenCV trace.
- **"Is this CFD?"** No. It's a fast screening model that answers a what-if in seconds. A measured pilot confirms the layout before anything is bought.

Never say "measured" or "saves". Say "in our model".
