import Link from "next/link";
import type { Metadata } from "next";
import PageIntro from "@/components/site/PageIntro";

export const metadata: Metadata = { title: "About" };

const STAGE = [
  ["Done", "ok", "Reconstruction pipeline, twin viewer, doorway exchange, flow advisor, per-zone report, sensing testbed with rules and controller, nine passing tests."],
  ["In progress", "amber", "Automatic drawing calibration (today the scale is set by hand per drawing), machine asset library, longer scenario studies."],
  ["Not started", "faint", "OpenFOAM validation, on-site sensor deployment, certified design output."],
];

const STACK = [
  ["Reconstruction", "Gemini Vision for the drawing survey and photo reading; six asyncio agent teams; consensus synthesis into one metric scene graph."],
  ["Twin", "React Three Fiber with a first-person controller, collision, traced doors and overlay layers."],
  ["Airflow", "Screen-space flow solver with obstacle-aware wakes, stagnation detection and a placement search."],
  ["Monitoring", "Aedes MQTT, Node ingestion, PGlite (Postgres), rule engine, fan controller with interlock and override."],
  ["Backend", "FastAPI + SQLite, WebSocket progress, REST scene and ventilation endpoints."],
];

export default function AboutPage() {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 pb-16 pt-6">
      <PageIntro
        eyebrow="about"
        title="Ventilation decisions are made without seeing the room"
        lede="VentTwin is an early-stage prototype built around one narrow idea: if you can stand inside a faithful reconstruction of the plant, ventilation questions get cheaper to ask and harder to answer with a guess."
      >
        <Link href="/projects/prj_ddbc7ce812" className="btn btn-amber">
          Open the demo twin
        </Link>
        <Link href="/product#status" className="btn">
          What is real
        </Link>
      </PageIntro>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1.05fr_0.95fr]">
        <div className="panel p-6">
          <h2 className="text-[19px] font-semibold tracking-tight">Why it exists</h2>
          <div className="prose-site">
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
        <div className="panel p-6">
          <h2 className="text-[19px] font-semibold tracking-tight">Where the project stands</h2>
          <div className="mt-4 grid gap-2.5">
            {STAGE.map(([label, tone, body]) => (
              <div
                key={label}
                className="rounded-lg border border-[rgba(148,163,184,0.1)] bg-[rgba(255,255,255,0.02)] px-4 py-3"
                style={{
                  borderLeft: `2px solid ${
                    tone === "ok" ? "var(--ok)" : tone === "amber" ? "var(--amber)" : "#3a4a5a"
                  }`,
                }}
              >
                <div className="mono text-[9.5px] uppercase tracking-[0.16em] text-[var(--faint)]">{label}</div>
                <div className="mt-1.5 text-[12px] leading-5 text-[var(--muted)]">{body}</div>
              </div>
            ))}
          </div>
          <p className="mono mt-4 text-[10px] leading-5 text-[var(--faint)]">
            last reviewed · November 2026 · prototype build
          </p>
        </div>
      </div>

      <section className="mt-10">
        <h2 className="text-[23px] font-semibold tracking-tight">How it is built</h2>
        <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {STACK.map(([title, body]) => (
            <div key={title} className="panel p-4">
              <div className="mono text-[9.5px] uppercase tracking-[0.14em] text-[var(--amber)]">{title}</div>
              <div className="mt-1.5 text-[12px] leading-5 text-[var(--muted)]">{body}</div>
            </div>
          ))}
          <div className="relative overflow-hidden rounded-xl border border-[rgba(148,163,184,0.14)]">
            <Image
              src="/media/twin-overview.jpg"
              alt="Demo chemicals plant rendered as a digital twin, with airflow overlay"
              width={1920}
              height={1200}
              className="aspect-[4/3] w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#04070b] via-[#04070b]/35 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 p-4">
              <div className="mono text-[9.5px] uppercase tracking-[0.14em] text-[var(--cyan)]">Demo plant</div>
              <div className="mt-1 text-[12px] leading-5 text-[#dbe7f1]">
                107 zones · 1,015 walls · 66 machines · 53 doors, traced from the vector PDF at a measured
                scale.
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="band mt-10 grid gap-6 p-7 lg:grid-cols-[0.9fr_1.1fr]">
        <div>
          <div className="eyebrow">commitments</div>
          <h2 className="mt-2 text-[23px] font-semibold tracking-tight">What we will not claim</h2>
          <p className="mt-3 text-[12.5px] leading-6 text-[var(--muted)]">
            You will not find customer logos, testimonials or usage numbers on this site, because there is no
            customer base to quote yet. What exists is a working prototype, a demo plant and a stated set of
            limits.
          </p>
        </div>
        <ul className="grid gap-2.5">
          {[
            "No “trusted by” strip. There are no deployments to trust yet.",
            "No invented accuracy figures. The reconstruction is metric from the drawing; objects are approximate.",
            "No CFD claims. The flow solver is fast and unvalidated; OpenFOAM is the planned path.",
            "No fabricated sensor data. The testbed says plainly that its readings are modelled.",
          ].map((item) => (
            <li
              key={item}
              className="flex gap-2.5 rounded-lg border border-[rgba(148,163,184,0.1)] bg-[rgba(255,255,255,0.02)] px-4 py-3 text-[12px] leading-5 text-[var(--muted)]"
            >
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-[var(--amber)]" aria-hidden />
              {item}
            </li>
          ))}
        </ul>
      </section>

      <div className="mt-10 flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-[21px] font-semibold tracking-tight">Questions, criticism or a drawing to try</h2>
          <p className="mt-1 text-[12.5px] text-[var(--muted)]">The pilot brief on the contact page takes a minute.</p>
        </div>
        <Link href="/contact" className="btn btn-amber shrink-0">
          Contact
        </Link>
      </div>
    </main>
  );
}
