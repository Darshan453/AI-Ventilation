import Link from "next/link";
import type { Metadata } from "next";
import { CtaBand, PageHead } from "@/components/harness/PageParts";
import { CalibrationChart, WeatherChart } from "@/components/thermal/EvidenceCharts";
import { BenchmarkChartLazy as BenchmarkChart } from "@/components/site/BenchmarkChartLazy";
import benchmark from "@/lib/thermal/reference/benchmark.json";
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
    "Sharma et al., Work 2025 — doi:10.1177/10519815241289664",
    "Small-scale foundries, Northern India",
    "WBGT 33.54 ± 0.78 °C in the furnace section and 32.93 ± 0.66 °C in metal pouring, both above permissible limits; 90% / 86.7% of workers there reported thermal discomfort.",
    "Section-by-section benchmark for the pilot bay (table in §3).",
  ],
  [
    "Jafari et al., Int. J. Biometeorology 64, 2020 — doi:10.1007/s00484-020-01874-4",
    "Foundry vs CNC machining unit, July, 10:00–14:00",
    "Mean WBGT 32.97 ± 3.22 °C at foundry workstations vs 22.5 ± 2.16 °C in the CNC unit.",
    "Whole-bay benchmark; confirms the hot-process vs machining contrast.",
  ],
  [
    "ACGIH TLV / ISO 7243 WBGT action limits",
    "Reference standard",
    "Acclimatised workers, continuous work: ≈26 °C WBGT for heavy and ≈28 °C for moderate work.",
    "Our exposure limits (26 / 28 °C) in every report.",
  ],
];

// Published field measurements (WBGT, °C) — other plants, used as an external benchmark.
const MEASURED: Record<string, { value: string; lo: number; hi: number; src: string }> = {
  N1: { value: "33.5 ± 0.8", lo: 33.54 - 2 * 0.784, hi: 33.54 + 2 * 0.784, src: "Sharma et al. 2025 — furnace section, small-scale foundries, Northern India" },
  N2: { value: "32.9 ± 0.7", lo: 32.93 - 2 * 0.663, hi: 32.93 + 2 * 0.663, src: "Sharma et al. 2025 — metal pouring section" },
};
const BAY = { value: "33.0 ± 3.2", lo: 32.97 - 3.22, hi: 32.97 + 3.22, src: "Jafari et al. 2020 — foundry unit workstations, July, 10:00–14:00 (Iran)" };
const [bm2May, bm29Apr] = benchmark.days;
const bayMean = (d: typeof bm2May) => d.nodes.reduce((a, n) => a + n.wbgtMean, 0) / d.nodes.length;
const verdict = (v: number, lo: number, hi: number) =>
  v >= lo && v <= hi ? "Within the measured band" : v > hi ? `Model ${(v - hi).toFixed(1)} K above the band` : `Model ${(lo - v).toFixed(1)} K below the band`;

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
          <span className="l-chip">MEASURED · published foundry WBGT by section</span>
          <span className="l-chip">SYNTHETIC · demo loggers</span>
        </PageHead>

        <section className="l-sec">
          <div className="l-prose">
            <h2>1 · Real outdoor weather (Coimbatore, hot season 2024)</h2>
            <p>
              The whole-plant simulation in the <Link href="/app">plant twin</Link> is driven by real hourly weather instead of a textbook curve.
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
            <h2>2 · Published measurements from hot-process industry</h2>
            <p>Peer-reviewed field studies that measured WBGT in foundries and steel plants, mostly in India. We use them as benchmarks for the size of the problem — not as data for this plant.</p>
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
            <h2>3 · Model vs measured foundry data</h2>
            <p>
              Our pilot melt &amp; pour bay model is a representative foundry, so we can hold it against
              WBGT that researchers measured in the same sections of real foundries. We ran the model&apos;s baseline (existing fans on, no
              shields) on the real Coimbatore weather, {String(benchmark.startHour).padStart(2, "0")}:00–{String(benchmark.startHour + benchmark.hours).padStart(2, "0")}:00
              — the window most field studies measure in — and compared section by section. Band = published mean ± 2 SD.
            </p>
          </div>
          <div className="l-table-wrap" style={{ marginTop: 14, padding: 16 }}>
            <BenchmarkChart height={240} />
          </div>
          <div className="l-table-wrap" style={{ marginTop: 14 }}>
            <table className="l-table">
              <thead><tr><th>Section (pilot node)</th><th>Measured WBGT, °C (other plants)</th><th>Model · 2 May 2024</th><th>Model · 29 Apr 2024</th><th>Result</th></tr></thead>
              <tbody>
                {bm2May.nodes.map((n, i) => {
                  const m = MEASURED[n.id], o = bm29Apr.nodes[i];
                  return (
                    <tr key={n.id}>
                      <td>{n.label} ({n.id})</td>
                      <td>{m ? <>{m.value}<br /><small>{m.src}</small></> : <small>Lower than melting/pouring in the studies above; no section value used</small>}</td>
                      <td>{n.wbgtMean.toFixed(1)} ± {n.wbgtSd.toFixed(1)}</td>
                      <td>{o.wbgtMean.toFixed(1)} ± {o.wbgtSd.toFixed(1)}</td>
                      <td>{m ? verdict(n.wbgtMean, m.lo, m.hi) : "Ranking only"}</td>
                    </tr>
                  );
                })}
                <tr>
                  <td><strong>Whole bay</strong> (mean of 5 workstations)</td>
                  <td>{BAY.value}<br /><small>{BAY.src}</small></td>
                  <td>{bayMean(bm2May).toFixed(1)}</td><td>{bayMean(bm29Apr).toFixed(1)}</td>
                  <td>{verdict(bayMean(bm2May), BAY.lo, BAY.hi)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div className="l-prose" style={{ marginTop: 14 }}>
            <p>
              <strong>Reading it honestly.</strong> Pouring and the whole-bay average fall inside the measured bands, and the model ranks
              sections the way the studies do (furnace &gt; pouring &gt; moulding &gt; fettling). At the furnace operator the model runs
              1.5–2.5 K above the mean Sharma et al. measured in small-scale foundries (up to ~1 K beyond their ±2 SD band) — our assumed furnace radiant output and operator
              distance are the likely cause, and they are exactly the inputs a site calibration fits. These are different plants, climates and
              seasons, so this is a benchmark for the right magnitude and ranking, not a validation for any specific plant.
            </p>
          </div>
        </section>

        <section className="l-sec">
          <div className="l-prose">
            <h2>4 · Calibration, proven on synthetic loggers</h2>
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
          actions={[{ href: "/app", label: "Open the plant twin" }, { href: "/method", label: "Method & jury Q&A", variant: "ghost" }]}
        />
      </div>
    </main>
  );
}
