import Link from "next/link";
import type { Metadata } from "next";
import { CtaBand, PageHead } from "@/components/harness/PageParts";

export const metadata: Metadata = { title: "Method & jury Q&A" };

type Status = "built" | "sim" | "site";
const STATUS: Record<Status, string> = {
  built: "Built · running software",
  sim: "Built · on simulated data",
  site: "Needs plant access",
};

const REQUIREMENTS: [string, string, Status][] = [
  ["Assess Plant 4/5 layout and heat/airflow sources", "Floor plan → 3D twin (vector trace or vision survey); equipment heat by category, editable; doors and fans from the plan. Pilot zone surveyed on site.", "built"],
  ["Continuous or representative environmental sensing", "10 ESP32 nodes (worker height, ceiling, heat source, supply, exhaust) + outdoor reference over MQTT → Postgres. Firmware and pipeline run; boards not yet installed.", "sim"],
  ["Practical retrofit solution", "Temperature-triggered VFD/relay control of existing fans with hysteresis + targeted extract at the hottest source + radiant shields — each tested in the twin before purchase.", "built"],
  ["Avoid interference with production", "Clamp/magnet-mounted wireless nodes, no machine moves, no downtime; fan control sits beside the existing starter with a manual override.", "built"],
  ["Energy-efficient operation", "Control on worker-zone excess over outdoor (ventilation cannot cool below outdoor air), affinity-law VFD power (kW ∝ speed³), 40% interlocked minimum.", "built"],
  ["Dashboard / trend data", "Live 3D thermal twin, shift report, node tables, trends, before/after verdict.", "built"],
];

const OUTCOMES: [string, string, Status][] = [
  ["Baseline and post-solution temperature / airflow / air quality measured", "ABAB switching over 1–2 weeks, matched shifts, indoor − outdoor normalisation. Today: model runs both and compares minute by minute.", "site"],
  ["Hotspot locations identified", "Rule: ≥ 2 K above outdoor (or above a site threshold) for ≥ 10% of occupied minutes across shifts — on stored rows, per node and per floor cell.", "sim"],
  ["Air change / airflow improvement quantified", "Three routes: boundary outflow (model), anemometer grid × opening area, CO₂ tracer decay. Reported “unavailable” when airflow can't be established.", "sim"],
  ["Work-zone exposure / comfort compared", "Worker-height air temperature, excess over outdoor, WBGT estimate (wet-bulb + globe heat balance), air speed, minutes over WBGT limit.", "sim"],
  ["Ventilation energy monitored", "Per-fan kW × time from the controller now; CT/Modbus meter on site. Saving counts only if no thermal metric worsens.", "sim"],
  ["Demonstrated improvement in a pilot area", "The whole method runs end to end on a representative zone and on any uploaded room. Plant proof requires the on-site trial.", "site"],
];

const BOM: [string, string, string][] = [
  ["ESP32 node: board + SHT40 T/RH + radiation shield + enclosure/PSU", "10", "₹2,000–3,000 each"],
  ["CO₂ (SCD41) on 2–3 nodes", "3", "₹2,500–3,500 each"],
  ["DIY 150 mm black globe + DS18B20 (WBGT at workstations)", "3", "₹400–700 each"],
  ["Gateway: Raspberry Pi + SD + case, 4G router", "1", "₹9,000–13,000"],
  ["3-phase energy meter / CT clamps (Modbus)", "1–4", "₹4,000–8,000 each"],
  ["Relay/contactor panel with override (per fan group)", "1", "₹3,000–6,000"],
  ["VFD for existing fan (1.1–2.2 kW), if chosen", "per fan", "₹12,000–20,000 each"],
  ["Reference: calibrated hot-wire anemometer, WBGT meter", "rent", "₹5,000–15,000 rental"],
];

const QA: [string, React.ReactNode][] = [
  ["Is this CFD?", <>It is a coarse 3D computational model, not production CFD: incompressible Boussinesq flow on a 1 m staggered grid with a pressure projection, semi-Lagrangian transport of heat and CO₂, real openings (so the stack effect emerges by itself), fans as fixed-flux faces, roof solar gain and envelope losses. It is built to screen options in seconds. An OpenFOAM run on the same geometry is the validation path for a final design.</>],
  ["How do you know the numbers aren't nonsense?", <>Three checks run in the code. (1) The energy balance is enforced and displayed every step — heat in equals heat out with the air, plus envelope losses, plus storage. (2) Halving the time step (20 s → 10 s) moves worker-zone results by about 0.3 K. (3) A regression run reproduces earlier results exactly after every solver change. Physically sensible behaviour emerges without being coded: plumes rise and pool under the roof, rooms without openings heat up, more fans raise air changes per hour.</>],
  ["How accurate is it?", <>Against WBGT measured in real foundries (Sharma et al. 2025; Jafari et al. 2020), our uncalibrated pilot bay on real Coimbatore weather lands inside the measured band at pouring and for the whole bay, ranks sections the same way, and runs 1.5–2.5 K hot at the furnace operator — see <Link href="/evidence">Data &amp; calibration</Link>. Those are other plants, so for Plant 4/5 it remains an assumption until site data tests it. On site we calibrate it: heat-source powers and opening coefficients are fitted to the first days of sensor data, and the error against held-out nodes is reported before any recommendation.</>],
  ["Where does your data come from if no sensors are installed?", <>Three labelled layers (see <Link href="/evidence">Data &amp; calibration</Link>): real hourly outdoor weather for Coimbatore from the ERA5 reanalysis (hot season 2024); published WBGT field studies from Indian steel and multi-sector workplaces as benchmarks; and a synthetic logger file used only to prove the calibration procedure — it recovers a hidden heat-load multiplier and is scored on a held-out node. No reading is presented as measured in a plant.</>],
  ["How did you get dimensions from a drawing with no scale?", <>From objects of known size. The docked trailers on the drawing are ~60 px long and a standard trailer is ~13.6 m, giving 0.225 m/px and 9 m structural bays — a 90 × 67.5 m building. One tape-measured bay on site replaces this estimate; everything rescales from it.</>],
  ["The pilot shown isn't Plant 4/5. Why trust it?", <>You shouldn't trust the numbers yet — we label every one as simulated. What we're demonstrating is the method: survey → twin → hotspot rule → measures tested → energy saving counted only if thermal conditions don't worsen. Give us the Plant 4/5 layout and the same pipeline runs on it; upload any plan at <Link href="/simulate">/simulate</Link> to see that it is not hard-coded.</>],
  ["Why not just add more fans?", <>Because in a hot-process bay the model shows extra air changes barely reach the work zone: hot air stratifies under the roof, and much of the load on operators is radiant. That's why the retrofit pairs fan control (energy) with radiant shields and targeted extract at the source (exposure). The live mode lets you test each measure separately.</>],
  ["How do you define a hotspot?", <>A location exceeding the threshold for at least 10% of occupied shift minutes, across more than one shift. We support a site-approved absolute threshold and a weather-normalised one (≥ 2 K above outdoor), because on a 37 °C day every point is above 35 °C and ventilation cannot cool below outdoor air.</>],
  ["Why WBGT and not just temperature?", <>Heat stress depends on humidity, radiant heat and air speed, not only air temperature. WBGT combines them and has accepted action limits by workload. The model estimates it from wet-bulb (Stull) and a 150 mm globe heat balance; on site a WBGT meter is the reference and calibrates our DIY globe nodes.</>],
  ["How do you measure air changes per hour?", <>Three ways that cross-check: (1) measured face velocity × opening area from a calibrated anemometer grid; (2) CO₂ tracer decay after occupancy (ASTM E741 method); (3) in the model, outflow through every opening and fan. If fewer than 8 usable grid points exist, ACH is reported as unavailable, not guessed.</>],
  ["How do you prove improvement isn't just a cooler week?", <>ABAB switching: control off/on on alternating days or shifts, compared across matched shifts and production levels, with indoor-minus-outdoor temperature as the outcome. That cancels weather drift better than one ‘before’ week and one ‘after’ week.</>],
  ["How do you prove energy savings?", <>Metered fan kWh per shift before and after (IPMVP Option B style). The saving only counts if worker-zone WBGT, excess heat and hotspot area are all no worse than baseline — the dashboard applies that rule automatically.</>],
  ["What does the retrofit cost and what's the payback?", <>Monitoring kit about ₹40–60k for a pilot zone (indicative, see bill of materials below); VFDs ₹12–20k per fan. Payback = installed cost ÷ (metered kWh saved per year × tariff). Under the affinity law a fan at 70% speed draws about 34% power, which is where most of the saving comes from. We quote payback only from metered data.</>],
  ["Will installation stop production?", <>No. Nodes are clamp- or magnet-mounted and wireless; nothing is moved. The fan control panel sits beside the existing starter and is wired by the plant electrician during a normal maintenance window.</>],
  ["What if the app or network fails?", <>Control runs on the edge controller, not in the cloud, and is designed to fail to ON when the signal is lost (to be proven in the site acceptance test). Mandatory ventilation is interlocked below the app (minimum speed during occupied shifts, and stop commands are refused while a shift is running). A manual override expires automatically.</>],
  ["Factory IT won't allow Wi-Fi devices.", <>Nodes talk ESP-NOW or LoRa to a local gateway, which uplinks over its own 4G router. Data is buffered on SD if the link drops. Nothing touches the plant network.</>],
  ["Sensor accuracy?", <>SHT40 is ±0.2 °C typical. Before installation all nodes are co-located for a day and offset-corrected against a reference. Radiation shields stop furnace radiation biasing air readings; globe nodes measure radiation on purpose.</>],
  ["Where is the AI?", <>Vision and language models read the floor plan and photos into a structured twin (rooms, doors, equipment) and agents cross-check it. The physics model — not an LLM — produces every temperature, airflow and energy number. We never let a language model invent a measurement.</>],
  ["Will it work with our drawing?", <>A vector PDF or DXF traces most precisely; scanned images go through the vision survey and need scale calibration and a quick check of doors and heat loads. Each room's heat loads are editable before simulating.</>],
  ["Can it do the whole plant?", <>Zone by zone. A live pilot handles rooms up to about 45,000 cells at 1 m (for example 60 × 100 × 7 m). Whole-plant screening runs on a server. The write-up instruments one pilot zone first, on purpose.</>],
  ["What's novel compared with a BMS or generic IoT dashboard?", <>BMS products are built for air-conditioned buildings. Most Indian shop floors aren't air-conditioned, and their problem is heat stress plus wasted fan energy. We combine a physics twin (what will happen if…) with measurement (what did happen) and a rule that refuses to claim energy savings bought with worker heat.</>],
  ["What's real today?", <>The software: twin builder, 3D solver, controller logic with hysteresis and interlock, MQTT → Postgres pipeline, hotspot/ACH/energy rules, dashboards. Simulated: every reading and every before/after number. See the table above.</>],
  ["What if you can't get plant access?", <>Contingency from the write-up: a testbed or simulated zone demonstrates the pipeline, control logic and twin — and is not claimed as proof of improvement in the plant.</>],
  ["How long does a pilot take?", <>Week 0: survey, plan → twin, node placement from the model. Weeks 1–2: baseline (ABAB with control off). Weeks 3–4: control on. Week 5: calibrated report — hotspots, ACH, exposure, kWh, and whether the saving counts.</>],
  ["Data privacy?", <>Data stays on the plant's gateway and database unless the plant chooses to sync it. No floor plan or reading leaves the site without consent.</>],
  ["What's the business model?", <>Paid diagnostic pilot (kit + 4–5 week report), then a per-zone subscription for monitoring, control and compliance reports, with retrofit partners for fans, VFDs and shields. Our wedge is non-air-conditioned industrial floors: foundries, forging, textiles, chemicals, warehouses.</>],
];

export default function MethodPage() {
  return (
    <main className="l-page">
      <div className="l-wrap">
        <PageHead
          eyebrow="Method & jury Q&A"
          title="How VentTwin finds the heat, tests the fix, and proves it"
          lede="Everything a technical jury will ask: what the model is, how it is checked, how the plant trial is measured, what it costs — and exactly which parts are running software versus simulated data."
        >
          <Link href="/thermal" className="l-chip on">Live 3D thermal twin</Link>
          <Link href="/simulate" className="l-chip">Simulate a plan</Link>
          <a href="#qa" className="l-chip">Jury Q&A</a>
        </PageHead>

        <section className="l-sec">
          <div className="l-prose">
            <h2>1 · Against the problem statement (PS-024)</h2>
            <p>Every technical requirement and expected outcome, what answers it, and its honest status.</p>
          </div>
          <div className="l-table-wrap">
            <table className="l-table">
              <thead><tr><th>Technical requirement</th><th>How VentTwin meets it</th><th>Status</th></tr></thead>
              <tbody>{REQUIREMENTS.map(([r, h, s]) => <tr key={r}><td>{r}</td><td>{h}</td><td>{STATUS[s]}</td></tr>)}</tbody>
            </table>
          </div>
          <div className="l-table-wrap" style={{ marginTop: 18 }}>
            <table className="l-table">
              <thead><tr><th>Expected outcome</th><th>How it is produced</th><th>Status</th></tr></thead>
              <tbody>{OUTCOMES.map(([r, h, s]) => <tr key={r}><td>{r}</td><td>{h}</td><td>{STATUS[s]}</td></tr>)}</tbody>
            </table>
          </div>
        </section>

        <section className="l-sec">
          <div className="l-prose">
            <h2>2 · The model</h2>
            <ul>
              <li><strong>Grid.</strong> 1 m cells over the pilot zone. Each cell is air, solid (walls, equipment) or a connected space (outdoors, or a neighbouring room through a door).</li>
              <li><strong>Flow.</strong> Incompressible Boussinesq equations: buoyancy g·(T − T<sub>out</sub>)/T<sub>out</sub>, pressure projection to keep the flow divergence-free, linear drag for sub-grid turbulence and clutter. Openings are at outdoor pressure, so warm air leaves high and cool air enters low — the stack effect is computed, not assumed.</li>
              <li><strong>Heat.</strong> Convective output of each source, radiant output re-released at floor level near the source, sun on the roof by hour, eddy diffusion, envelope conduction (walls ≈ 2.0, sheet roof ≈ 4.5 W/m²K) and 0.5 ACH background infiltration.</li>
              <li><strong>Fans.</strong> Fixed-flux faces in any wall; power follows the affinity law (kW ∝ speed³). Controller: relay or VFD with hysteresis on worker-zone excess over outdoor, 40% interlocked minimum.</li>
              <li><strong>Exposure.</strong> Wet-bulb (Stull 2011) + 150 mm globe heat balance → indoor WBGT = 0.7·T<sub>nwb</sub> + 0.3·T<sub>g</sub>; limits 26/28 °C for heavy/moderate work.</li>
              <li><strong>Checks.</strong> Global energy balance enforced every step and shown live; time-step convergence (dt 20 → 10 s ≈ 0.3 K); regression run after every change.</li>
            </ul>
            <h2>3 · The plant trial (measurement & verification)</h2>
            <ul>
              <li><strong>Survey</strong> the pilot zone; the twin proposes node positions at predicted hotspots and worker stations.</li>
              <li><strong>Sense</strong> 8–12 nodes at worker and ceiling height, near heat sources, at supply and exhaust, plus outdoor reference; CO₂ on 2–3 nodes; globe nodes at workstations; fan kWh metered.</li>
              <li><strong>Calibrate</strong> the twin to the first days of data, then report error on held-out nodes.</li>
              <li><strong>Trial</strong> ABAB control off/on over matched shifts; outcome is indoor − outdoor temperature, WBGT, hotspot persistence, ACH, kWh/shift.</li>
              <li><strong>Decide</strong> energy savings count only if no thermal metric worsened.</li>
            </ul>
          </div>
        </section>

        <section className="l-sec">
          <div className="l-prose"><h2>4 · Indicative bill of materials (one pilot zone)</h2>
            <p>Indicative Indian prices, late 2026 — verify with vendors before quoting. Monitoring kit for one zone comes to roughly ₹40,000–60,000 excluding VFDs.</p></div>
          <div className="l-table-wrap">
            <table className="l-table">
              <thead><tr><th>Item</th><th>Qty</th><th>Indicative cost</th></tr></thead>
              <tbody>{BOM.map(([a, b, c]) => <tr key={a}><td>{a}</td><td>{b}</td><td>{c}</td></tr>)}</tbody>
            </table>
          </div>
        </section>

        <section className="l-sec" id="qa">
          <div className="l-prose"><h2>5 · Jury Q&A</h2></div>
          <div className="l-qs l-qs-wide">
            {QA.map(([q, a], i) => (
              <details key={q} className="l-q" open={i < 2}>
                <summary>{q}</summary>
                <div className="a">{a}</div>
              </details>
            ))}
          </div>
        </section>

        <CtaBand
          title="See it run"
          body="Watch the guided tour on the pilot bay, then pick a room from your own plan and change fans, doors and shields while it runs."
          actions={[{ href: "/thermal", label: "Open the live twin" }, { href: "/simulate", label: "Simulate your plan", variant: "ghost" }]}
        />
      </div>
    </main>
  );
}
