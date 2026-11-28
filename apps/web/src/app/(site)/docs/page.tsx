import Link from "next/link";
import type { Metadata } from "next";
import { PageHead } from "@/components/harness/PageParts";

export const metadata: Metadata = { title: "Docs" };

const SECTIONS = [
  ["quickstart", "Quickstart"],
  ["services", "Services and ports"],
  ["api", "HTTP API"],
  ["sensing", "Sensing testbed"],
  ["topics", "MQTT topics"],
  ["rules", "Rules"],
  ["schema", "Data model"],
  ["tests", "Tests"],
  ["trouble", "Troubleshooting"],
];

function Doc({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} style={{ scrollMarginTop: 28 }}>
      <h2>{title}</h2>
      <div className="l-prose">{children}</div>
    </section>
  );
}

export default function DocsPage() {
  return (
    <main className="l-page">
      <div className="l-wrap">
        <PageHead
          eyebrow="Documentation"
          title="Run it, read it, change it"
          lede="VentTwin is a local stack: a FastAPI backend, a Next.js front end, and a separate sensing service. No cloud account is required for the demo twin; language-model keys are only needed to build a new project."
        >
          <span className="l-chip">prototype · v0.1</span>
          <span className="l-chip">Node 22+ · Python 3.11+</span>
        </PageHead>

        <div className="l-doc-grid">
          <aside className="l-toc">
            <span className="l-label">On this page</span>
            {SECTIONS.map(([id, label]) => (
              <a key={id} href={`#${id}`}>
                {label}
              </a>
            ))}
          </aside>

          <div className="l-doc-body">
            <Doc id="quickstart" title="Quickstart">
              <p>Three terminals, in this order. Paths assume the repository root.</p>
              <div className="l-code">{`# 1 · backend (API on :8010)
cd backend
python -m venv .venv && . .venv/Scripts/activate   # Windows
pip install -r requirements.txt
python -m uvicorn app.main:app --port 8010

# 2 · front end
cd apps/web
npm install
# apps/web/.env.local  →  NEXT_PUBLIC_API_BASE=http://127.0.0.1:8010
npm run dev            # http://localhost:3000  (npx next dev -p 3001 if busy)

# 3 · sensing testbed (optional, needs :8020 and :1883)
cd sensing
npm install
npm start`}</div>
              <p>
                The demo twin is already stored in the backend database, so no API keys are needed to open it.
                Creating a new project calls Gemini Vision and the consensus engine; put those keys in{" "}
                <code>backend/.env</code> (copy <code>.env.example</code>) and restart the backend.
              </p>
            </Doc>

            <Doc id="services" title="Services and ports">
              <div className="l-table-wrap">
                <table className="l-table">
                  <thead>
                    <tr><th>Service</th><th>Port</th><th>Purpose</th></tr>
                  </thead>
                  <tbody>
                    <tr><td>FastAPI backend</td><td>8010</td><td>Projects, assets, pipeline, scene graph, ventilation report</td></tr>
                    <tr><td>Next.js front end</td><td>3000</td><td>Site, project index, twin viewer, sensing panel</td></tr>
                    <tr><td>Sensing REST</td><td>8020</td><td>Live state, readings, fan control, simulation clock</td></tr>
                    <tr><td>MQTT broker (Aedes)</td><td>1883</td><td>Node readings and fan commands</td></tr>
                    <tr><td>Postgres (PGlite)</td><td>—</td><td>Embedded store at <code>sensing/data/pg</code></td></tr>
                  </tbody>
                </table>
              </div>
            </Doc>

            <Doc id="api" title="HTTP API">
              <h3>Backend — :8010</h3>
              <div className="l-table-wrap">
                <table className="l-table">
                  <thead>
                    <tr><th>Method</th><th>Path</th><th>Purpose</th></tr>
                  </thead>
                  <tbody>
                    <tr><td>GET</td><td>/api/health</td><td>Model availability and service status</td></tr>
                    <tr><td>GET</td><td>/api/projects</td><td>Project list with scene stats</td></tr>
                    <tr><td>POST</td><td>/api/projects</td><td>Create a facility project</td></tr>
                    <tr><td>POST</td><td>/api/projects/{"{id}"}/floorplan</td><td>Attach the drawing</td></tr>
                    <tr><td>POST</td><td>/api/projects/{"{id}"}/photos</td><td>Attach tagged interior photos</td></tr>
                    <tr><td>POST</td><td>/api/projects/{"{id}"}/run</td><td>Run the six-team pipeline</td></tr>
                    <tr><td>GET</td><td>/api/projects/{"{id}"}/scene</td><td>Scene graph for the viewer</td></tr>
                    <tr><td>GET</td><td>/api/projects/{"{id}"}/vent</td><td>Per-zone ventilation report</td></tr>
                    <tr><td>WS</td><td>/ws/projects/{"{id}"}</td><td>Pipeline progress events</td></tr>
                  </tbody>
                </table>
              </div>
              <h3>Sensing — :8020</h3>
              <div className="l-table-wrap">
                <table className="l-table">
                  <thead>
                    <tr><th>Method</th><th>Path</th><th>Purpose</th></tr>
                  </thead>
                  <tbody>
                    <tr><td>GET</td><td>/api/health</td><td>Broker, row count, clock</td></tr>
                    <tr><td>GET</td><td>/api/state</td><td>Everything the panel shows</td></tr>
                    <tr><td>GET</td><td>/api/readings?limit=50</td><td>Raw stored rows</td></tr>
                    <tr><td>POST</td><td>/api/fan</td><td><code>{"{on, minutes}"}</code> manual override</td></tr>
                    <tr><td>POST</td><td>/api/sim</td><td><code>{"{action: start | pause | reset}"}</code></td></tr>
                  </tbody>
                </table>
              </div>
            </Doc>

            <Doc id="sensing" title="Sensing testbed">
              <p>
                The testbed exists to prove the write-up&apos;s monitoring route without plant hardware: nodes →
                MQTT → ingestion → PostgreSQL → rules → fan control → UI. The node payload is the ESP32 format
                published by <code>firmware/node.ino</code>, so swapping the simulator for boards changes nothing
                downstream.
              </p>
              <p>
                On first start the service seeds D−2 and D−1 as a fan-off baseline, then runs D0 under control.
                One tick is 30 simulated minutes per second — a shift takes 16 s, a day 48 s.
              </p>
              <div className="l-code">{`POST http://127.0.0.1:8020/api/sim   {"action":"reset"}
GET  http://127.0.0.1:8020/api/state
POST http://127.0.0.1:8020/api/fan   {"on":true,"minutes":60}`}</div>
            </Doc>

            <Doc id="topics" title="MQTT topics">
              <div className="l-table-wrap">
                <table className="l-table">
                  <thead>
                    <tr><th>Topic</th><th>Direction</th><th>Payload</th></tr>
                  </thead>
                  <tbody>
                    <tr><td>venttwin/pilot/&lt;node&gt;/reading</td><td>node → broker</td><td><code>{"{node_id, node_label, zone, role, height_m, temp_c, rh, sim_day, sim_min}"}</code></td></tr>
                    <tr><td>venttwin/pilot/fan/cmd</td><td>controller → fan</td><td><code>{"{on, by, ts}"}</code></td></tr>
                    <tr><td>venttwin/pilot/fan/state</td><td>fan → broker</td><td><code>{"{on, kw, ts}"}</code></td></tr>
                  </tbody>
                </table>
              </div>
            </Doc>

            <Doc id="rules" title="Rules">
              <div className="l-table-wrap">
                <table className="l-table">
                  <thead>
                    <tr><th>Rule</th><th>Behaviour</th></tr>
                  </thead>
                  <tbody>
                    <tr><td>Hotspot</td><td>Node above 34.0 °C for ≥10% of 480 occupied shift minutes, in ≥2 shifts; evaluated per (day, shift) on stored rows.</td></tr>
                    <tr><td>Fan hysteresis</td><td>On at 33.5 °C, off at 32.0 °C, on the mean of three worker nodes at 1.2 m.</td></tr>
                    <tr><td>Interlock</td><td>Mandatory extract is held ON for the whole occupied shift: hysteresis cannot switch it off, a manual stop is refused (<code>override_blocked</code>), and the relay refuses it too (<code>relay_refused</code>). A stop set before a shift is cancelled when the shift starts (<code>override_cancelled</code>). Hysteresis saves energy outside occupied hours only.</td></tr>
                    <tr><td>Override</td><td>60 minutes, then <code>override_expired</code> and back to automatic.</td></tr>
                    <tr><td>ACH</td><td>mean_v × openings area × 3600 / volume; unavailable below 8 usable grid points.</td></tr>
                    <tr><td>Energy</td><td>On-minutes × 0.75 kW per shift.</td></tr>
                  </tbody>
                </table>
              </div>
            </Doc>

            <Doc id="schema" title="Data model">
              <p>Three tables carry the testbed; the first is append-only.</p>
              <div className="l-code">{`readings      id, node_id, node_label, zone, role, height_m,
              temp_c, rh, sim_day, sim_min, ts
fan_samples   ... velocity grid points, usable_points, mean_v
fan_events    sim_day, sim_min, action, reason, actor, ts`}</div>
              <p>
                The backend keeps projects and assets in its own SQLite database, including the scene graph JSON
                produced by the pipeline.
              </p>
            </Doc>

            <Doc id="tests" title="Tests">
              <p>
                The sensing service ships rule tests that run against the same code paths as the live service:
              </p>
              <div className="l-code">{`cd sensing
npm test        # node --test test/rules.test.js  →  9 passing`}</div>
              <p>
                They cover the hotspot window, hysteresis thresholds, interlock refusal, override expiry and ACH
                availability.
              </p>
            </Doc>

            <Doc id="trouble" title="Troubleshooting">
              <h3>“Cannot reach the API at http://127.0.0.1:8000”</h3>
              <p>
                The front end defaults to port 8000. Either run the backend on 8000 or set{" "}
                <code>NEXT_PUBLIC_API_BASE</code> in <code>apps/web/.env.local</code> and restart{" "}
                <code>npm run dev</code>.
              </p>
              <h3>Sensing panel shows no data</h3>
              <p>
                Check <code>http://127.0.0.1:8020/api/health</code>. If the broker or database is not up, start
                the sensing service before the panel; the panel retries on its next poll.
              </p>
              <h3>The demo twin is missing</h3>
              <p>
                The bundled project is <code>prj_ddbc7ce812</code>. If your backend database was reset, rebuild
                it by importing the project&apos;s scene file, or create a new project from a drawing.
              </p>
            </Doc>

            <div className="l-note">
              <p>
                Need the long-form evidence table? See <Link href="/product#status">what is real</Link> or the
                repository file <code>REAL-VS-SIMULATED.md</code>.
              </p>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
