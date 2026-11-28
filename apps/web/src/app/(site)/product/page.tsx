import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import { PageHead, CtaBand } from "@/components/harness/PageParts";

export const metadata: Metadata = { title: "Product" };

const TEAMS: [string, string][] = [
  ["Structure & Geometry", "Walls, slab, ceiling height, room boundaries and the scale of the drawing."],
  ["Equipment & Heat Sources", "Machines, ovens, presses, racks — footprint, height and likely heat load."],
  ["Openings & Obstructions", "Doors, windows, louvers, gaps and whatever blocks a path or an airflow."],
  ["Ventilation Systems", "Extract fans, supply inlets, ducts, hoods and their positions."],
  ["Materials & Surfaces", "Floor, wall and ceiling finish, glass, and surface clues that identify zones."],
  ["Safety & Navigation", "Walkable routes, hazards, exit paths and where a person can actually stand."],
];

function Section({
  id,
  eyebrow,
  title,
  children,
}: {
  id?: string;
  eyebrow: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="l-sec l-split" style={{ scrollMarginTop: 28 }}>
      <div>
        <p className="l-eyebrow">{eyebrow}</p>
        <h2 className="l-h2 l-h2-sm" style={{ marginTop: 14 }}>
          {title}
        </h2>
      </div>
      <div className="l-prose">
        {children}
      </div>
    </section>
  );
}

export default function ProductPage() {
  return (
    <main className="l-page">
      <div className="l-wrap">
        <PageHead
          eyebrow="Product"
          title="A twin you can walk, measure and argue with"
          lede="VentTwin turns one drawing and a handful of photos into a metric 3D reconstruction, then layers ventilation analysis on top of it. This page describes exactly what each layer does — and where the model stops."
        />
        <div className="l-actions">
          <Link href="/app" className="l-btn l-btn-light">
            Open the plant twin
          </Link>
          <Link href="/docs" className="l-btn l-btn-ghost">
            Run it yourself
          </Link>
        </div>

        <div className="l-grid l-grid-3 l-sec-sm">
          {[
            ["Reconstruct", "Drawing + photos → metric scene graph in about a minute."],
            ["Walk", "First-person twin with collision, doors and overlays."],
            ["Decide", "Hotspots, ACH, placement search and a per-zone report."],
          ].map(([title, body]) => (
            <div key={title} className="l-tile">
              <h3>{title}</h3>
              <p>{body}</p>
            </div>
          ))}
        </div>

        <figure className="l-figure l-sec-sm">
          <Image
            src="/media/twin-plan.jpg"
            alt="Ceiling-on render of the demo plant geometry — halls, racks and equipment traced from a vector floor plan"
            width={1600}
            height={1000}
            className="aspect-[16/9] w-full object-cover"
          />
          <figcaption>
            <span>Actual render · BEC Chemicals factory · geometry traced from the vector PDF.</span>
            <span>ceiling on · 4-pt footprint</span>
          </figcaption>
        </figure>

        <Section id="pipeline" eyebrow="01 · Reconstruction" title="Six specialist teams, one scene graph">
          <p>
            The pipeline is explicit about who reads what. Gemini Vision surveys the floor plan first; each of
            the six teams then reads the tagged walkthrough photos against that survey, in parallel, as separate
            asyncio tasks.
          </p>
          <div className="l-grid l-grid-2" style={{ marginTop: 24 }}>
            {TEAMS.map(([name, body]) => (
              <div key={name} className="l-tile">
                <span className="l-label">{name}</span>
                <p>{body}</p>
              </div>
            ))}
          </div>
          <p>
            A consensus synthesis engine merges the six outputs into one scene graph: Y-up, metres, one coordinate
            frame for the whole floor. Disagreements are resolved against the drawing, not averaged blindly. If a
            team cannot see its subject in a photo, it says so instead of inventing geometry.
          </p>
        </Section>

        <Section id="twin" eyebrow="02 · The twin" title="What you can actually do inside it">
          <ul>
            <li><strong>Walk</strong> at human scale with collision and a ceiling toggle, or drop to a floor-plan overview.</li>
            <li><strong>Open doors</strong> — 53 traced doors swing with real geometry, not as decoration.</li>
            <li><strong>Move equipment</strong> — place a rack and watch the flow field and hotspots respond on the same screen.</li>
            <li><strong>Check assumptions</strong> — each overlay shows its own inputs, so a number can be traced back.</li>
          </ul>
          <p>
            The demo plant is a chemicals factory floor traced from its vector PDF at a measured scale:
            107 zones, 1,015 walls, 66 machines, 53 doors. The reconstruction is built from the drawing and
            photos only — no plant access, no laser scan.
          </p>
        </Section>

        <Section id="airflow" eyebrow="03 · Ventilation" title="A flow solver you can interrogate, not a CFD claim">
          <p>
            Airflow is computed on a screen-space flow field over the plant layout: all machines are obstacles,
            and warm air moves from hot regions toward openings and extract points. Flow lines, arrows and
            stagnation dots are drawn from that field. Doorway exchange uses a buoyancy relation:
          </p>
          <div className="l-code">q = ⅓ · C_d · W · H^1.5 · √(g · ΔT / T)</div>
          <p>
            A still-air hotspot is any region below <strong>0.25 m/s</strong>. The flow advisor searches
            eight bearings × four radii for a fan position, runs 26–60 candidate solves in roughly 0.2 s, and
            ranks placements by how much still air they clear.
          </p>
          <p>
            This is a fast screen solver for planning conversations. It is <strong>not CFD</strong> and has not
            been validated against measured velocities. The intended production path is an OpenFOAM run on the
            same scene graph — that work is not done and is not claimed.
          </p>
        </Section>

        <Section id="sensing" eyebrow="04 · Monitoring" title="A sensing loop that runs end to end">
          <p>
            The write-up&apos;s monitoring route is built as a testbed: ten nodes publish ESP32-format payloads
            on MQTT, a Node service ingests them into Postgres (PGlite), rules evaluate stored rows, and a
            controller drives fan state with hysteresis and a safety interlock.
          </p>
          <div className="l-grid l-grid-2" style={{ marginTop: 24 }}>
            {[
              ["Hotspot", "Above 34.0 °C for at least 10% of the 480 occupied shift minutes, in at least two shifts."],
              ["Fan control", "On at 33.5 °C, off at 32.0 °C, on the mean of three worker-level nodes at 1.2 m."],
              ["Interlock", "A mandatory extract fan cannot be stopped during an occupied shift, via API or relay."],
              ["Override", "Manual boost or stop with a 60-minute TTL, then back to automatic control."],
              ["ACH", "Mean velocity × openings area × 3600 / volume; reported unavailable below 8 grid points."],
              ["Energy", "On-minutes × rated 0.75 kW, summed per shift."],
            ].map(([term, body]) => (
              <div key={term} className="l-tile">
                <span className="l-label">{term}</span>
                <p>{body}</p>
              </div>
            ))}
          </div>
          <p>
            The readings are generated by a physical model, compressed so one second equals 30 simulated
            minutes. The plumbing, the rules and the controller are real software with nine passing tests.
          </p>
        </Section>

        <Section id="status" eyebrow="05 · Status" title="The honest boundaries">
          <div className="l-grid l-grid-3" style={{ marginTop: 24 }}>
            {[
              {
                label: "Real",
                tone: "tone-ok",
                body: "MQTT broker, ingestion, Postgres schema, rule evaluation, controller, interlock, override, ACH, report generation, REST API, firmware sketch, UI.",
              },
              {
                label: "Modelled",
                tone: "tone-acc",
                body: "Node temperatures and humidity, fan effect sizes, the flow field, and the compressed clock. Every screen labels these as modelled or simulated.",
              },
              {
                label: "Open",
                tone: "tone-open",
                body: "CFD validation, on-site sensor deployment, automatic drawing calibration, certified design output. None of these is finished.",
              },
            ].map((item) => (
              <div key={item.label} className={"l-tile " + item.tone}>
                <span className="l-label">{item.label}</span>
                <p>{item.body}</p>
              </div>
            ))}
          </div>
          <p>
            The long-form evidence lives in <code>REAL-VS-SIMULATED.md</code> in the repository, and the
            boundary is repeated on every screen that shows a simulated number.
          </p>
        </Section>

        <CtaBand
          title="Walk the demo, then try it on one zone"
          body="The demo needs no setup. A pilot starts with your drawing, not ours."
          actions={[
            { href: "/app", label: "Open the plant twin" },
            { href: "/contact", label: "Start a pilot", variant: "ghost" },
          ]}
        />
      </div>
    </main>
  );
}
