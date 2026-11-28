import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import { PageHead } from "@/components/harness/PageParts";

export const metadata: Metadata = { title: "About" };

const STAGE = [
  ["Done", "tone-ok", "Reconstruction pipeline, twin viewer, doorway exchange, flow advisor, per-zone report, sensing testbed with rules and controller, nine passing tests."],
  ["In progress", "tone-acc", "Automatic drawing calibration (today the scale is set by hand per drawing), machine asset library, longer scenario studies."],
  ["Not started", "tone-open", "OpenFOAM validation, on-site sensor deployment, certified design output."],
];

const STACK = [
  ["Reconstruction", "Gemini Vision for the drawing survey and photo reading; six asyncio agent teams; consensus synthesis into one metric scene graph."],
  ["Twin", "React Three Fiber with a first-person controller, collision, traced doors and overlay layers."],
  ["Airflow", "Screen-space flow solver with obstacle-aware wakes, stagnation detection and a placement search."],
  ["Monitoring", "Aedes MQTT, Node ingestion, PGlite (Postgres), rule engine, fan controller with interlock and override."],
  ["Backend", "FastAPI + SQLite, WebSocket progress, REST scene and ventilation endpoints."],
  ["Tests & docs", "Nine passing rule tests, a three-command quickstart and a written real-vs-simulated boundary."],
];

export default function AboutPage() {
  return (
    <main className="l-page">
      <div className="l-wrap">
        <PageHead
          eyebrow="About"
          title="Ventilation decisions are made without seeing the room"
          lede="VentTwin is an early-stage prototype built around one narrow idea: if you can stand inside a faithful reconstruction of the plant, ventilation questions get cheaper to ask and harder to answer with a guess."
        />
        <div className="l-actions">
          <Link href="/app" className="l-btn l-btn-light">
            Open the plant twin
          </Link>
          <Link href="/product#status" className="l-btn l-btn-ghost">
            What is real
          </Link>
        </div>

        <div className="l-grid l-grid-2 l-sec-sm">
          <div className="l-box">
            <h2 className="l-h2 l-h2-sm">Why it exists</h2>
            <div className="l-prose" style={{ marginTop: 18 }}>
              <p>
                Most industrial ventilation decisions arrive as a drawing question: where does the fan go, does
                this rack block the aisle, is the extract hood still over the heat. The people who ask are plant
                engineers and EHS leads — not simulation specialists.
              </p>
              <p>
                A full CFD study answers one scenario well, weeks later. A spreadsheet answers instantly and
                wrongly. The gap in between is a reconstruction you can walk, annotate and re-run while the
                meeting is still happening.
              </p>
              <p>
                So the product is deliberately unglamorous: get the geometry right, state the assumptions, and
                make every number traceable back to an input.
              </p>
            </div>
          </div>
          <div className="l-box">
            <h2 className="l-h2 l-h2-sm">Where the project stands</h2>
            <div className="l-grid" style={{ marginTop: 22 }}>
              {STAGE.map(([label, tone, body]) => (
                <div key={label} className={"l-tile " + tone}>
                  <span className="l-label">{label}</span>
                  <p>{body}</p>
                </div>
              ))}
            </div>
            <p className="l-hint" style={{ marginTop: 18 }}>
              last reviewed · November 2026 · prototype build
            </p>
          </div>
        </div>

        <section className="l-sec">
          <p className="l-eyebrow">Built from</p>
          <h2 className="l-h2 l-h2-sm" style={{ marginTop: 14 }}>
            How it is built
          </h2>
          <div className="l-grid l-grid-3" style={{ marginTop: 32 }}>
            {STACK.map(([title, body]) => (
              <div key={title} className="l-tile">
                <span className="l-label">{title}</span>
                <p>{body}</p>
              </div>
            ))}
            <div className="l-tile media">
              <Image
                src="/media/twin-overview.jpg"
                alt="Demo chemicals plant rendered as a digital twin, with airflow overlay"
                width={1920}
                height={1200}
              />
              <div className="cap">
                <span className="l-label">Demo plant</span>
                107 zones · 1,015 walls · 66 machines · 53 doors, traced from the vector PDF at a measured
                scale.
              </div>
            </div>
          </div>
        </section>

        <section className="l-sec">
          <div className="l-grid l-grid-2" style={{ alignItems: "start" }}>
            <div>
              <p className="l-eyebrow">Commitments</p>
              <h2 className="l-h2 l-h2-sm" style={{ marginTop: 14 }}>
                What we will not claim
              </h2>
              <p className="l-sub" style={{ marginTop: 18 }}>
                You will not find customer logos, testimonials or usage numbers on this site, because there is
                no customer base to quote yet. What exists is a working prototype, a demo plant and a stated set
                of limits.
              </p>
            </div>
            <ul className="l-list">
              {[
                "No “trusted by” strip. There are no deployments to trust yet.",
                "No invented accuracy figures. The reconstruction is metric from the drawing; objects are approximate.",
                "No CFD claims. The flow solver is fast and unvalidated; OpenFOAM is the planned path.",
                "No fabricated sensor data. The testbed says plainly that its readings are modelled.",
              ].map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        </section>

        <div className="l-cta">
          <div>
            <h2>Questions, criticism or a drawing to try</h2>
            <p>The pilot brief on the contact page takes a minute.</p>
          </div>
          <div className="l-cta-actions">
            <Link href="/contact" className="l-btn l-btn-light">
              Contact
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
