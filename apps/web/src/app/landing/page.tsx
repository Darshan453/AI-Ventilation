import Image from "next/image";
import Link from "next/link";
import { LandingHeader } from "./LandingHeader";

const NUMBERS = [
  ["107", "zones mapped"],
  ["1,015", "walls traced"],
  ["66", "machines placed"],
  ["53", "door openings"],
];

const STACK = ["Next.js", "React Three Fiber", "FastAPI", "SQLite", "MQTT", "Python"];

const FEATURES = [
  {
    n: "01",
    title: "A drawing goes in. A plant comes out.",
    body: "Walls, rooms, door swings and machine footprints are traced from a vector PDF at 0.08662 m per point, then extruded. The demo factory lands at 107 zones, 1,015 walls and 53 doors, with the source sheet pinned beside the twin so every line can be checked.",
    href: "/product",
    link: "How the trace works",
    image: "/media/trace.jpg",
    width: 1400,
    height: 793,
    url: "venttwin.local / projects / trace",
    alt: "Source floor plan pinned beside the traced, extruded rooms of a demo plant",
    caption: "demo floor · source sheet and trace overlay",
  },
  {
    n: "02",
    title: "Interrogate the air, not the slides.",
    body: "A steady screen solve on a ~0.7 m grid at 1 m height shows where air slows, where wakes sit behind racks, and which rooms fall under 0.25 m/s. A placement search tries 8 bearings × 4 radii — 26 to 60 solves — in about 0.2 s. It is a model, not CFD, and the panel says so.",
    href: "/notes/still-air-rack-halls",
    link: "What still air costs a hall",
    image: "/media/advisor.jpg",
    width: 1400,
    height: 875,
    url: "venttwin.local / projects / prj_7eb507701e8b / advisor",
    alt: "Flow advisor panel over a photoreal rack hall: 3 of 3 rooms below the 0.25 m/s still-air line",
    caption: "rack hall · flow advisor · 3 of 3 rooms under 0.25 m/s",
  },
  {
    n: "03",
    title: "Open doors move air. Closed doors seal.",
    body: (
      <>
        Each of the 53 doors carries buoyancy exchange,{" "}
        <span className="l-eq">q = ⅓ · C_d · W · H^1.5 · √(g · ΔT / T)</span>. Open one and its
        exchange appears in m³/h; close it and the leaf becomes a collider, so the walkthrough stops
        being decorative.
      </>
    ),
    href: "/notes/doorway-exchange",
    link: "The doorway equation, worked",
    image: "/media/doors.jpg",
    width: 1400,
    height: 875,
    url: "venttwin.local / projects / prj_ddbc7ce812 / doors",
    alt: "Door inventory panel listing open doors with their buoyancy exchange in m³/h",
    caption: "door inventory · 52 of 53 open · 5.6k m³/h",
  },
];

const STEPS = [
  {
    title: "Send a plan and a walkthrough",
    body: "A vector floor plan and a phone walk of the zone. Walkarounds are checked against the shoot card before any credits are spent.",
    meta: "PDF or DWG export · 45 s of video per zone",
  },
  {
    title: "Trace the room",
    body: "Walls, doors and machines are traced and extruded. Calibration is hand-set per drawing, which is why it takes about an hour, not a minute.",
    meta: "0.08662 m/pt on the demo drawing",
  },
  {
    title: "Move air, then move steel",
    body: "Solve the airflow, ask for a placement, see it as a ghost first. Keep it or dismiss it — the still-air share is re-measured either way.",
    meta: "26–60 solves · ~0.2 s",
  },
];

const FAQS = [
  {
    q: "Is this CFD?",
    a: "No. The airflow is a steady screen solve on a coarse grid, fast enough to try placements while you talk. For cases where that is not enough, OpenFOAM is the planned offline swap — it is not wired in yet.",
  },
  {
    q: "What do I need to send?",
    a: "A vector floor plan (PDF, or a DWG export) and a short phone walkthrough of the zone. If you only have the plan, the twin still works; the walkthrough is what makes it photoreal.",
  },
  {
    q: "How close is the trace?",
    a: "The demo drawing is traced at 0.08662 m per PDF point, set from a 125.5 m dimension on the sheet. Tracing is hand-calibrated at roughly an hour per drawing. Automatic calibration is not built.",
  },
  {
    q: "Does plant data leave the machine?",
    a: "The prototype runs locally. If the AI tracing path is enabled, the drawing goes to the configured model provider and nothing else does. The demo project contains no customer data.",
  },
  {
    q: "What runs today?",
    a: "The walkable twin, 53 doors with buoyancy exchange, the screen solver, placement search, the sensing testbed and nine passing tests. Not built yet: CFD, certified sensor calibration, automatic plan calibration.",
  },
  {
    q: "What happens after a pilot?",
    a: "A written readout: what the twin shows, which numbers are modelled, and what still needs a measured point. Then a per-zone quote — or a clear no, if the twin cannot answer your question.",
  },
];

function Mark() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" fill="none">
      <rect x="1" y="1" width="18" height="18" stroke="currentColor" strokeWidth="1.4" />
      <path d="M4 13.5c3.4-6.2 8.6-6.2 12 0" stroke="#f5a524" strokeWidth="1.4" />
      <path d="M4 8.5c3.4 6.2 8.6 6.2 12 0" stroke="currentColor" strokeWidth="1.4" opacity=".55" />
    </svg>
  );
}

function Frame({
  src,
  alt,
  url,
  width,
  height,
}: {
  src: string;
  alt: string;
  url: string;
  width: number;
  height: number;
}) {
  return (
    <div className="l-frame">
      <div className="l-chrome" aria-hidden="true">
        <span className="l-dot" />
        <span className="l-dot" />
        <span className="l-dot" />
        <span className="l-url">{url}</span>
      </div>
      <Image src={src} alt={alt} width={width} height={height} sizes="(max-width: 900px) 100vw, 720px" />
    </div>
  );
}

export default function LandingPage() {
  return (
    <>
      <LandingHeader />

      <section className="l-hero">
        <div className="l-wrap l-hero-grid">
          <div>
            <h1>See the air move before you move a machine.</h1>
            <p className="l-lede">
              VentTwin rebuilds an industrial plant from its floor plan into a walkable twin, then
              solves the airflow inside it — wakes, still-air corners, doorways, and where the next
              rack should stand.
            </p>

            <div className="l-actions">
              <Link href="/projects/prj_ddbc7ce812" className="l-btn l-btn-light">
                Open the demo twin
              </Link>
              <Link href="/contact" className="l-btn l-btn-ghost">
                Start a pilot
              </Link>
            </div>

            <p className="l-proof">
              <i aria-hidden="true" />
              BEC Chemicals demo plant · figures traced from the drawing, not estimated
            </p>

            <dl className="l-nums">
              {NUMBERS.map(([value, label]) => (
                <div className="l-num" key={label}>
                  <dt>{value}</dt>
                  <dd>{label}</dd>
                </div>
              ))}
            </dl>
          </div>

          <figure className="l-shot">
            <div className="l-frame">
              <div className="l-chrome" aria-hidden="true">
                <span className="l-dot" />
                <span className="l-dot" />
                <span className="l-dot" />
                <span className="l-url">venttwin.local / projects / prj_ddbc7ce812</span>
              </div>
              <Image
                src="/media/twin-overview.jpg"
                width={1920}
                height={1200}
                priority
                sizes="(max-width: 900px) 100vw, 760px"
                alt="Isometric render of the demo plant inside VentTwin: traced zones, machines, doors and airflow markers"
              />
            </div>
            <figcaption>
              <span>The demo plant, traced from a vector PDF down to 0.08662 m/pt.</span>
              <span>rendered from the traced geometry</span>
            </figcaption>
          </figure>
        </div>
      </section>

      <section className="l-stack" aria-label="What this prototype is built on">
        <div className="l-wrap">
          <p className="l-stack-label">
            Built on the libraries and services already in this repo — not a customer list.
          </p>
          <div className="l-stack-row">
            {STACK.map((name) => (
              <div className="l-stack-item" key={name}>
                {name}
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="l-band" aria-labelledby="features-title">
        <div className="l-wrap">
          <div className="l-sec-head">
            <div>
              <p className="l-eyebrow">What it does</p>
              <h2 className="l-h2" id="features-title">
                One twin for the plan, the air and the doors.
              </h2>
            </div>
            <p className="l-sub">
              Most vent work lives in a spreadsheet and a site visit. This keeps it in the room it
              happens in — the one you can walk through before anyone moves a rack.
            </p>
          </div>

          <div className="l-features">
            {FEATURES.map((f, i) => (
              <article className={"l-feat" + (i % 2 === 1 ? " alt" : "")} key={f.n}>
                <div>
                  <p className="l-eyebrow">{f.n}</p>
                  <h3>{f.title}</h3>
                  <p>{f.body}</p>
                  <Link href={f.href} className="l-text-link">
                    {f.link}
                  </Link>
                </div>
                <figure className="l-fig">
                  <Frame src={f.image} alt={f.alt} url={f.url} width={f.width} height={f.height} />
                  <figcaption>{f.caption}</figcaption>
                </figure>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="l-band" aria-labelledby="process-title">
        <div className="l-wrap l-process">
          <div>
            <p className="l-eyebrow">How a pilot runs</p>
            <h2 className="l-h2" id="process-title">
              Up and running in three steps.
            </h2>
            <p className="l-sub" style={{ marginTop: 22 }}>
              One zone, one question, one readout. No six-week onboarding — the slow part is the
              trace, and it is quoted before it starts.
            </p>
          </div>

          <ol className="l-steps">
            {STEPS.map((s, i) => (
              <li className="l-step" key={s.title}>
                <span className="l-step-n">{String(i + 1).padStart(2, "0")}</span>
                <div>
                  <h3>{s.title}</h3>
                  <p>{s.body}</p>
                  <span className="l-step-meta">{s.meta}</span>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="l-band" id="proof" aria-labelledby="proof-title">
        <div className="l-wrap">
          <div className="l-sec-head">
            <div>
              <p className="l-eyebrow">Evidence</p>
              <h2 className="l-h2" id="proof-title">
                What the demo already shows.
              </h2>
            </div>
            <p className="l-sub">
              No logos, quotes or user counts on this page. These figures come from the demo twin,
              and the modelled ones say so.
            </p>
          </div>

          <div className="l-proof-big">
            <blockquote>
              Still-air in the rack hall fell from <em>17%</em> to <em>7%</em> after one suggested
              fan placement.
            </blockquote>
            <p className="l-proof-meta">
              <b>Before → after, same solver.</b> The proposal was shown as a ghost, applied live,
              and the hall re-solved. Modelled, not measured in a wind tunnel — a single measured
              point is still on the list.
              <br />
              <br />
              demo solve · prj_7eb507701e8b
            </p>
          </div>

          <div className="l-cards">
            <div className="l-card">
              <div className="v">0.2 s</div>
              <p className="k">per placement search, 8 bearings × 4 radii.</p>
              <span className="src">26–60 solves · screen solver</span>
            </div>
            <div className="l-card">
              <div className="v">53 / 53</div>
              <p className="k">doors carry buoyancy exchange in m³/h.</p>
              <span className="src">6.1k m³/h at ΔT 8 K · demo hall</span>
            </div>
            <div className="l-card">
              <div className="v">9 / 9</div>
              <p className="k">tests passing across backend and sensing.</p>
              <span className="src">prototype repo · test suite</span>
            </div>
          </div>
        </div>
      </section>

      <section className="l-band" aria-labelledby="pricing-title">
        <div className="l-wrap">
          <div className="l-sec-head">
            <div>
              <p className="l-eyebrow">Pricing</p>
              <h2 className="l-h2" id="pricing-title">
                Priced per zone, not per seat.
              </h2>
            </div>
            <p className="l-sub">
              Evaluation is free and local. A pilot is quoted once the drawing is seen, because the
              trace is the work.
            </p>
          </div>

          <div className="l-prices">
            <div className="l-price">
              <div className="l-price-top">
                <span className="l-price-name">Evaluation</span>
              </div>
              <div className="amount">Free</div>
              <div className="per">this machine · no account</div>
              <p className="desc">Walk the demo factory and bring one drawing of your own.</p>
              <ul>
                <li>The demo plant, walkable</li>
                <li>Door buoyancy exchange</li>
                <li>Flow advisor and placement search</li>
                <li>Docs and the test suite</li>
              </ul>
              <Link href="/projects/prj_ddbc7ce812" className="l-btn l-btn-ghost">
                Open the demo
              </Link>
            </div>

            <div className="l-price rec">
              <div className="l-price-top">
                <span className="l-price-name">Pilot</span>
                <span className="l-price-tag">Recommended</span>
              </div>
              <div className="amount">Quoted</div>
              <div className="per">per zone · typically one hall</div>
              <p className="desc">One zone, one question, answered with the limits stated.</p>
              <ul>
                <li>Capture and trace of one zone</li>
                <li>Airflow study with the model caveats</li>
                <li>Placement options, applied live</li>
                <li>Written readout, including what is not known</li>
              </ul>
              <Link href="/contact" className="l-btn l-btn-light">
                Send a brief
              </Link>
            </div>

            <div className="l-price">
              <div className="l-price-top">
                <span className="l-price-name">Deployment</span>
              </div>
              <div className="amount">Quoted</div>
              <div className="per">per site · multi-zone</div>
              <p className="desc">For teams that want the twin kept current on layout changes.</p>
              <ul>
                <li>Multi-zone survey and trace</li>
                <li>Sensor testbed wired to the twin</li>
                <li>Operator handover and docs</li>
                <li>Re-run on layout changes</li>
              </ul>
              <Link href="/contact" className="l-btn l-btn-ghost">
                Talk about a site
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className="l-band" aria-labelledby="faq-title">
        <div className="l-wrap l-faq">
          <div>
            <p className="l-eyebrow">Questions</p>
            <h2 className="l-h2" id="faq-title">
              The ones engineers ask first.
            </h2>
            <Link href="/faq" className="l-text-link">
              All questions
            </Link>
          </div>

          <div className="l-qs">
            {FAQS.map((f) => (
              <details className="l-q" key={f.q}>
                <summary>{f.q}</summary>
                <div className="a">
                  <p>{f.a}</p>
                </div>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="l-close" aria-labelledby="close-title">
        <div className="l-wrap l-close-in">
          <h2 id="close-title">Give your plant a calmer week.</h2>
          <div className="l-close-actions">
            <Link href="/projects/prj_ddbc7ce812" className="l-btn l-btn-dark">
              Open the twin
            </Link>
            <Link href="/contact" className="l-btn l-btn-outline-ink">
              Start a pilot
            </Link>
          </div>
        </div>
      </section>

      <footer className="l-foot">
        <div className="l-wrap">
          <div className="l-foot-grid">
            <div className="l-foot-brand">
              <Link href="/" className="l-brand">
                <Mark />
                <span>VentTwin</span>
              </Link>
              <p>
                Ventilation planning inside a walkable twin of the plant. Prototype build; readings
                are modelled unless stated otherwise.
              </p>
            </div>

            <div>
              <h4>Product</h4>
              <ul>
                <li>
                  <Link href="/product">Product</Link>
                </li>
                <li>
                  <Link href="/pricing">Pricing</Link>
                </li>
                <li>
                  <Link href="/docs">Docs</Link>
                </li>
                <li>
                  <Link href="/notes">Engineering notes</Link>
                </li>
              </ul>
            </div>

            <div>
              <h4>Company</h4>
              <ul>
                <li>
                  <Link href="/about">About</Link>
                </li>
                <li>
                  <Link href="/contact">Contact</Link>
                </li>
                <li>
                  <Link href="/privacy">Privacy</Link>
                </li>
                <li>
                  <Link href="/terms">Terms</Link>
                </li>
              </ul>
            </div>

            <div>
              <h4>Open</h4>
              <ul>
                <li>
                  <Link href="/projects/prj_ddbc7ce812">Demo twin</Link>
                </li>
                <li>
                  <Link href="/projects">All projects</Link>
                </li>
                <li>
                  <Link href="/faq">FAQ</Link>
                </li>
                <li>
                  <Link href="/contact">Start a pilot</Link>
                </li>
              </ul>
            </div>
          </div>

          <div className="l-foot-base">
            <span>© 2026 VentTwin · prototype</span>
            <span className="l-social">
              <Link href="/projects/prj_ddbc7ce812">Demo</Link>
              <Link href="/contact">Contact</Link>
            </span>
            <span className="l-foot-note">Demo data only. No customers, logos or quotes on this page.</span>
          </div>
        </div>
      </footer>
    </>
  );
}
