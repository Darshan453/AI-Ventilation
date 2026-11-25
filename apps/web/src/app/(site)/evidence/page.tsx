import Link from "next/link";
import type { Metadata } from "next";
import { CtaBand, PageHead } from "@/components/harness/PageParts";
import { CalibrationChart, WeatherChart } from "@/components/thermal/EvidenceCharts";
import calibration from "@/lib/thermal/reference/calibration.json";
import { WEATHER_DAYS, WEATHER_SEASON, WEATHER_SOURCE } from "@/lib/thermal/weather";

export const metadata: Metadata = { title: "Data & calibration" };

const STUDIES: [string, string, string, string][] = [
  [
    "Krishnamurthy et al., Safety and Health at Work 8(1), 2017 — doi:10.1016/j.shaw.2016.08.005",
    "Steel plant, southern India",
    "≈90% of WBGT measurements above the TLV for heavy and moderate work; globe temperature up to 67.6 °C at blooming mill / coke oven; 50% of workers reported excessive sweating, fatigue, tiredness.",
    "Radiant heat dominates near hot processes → we model radiant output and shields, and report WBGT, not air temperature alone.",
  ],
  [
    "Venugopal et al., Int. J. Environ. Res. Public Health 13(1):89, 2016 — doi:10.3390/ijerph13010089",
    "18 Indian workplaces, 442 workers",
    "82% of workers exposed above recommended WBGT in the hotter season, 42% in the cooler season; heavy-workload workers reported more heat illness and productivity loss.",
    "Exposure is seasonal → we drive the model with real hot-season weather and report minutes over the WBGT limit.",
  ],
  [
    "ACGIH TLV / ISO 7243 WBGT action limits",
    "Reference standard",
    "Acclimatised workers, continuous work: ≈26 °C WBGT for heavy and ≈28 °C for moderate work.",
    "Our exposure limits (26 / 28 °C) in every report.",
  ],
];

const hot38 = WEATHER_SEASON.filter((d) => d.max >= 38).length;
const seasonMax = Math.max(...WEATHER_SEASON.map((d) => d.max));
const c = calibration;
const fmt = (v: number, d = 2) => v.toFixed(d);

export default function EvidencePage() {
  return (
    <main className="l-page">
      <div className="l-wrap">
        <PageHead
          eyebrow="Data & calibration"
          title="What's real, what's published, what's synthetic"
          lede="We have no sensors in the plant yet, and no open dataset of Indian shop-floor heat exists. So the demo stands on three clearly labelled layers: real outdoor weather, WBGT that researchers measured section by section in real foundries (which we hold the model against), and a synthetic logger file that proves the calibration procedure works."
        >
          <span className="l-chip on">REAL · ERA5 hourly weather</span>
          <span className="l-chip">PUBLISHED · Indian WBGT studies</span>
          <span className="l-chip">SYNTHETIC · demo loggers</span>
        </PageHead>

        <section className="l-sec">
          <div className="l-prose">
            <h2>1 · Real outdoor weather (Coimbatore, hot season 2024)</h2>
            <p>
              Every plan room in <Link href="/simulate">/simulate</Link> can be driven by real hourly weather instead of a textbook curve.
              Source: {WEATHER_SOURCE}. Between 1 March and 31 May 2024 the area reached ≥ 38 °C on <strong>{hot38} days</strong>; the season
              peak was <strong>{seasonMax.toFixed(1)} °C</strong>. We use two design days: the hottest (29 Apr) and a hot-and-humid one (2 May),
              which is worse for heat stress because sweat evaporates less.
            </p>
          </div>
          <div style={{ maxWidth: 600, marginTop: 14 }}><WeatherChart /></div>
          <div className="l-table-wrap" style={{ marginTop: 14 }}>
            <table className="l-table">
              <thead><tr><th>Design day</th><th>Min / max °C</th><th>Afternoon humidity ratio</th><th>Use</th></tr></thead>
              <tbody>
                {WEATHER_DAYS.map((d) => (
                  <tr key={d.id}><td>{d.label}</td><td>{d.tMin.toFixed(1)} / {d.tMax.toFixed(1)}</td><td>{d.wGkg} g/kg</td>
                    <td>{d.id === "2024-05-02" ? "Default for plan rooms and calibration" : "Hottest-day check"}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="l-note">This is outdoor reanalysis data for the area, not a measurement inside any plant.</p>
        </section>

        <section className="l-sec">
          <div className="l-prose">
            <h2>2 · Published measurements from Indian industry</h2>
            <p>Peer-reviewed field studies that measured WBGT in Indian hot-process workplaces. We use them as benchmarks for the size of the problem — not as data for this plant.</p>
          </div>
          <div className="l-table-wrap">
            <table className="l-table">
              <thead><tr><th>Source</th><th>Setting</th><th>What was measured</th><th>How VentTwin uses it</th></tr></thead>
              <tbody>{STUDIES.map(([a, b, d, e]) => <tr key={a}><td>{a}</td><td>{b}</td><td>{d}</td><td>{e}</td></tr>)}</tbody>
            </table>
          </div>
          <div className="l-prose" style={{ marginTop: 14 }}>
            <p>
              <strong>Sanity check against those studies.</strong> Our model of the traced production hall ({c.zone}, {c.dayLabel},
              {" "}{String(c.startHour).padStart(2, "0")}:00–{String(c.startHour + c.hours).padStart(2, "0")}:00, no mechanical ventilation) gives a peak
              workstation WBGT of <strong>{c.wbgt.calibrated.peak} °C</strong>, with <strong>{c.wbgt.calibrated.pctOver28}%</strong> of worker-minutes
              above the 28 °C moderate-work limit and <strong>{c.wbgt.calibrated.pctOver26}%</strong> above 26 °C. That is the same picture
              the field studies report for hot-season Indian industry — most readings above the limit. It is a plausibility check, not validation.
            </p>
          </div>
        </section>

        <section className="l-sec">
          <div className="l-prose">
            <h2>3 · Calibration, proven on synthetic loggers</h2>
            <p>
              Before trusting the model on a real plant, it must be fitted to that plant&apos;s sensors. We tested the procedure with an
              {" "}<em>identical-twin experiment</em>: a hidden &quot;true&quot; run with every heat load ×{c.hiddenMultiplier} wrote a logger file
              (5-minute readings, ±0.3 K noise, one node biased +0.25 K). The calibration script never sees the hidden value. It fits one
              parameter — a multiplier on all equipment heat — on {c.nodes.filter((n) => !n.heldOut).map((n) => n.id).join(", ")}, and is
              scored on the held-out node {c.heldSeries.node}.
            </p>
          </div>
          <div style={{ maxWidth: 600, marginTop: 14 }}><CalibrationChart data={c} /></div>
          <div className="l-table-wrap" style={{ marginTop: 14 }}>
            <table className="l-table">
              <thead><tr><th /><th>Heat multiplier</th><th>RMSE, fitted nodes</th><th>RMSE, held-out node</th></tr></thead>
              <tbody>
                <tr><td>Hidden truth</td><td>×{c.hiddenMultiplier}</td><td>—</td><td>—</td></tr>
                <tr><td>Model with default loads</td><td>×1.00</td><td>{fmt(c.rmse.defaultFit)} K</td><td>{fmt(c.rmse.defaultHeld)} K</td></tr>
                <tr><td>Model after calibration</td><td>×{c.best}</td><td>{fmt(c.rmse.calibratedFit)} K</td><td>{fmt(c.rmse.calibratedHeld)} K</td></tr>
                {c.sweep.map((r) => <tr key={r.m}><td>sweep</td><td>×{r.m.toFixed(2)}</td><td>{fmt(r.fit)} K</td><td>{fmt(r.held)} K</td></tr>)}
              </tbody>
            </table>
          </div>
          <div className="l-prose" style={{ marginTop: 14 }}>
            <p>
              <strong>What this shows:</strong> the procedure recovers the hidden heat load to within about {Math.round(Math.abs(c.best - (c.hiddenMultiplier ?? c.best)) / (c.hiddenMultiplier ?? 1) * 100)}% from noisy, biased
              loggers, and the error on a node it never saw drops to about the sensor noise (0.3 K). The small overshoot comes from the
              logger we biased by +0.25 K — which is why the site plan co-locates every logger for a day to remove offsets before calibrating.
              {" "}<strong>What it does not show:</strong> that the physics matches a real plant —
              the truth here came from the same model. That test needs real loggers.
            </p>
            <h3>Bring real loggers</h3>
            <p>
              Any logger that exports CSV works (HOBO, Elitech, an ESP32 + SHT40 node). Format: <code>timestamp,node,temp_c,rh_pct</code> with
              {" "}<code>2024-05-02 10:05,N1,38.42,31</code>. Then:
            </p>
            <pre className="l-code">npx tsx scripts/calibrate.ts --loggers plant-loggers.csv --zone p-prod --day 2024-05-02 --start 10 --hours 4</pre>
            <p>
              Download the <a href={`/reference/demo-loggers-${c.day}.csv`}>synthetic demo logger file</a> to see the format.
              It is marked SYNTHETIC in its header.
            </p>
          </div>
        </section>

        <CtaBand
          title="Run it on the plant drawing"
          body="Open the production hall traced from your drawing, driven by the real 2 May 2024 weather, and switch on the proposed extracts while it runs."
          actions={[{ href: "/simulate", label: "Simulate the plant" }, { href: "/method", label: "Method & jury Q&A", variant: "ghost" }]}
        />
      </div>
    </main>
  );
}
