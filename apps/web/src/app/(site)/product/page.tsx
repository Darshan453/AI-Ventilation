import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import PageIntro from "@/components/site/PageIntro";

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
    <section id={id} className="scroll-mt-24 border-t border-[rgba(148,163,184,0.09)] pt-9">
      <div className="eyebrow">{eyebrow}</div>
      <h2 className="mt-2 text-[23px] font-semibold tracking-tight">{title}</h2>
      <div className="prose-site mt-1 max-w-3xl">{children}</div>
    </section>
  );
}

export default function ProductPage() {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 pb-16 pt-6">
      <PageIntro
        eyebrow="product"
        title="A twin you can walk, measure and argue with"
        lede="VentTwin turns one drawing and a handful of photos into a metric 3D reconstruction, then layers ventilation analysis on top of it. This page describes exactly what each layer does — and where the model stops."
      >
        <Link href="/projects/prj_ddbc7ce812" className="btn btn-amber">
          Open the demo twin
        </Link>
        <Link href="/docs" className="btn">
          Run it yourself
        </Link>
      </PageIntro>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        {[
          ["Reconstruct", "Drawing + photos → metric scene graph in about a minute."],
          ["Walk", "First-person twin with collision, doors and overlays."],
          ["Decide", "Hotspots, ACH, placement search and a per-zone report."],
        ].map(([title, body]) => (
          <div key={title} className="panel p-4">
            <div className="text-[13.5px] font-semibold">{title}</div>
            <div className="mt-1 text-[11.5px] leading-5 text-[var(--muted)]">{body}</div>
          </div>
        ))}
      </div>

      <figure className="panel mt-4 overflow-hidden">
        <Image
          src="/media/twin-plan.jpg"
          alt="Ceiling-on render of the demo plant geometry — halls, racks and equipment traced from a vector floor plan"
          width={1600}
          height={1000}
          className="aspect-[16/9] w-full object-cover"
        />
        <figcaption className="flex flex-wrap items-center justify-between gap-2 border-t border-[rgba(148,163,184,0.1)] px-5 py-3">
          <span className="mono text-[9.5px] uppercase tracking-[0.14em] text-[var(--muted)]">
            actual render · BEC Chemicals factory · geometry traced from the vector PDF
          </span>
          <span className="mono text-[9.5px] uppercase tracking-[0.14em] text-[var(--faint)]">
            ceiling on · 4-pt footprint
          </span>
        </figcaption>
      </figure>

      <div className="mt-6 space-y-9">
        <Section id="pipeline" eyebrow="01 · reconstruction" title="Six specialist teams, one scene graph">
          <p>
            The pipeline is explicit about who reads what. Gemini Vision surveys the floor plan first; each of
            the six teams then reads the tagged walkthrough photos against that survey, in parallel, as separate
            asyncio tasks.
          </p>
          <div className="not-prose mt-4 grid gap-2 sm:grid-cols-2">
            {TEAMS.map(([name, body]) => (
              <div key={name} className="panel-soft px-4 py-3">
                <div className="mono text-[9.5px] uppercase tracking-[0.14em] text-[var(--amber)]">{name}</div>
                <div className="mt-1 text-[12px] leading-5 text-[var(--muted)]">{body}</div>
              </div>
            ))}
          </div>
          <p className="mt-4">
            A consensus synthesis engine merges the six outputs into one scene graph: Y-up, metres, one coordinate
            frame for the whole floor. Disagreements are resolved against the drawing, not averaged blindly. If a
            team cannot see its subject in a photo, it says so instead of inventing geometry.
          </p>
        </Section>

        <Section id="twin" eyebrow="02 · the twin" title="What you can actually do inside it">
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

        <Section id="airflow" eyebrow="03 · ventilation" title="A flow solver you can interrogate, not a CFD claim">
          <p>
            Airflow is computed on a screen-space flow field over the plant layout: all machines are obstacles,
            and warm air moves from hot regions toward openings and extract points. Flow lines, arrows and
            stagnation dots are drawn from that field. Doorway exchange uses a buoyancy relation:
          </p>
          <div className="code-block">q = ⅓ · C_d · W · H^1.5 · √(g · ΔT / T)</div>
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

        <Section id="sensing" eyebrow="04 · monitoring" title="A sensing loop that runs end to end">
          <p>
            The write-up&apos;s monitoring route is built as a testbed: ten nodes publish ESP32-format payloads
            on MQTT, a Node service ingests them into Postgres (PGlite), rules evaluate stored rows, and a
            controller drives fan state with hysteresis and a safety interlock.
          </p>
          <dl className="not-prose mt-4 grid gap-2 sm:grid-cols-2">
            {[
              ["Hotspot", "Above 34.0 °C for at least 10% of the 480 occupied shift minutes, in at least two shifts."],
              ["Fan control", "On at 33.5 °C, off at 32.0 °C, on the mean of three worker-level nodes at 1.2 m."],
              ["Interlock", "A mandatory extract fan cannot be stopped during an occupied shift, via API or relay."],
              ["Override", "Manual boost or stop with a 60-minute TTL, then back to automatic control."],
              ["ACH", "Mean velocity × openings area × 3600 / volume; reported unavailable below 8 grid points."],
              ["Energy", "On-minutes × rated 0.75 kW, summed per shift."],
            ].map(([term, body]) => (
              <div key={term} className="panel-soft px-4 py-3">
                <dt className="mono text-[9.5px] uppercase tracking-[0.14em] text-[var(--cyan)]">{term}</dt>
                <dd className="mt-1 text-[12px] leading-5 text-[var(--muted)]">{body}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4">
            The readings are generated by a physical model, compressed so one second equals 30 simulated
            minutes. The plumbing, the rules and the controller are real software with nine passing tests.
          </p>
        </Section>

        <Section id="status" eyebrow="05 · status" title="The honest boundaries">
          <div className="not-prose mt-2 grid gap-3 lg:grid-cols-3">
            {[
              {
                label: "Real",
                tone: "var(--ok)",
                body: "MQTT broker, ingestion, Postgres schema, rule evaluation, controller, interlock, override, ACH, report generation, REST API, firmware sketch, UI.",
              },
              {
                label: "Modelled",
                tone: "var(--amber)",
                body: "Node temperatures and humidity, fan effect sizes, the flow field, and the compressed clock. Every screen labels these as modelled or simulated.",
              },
              {
                label: "Open",
                tone: "var(--faint)",
                body: "CFD validation, on-site sensor deployment, automatic drawing calibration, certified design output. None of these is finished.",
              },
            ].map((item) => (
              <div
                key={item.label}
                className="panel-soft px-4 py-3.5"
                style={{ borderLeft: `2px solid ${item.tone}` }}
              >
                <div className="mono text-[9.5px] uppercase tracking-[0.16em]" style={{ color: item.tone }}>
                  {item.label}
                </div>
                <div className="mt-1.5 text-[12px] leading-5 text-[var(--muted)]">{item.body}</div>
              </div>
            ))}
          </div>
          <p className="mt-4">
            The long-form evidence lives in <code>REAL-VS-SIMULATED.md</code> in the repository, and the
            boundary is repeated on every screen that shows a simulated number.
          </p>
        </Section>
      </div>

      <div className="band mt-12 flex flex-col items-start justify-between gap-5 p-7 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-[21px] font-semibold tracking-tight">Walk the demo, then try it on one zone</h2>
          <p className="mt-1.5 max-w-xl text-[12.5px] leading-5 text-[var(--muted)]">
            The demo needs no setup. A pilot starts with your drawing, not ours.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Link href="/projects/prj_ddbc7ce812" className="btn btn-amber">
            Open demo twin
          </Link>
          <Link href="/contact" className="btn">
            Start a pilot
          </Link>
        </div>
      </div>
    </main>
  );
}
