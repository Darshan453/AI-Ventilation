import Image from "next/image";
import Link from "next/link";

const NUMBERS: [string, string][] = [
  ["107", "zones"],
  ["1,015", "walls traced"],
  ["66", "machines"],
  ["53", "doors"],
  ["10", "sensing nodes"],
  ["9/9", "tests passing"],
];

const STEPS: [string, string, string][] = [
  ["01", "Survey", "A vector PDF floor plan plus 5–6 interior photos per area, tagged by location."],
  ["02", "Extract", "Vision models read walls, openings, machines, people traffic and surfaces from each source."],
  ["03", "Synthesize", "Six specialist agent teams run in parallel; a consensus engine fuses their findings into one metric scene graph."],
  ["04", "Walk", "You step inside the twin: first-person movement, collision, doors that open, and ventilation overlays."],
];

export default function HomePage() {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 pb-16 pt-6">
      {/* hero */}
      <section className="panel relative overflow-hidden px-6 pb-8 pt-9 sm:px-9 sm:pb-10">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(760px_300px_at_88%_-10%,rgba(53,201,216,0.1),transparent_62%)]" />
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(520px_260px_at_0%_110%,rgba(245,165,36,0.07),transparent_65%)]" />

        <div className="relative grid gap-7 lg:grid-cols-[1.02fr_0.98fr] lg:items-center">
          <div>
            <div className="eyebrow">industrial ventilation planning · digital twin</div>
            <h1 className="mt-3 text-[34px] font-semibold leading-[1.12] tracking-[-0.02em] sm:text-[42px]">
              Plan ventilation inside a walkable twin of the plant.
            </h1>
            <p className="lede mt-4 text-[15px]">
              VentTwin rebuilds an industrial floor from a drawing and a handful of photos, then lets you walk
              it, place equipment, trace airflow and test whether the extract actually reaches the hot spots —
              before anything is bought or bolted down.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-2.5">
              <Link href="/projects/prj_ddbc7ce812" className="btn btn-amber">
                Open the demo twin
              </Link>
              <Link href="/product" className="btn">
                How it works
              </Link>
            </div>
            <div className="mt-6 flex flex-wrap gap-1.5">
              <span className="chip">floor plan + photos</span>
              <span className="chip">6 specialist agent teams</span>
              <span className="chip">53 traced doors</span>
              <span className="chip">runs on one machine</span>
            </div>
          </div>

          <figure className="relative overflow-hidden rounded-xl border border-[rgba(148,163,184,0.18)] shadow-[0_32px_80px_-36px_rgba(0,0,0,0.9)]">
            <Image
              src="/media/twin-overview.jpg"
              alt="Isometric render of the demo chemicals plant with airflow overlay, traced from its floor plan"
              width={1920}
              height={1200}
              priority
              className="aspect-[16/10] w-full object-cover"
            />
            <div className="pointer-events-none absolute inset-0 rounded-xl ring-1 ring-inset ring-white/[0.06]" />
            <figcaption className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-3 bg-gradient-to-t from-[#04070b]/90 via-[#04070b]/50 to-transparent px-3.5 pb-3 pt-8">
              <span className="mono text-[9px] uppercase tracking-[0.14em] text-[#e4edf5]">
                demo plant · rack hall · actual render
              </span>
              <span className="chip chip-amber hidden sm:inline-flex">107 zones</span>
            </figcaption>
          </figure>
        </div>

        <div className="num-grid relative mt-8">
          {NUMBERS.map(([value, label]) => (
            <div key={label} className="num-cell">
              <div className="mono">{value}</div>
              <div className="mono mt-1.5 text-[9px] uppercase leading-4 tracking-[0.12em] text-[var(--faint)]">
                {label}
              </div>
            </div>
          ))}
        </div>
        <div className="mono relative mt-3 text-[10px] text-[var(--faint)]">
          demo plant, measured from its reconstruction — not a benchmark or a customer result
        </div>
      </section>

      {/* problem / approach */}
      <section className="mt-4 grid gap-4 lg:grid-cols-[0.95fr_1.05fr]">
        <div className="panel p-6">
          <h2 className="text-[19px] font-semibold tracking-tight">Ventilation is still planned on paper</h2>
          <div className="prose-site">
            <p>
              A layout change moves a heat source. A new extraction hood changes the pressure balance. Today
              that gets evaluated on a 2D drawing, in a spreadsheet, or by a specialist study that takes weeks
              and answers one scenario.
            </p>
            <ul>
              <li>Nobody can stand inside the proposal and see what it will feel like.</li>
              <li>Doorway exchange, dead corners and short-circuiting are invisible on a plan.</li>
              <li>Comparing two fan positions usually means two separate reports.</li>
            </ul>
          </div>
        </div>
        <div className="panel p-6">
          <h2 className="text-[19px] font-semibold tracking-tight">What the twin gives you instead</h2>
          <div className="mt-4 grid gap-2.5">
            {[
              ["Walk", "First-person view of the real layout, at real dimensions, with doors and obstacles."],
              ["Measure", "Zone temperatures, air changes per hour, and still-air regions computed on the twin."],
              ["Test", "Move a rack, switch a fan, compare scenarios, and watch the effect on the same screen."],
              ["Report", "A per-zone ventilation report with the assumptions written next to the numbers."],
            ].map(([title, body], index) => (
              <div key={title} className="flex gap-3 rounded-lg border border-[rgba(148,163,184,0.09)] px-3.5 py-3">
                <div className="mono w-5 shrink-0 pt-0.5 text-[10px] text-[var(--amber)]">
                  {String(index + 1).padStart(2, "0")}
                </div>
                <div>
                  <div className="text-[13px] font-semibold">{title}</div>
                  <div className="mt-0.5 text-[12px] leading-5 text-[var(--muted)]">{body}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* pipeline */}
      <section className="mt-12">
        <div className="flex items-end justify-between gap-4">
          <div>
            <div className="eyebrow">from drawing to twin</div>
            <h2 className="mt-2 text-[23px] font-semibold tracking-tight">Four steps, about a minute of compute</h2>
          </div>
          <Link href="/product#pipeline" className="mono hidden text-[10.5px] uppercase tracking-[0.12em] text-[var(--amber)] sm:block">
            pipeline detail →
          </Link>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map(([num, title, body]) => (
            <div key={num} className="panel p-4">
              <div className="mono text-[10px] text-[var(--amber)]">{num}</div>
              <div className="mt-2 text-[13.5px] font-semibold">{title}</div>
              <div className="mt-1.5 text-[11.5px] leading-5 text-[var(--muted)]">{body}</div>
            </div>
          ))}
        </div>
      </section>

      {/* honesty band */}
      <section className="band mt-12 grid gap-6 p-6 sm:p-8 lg:grid-cols-[0.9fr_1.1fr]">
        <div>
          <div className="eyebrow">evidence</div>
          <h2 className="mt-2 text-[23px] font-semibold tracking-tight">What is real, and what is modelled</h2>
          <p className="mt-3 text-[13px] leading-6 text-[var(--muted)]">
            The software is real. The physics of the sensor values is not. Every number shown in the product
            is either computed from the reconstruction or generated by a model — and each screen says which.
          </p>
          <Link href="/product#status" className="btn mt-5">
            Read the full status
          </Link>
        </div>
        <div className="grid gap-2.5">
          {[
            ["Real", "MQTT broker, ingestion, Postgres tables, hotspot rule, fan hysteresis, shift interlock, override timer, ACH formula, REST API, firmware sketch."],
            ["Modelled", "Node temperatures and humidity, fan effect sizes, the 3D flow field, and the time compression used in the testbed."],
            ["Not claimed", "No plant access, no on-site measurements, no CFD validation, no certified ventilation design."],
          ].map(([label, body]) => (
            <div key={label} className="rounded-lg border border-[rgba(148,163,184,0.1)] bg-[rgba(255,255,255,0.02)] px-4 py-3">
              <div className="mono text-[9.5px] uppercase tracking-[0.16em] text-[var(--amber)]">{label}</div>
              <div className="mt-1.5 text-[12.5px] leading-5 text-[var(--muted)]">{body}</div>
            </div>
          ))}
        </div>
      </section>

      {/* demo */}
      <section className="mt-12 grid gap-4 lg:grid-cols-2">
        <div className="panel p-6">
          <div className="eyebrow">demo</div>
          <h2 className="mt-2 text-[19px] font-semibold tracking-tight">The rack hall, rebuilt from its PDF</h2>
          <p className="mt-2 text-[12.5px] leading-6 text-[var(--muted)]">
            A chemicals plant drawing traced at scale: process halls, a rack hall, technical areas. Walk it,
            toggle the ceiling, open the flow lines, place a rack and ask the advisor where the still air is.
          </p>
          <Link href="/projects/prj_ddbc7ce812" className="btn btn-amber mt-5">
            Walk the rack hall
          </Link>
        </div>
        <div className="panel p-6">
          <div className="eyebrow">sensing testbed</div>
          <h2 className="mt-2 text-[19px] font-semibold tracking-tight">A monitoring loop that actually runs</h2>
          <p className="mt-2 text-[12.5px] leading-6 text-[var(--muted)]">
            Ten nodes publish on MQTT, ingestion writes to Postgres, and a controller applies the hotspot
            rule and fan hysteresis with a shift interlock. The readings are simulated; the pipeline is not.
          </p>
          <Link href="/docs#sensing" className="btn mt-5">
            Read the testbed docs
          </Link>
        </div>
      </section>

      {/* who */}
      <section className="mt-12 grid gap-6 lg:grid-cols-[0.8fr_1.2fr]">
        <div>
          <div className="eyebrow">who it is for</div>
          <h2 className="mt-2 text-[23px] font-semibold tracking-tight">Teams that have to answer ventilation questions</h2>
        </div>
        <div className="grid gap-2.5 sm:grid-cols-2">
          {[
            ["Plant and process engineers", "Checking whether a new machine will cook the aisle it sits in."],
            ["EHS and industrial hygiene", "Finding still-air pockets and documenting why a fan is placed where it is."],
            ["Ventilation contractors", "Showing a layout to the client inside the actual geometry."],
            ["Facility owners", "Comparing one proposal against another before signing."],
          ].map(([title, body]) => (
            <div key={title} className="panel-soft px-4 py-3.5">
              <div className="text-[13px] font-semibold">{title}</div>
              <div className="mt-1 text-[11.5px] leading-5 text-[var(--muted)]">{body}</div>
            </div>
          ))}
        </div>
      </section>

      {/* notes */}
      <section className="mt-12">
        <div className="flex items-end justify-between gap-4">
          <div>
            <div className="eyebrow">engineering notes</div>
            <h2 className="mt-2 text-[23px] font-semibold tracking-tight">The physics behind the screens</h2>
          </div>
          <Link href="/notes" className="mono hidden text-[10.5px] uppercase tracking-[0.12em] text-[var(--amber)] sm:block">
            all notes →
          </Link>
        </div>
        <div className="mt-4 grid gap-3 lg:grid-cols-3">
          {[
            ["/notes/what-ach-measures", "ventilation basics", "What air changes per hour actually measures", "5 min"],
            ["/notes/still-air-rack-halls", "airflow", "Where still air collects in a rack hall", "6 min"],
            ["/notes/doorway-exchange", "physics", "Why an open door moves more heat than a fan", "5 min"],
          ].map(([href, tag, title, minutes]) => (
            <Link key={href} href={href} className="panel group flex flex-col p-4 transition-colors hover:border-[#2b3b4a]">
              <div className="flex items-center justify-between">
                <span className="mono text-[9px] uppercase tracking-[0.14em] text-[var(--amber)]">{tag}</span>
                <span className="mono text-[9px] text-[var(--faint)]">{minutes}</span>
              </div>
              <div className="mt-2 flex-1 text-[13.5px] font-semibold leading-snug">{title}</div>
              <span className="mono mt-3 text-[9.5px] uppercase tracking-[0.12em] text-[var(--faint)] transition-colors group-hover:text-[var(--amber)]">
                read →
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* cta */}
      <section className="band mt-12 flex flex-col items-start justify-between gap-5 p-7 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-[21px] font-semibold tracking-tight">Put your own drawing in</h2>
          <p className="mt-1.5 max-w-xl text-[12.5px] leading-5 text-[var(--muted)]">
            A pilot starts with one zone: we trace the drawing, rebuild the twin, and run the ventilation
            questions you actually have against it.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Link href="/contact" className="btn btn-amber">
            Start a pilot
          </Link>
          <Link href="/pricing" className="btn">
            See scope
          </Link>
        </div>
      </section>
    </main>
  );
}
