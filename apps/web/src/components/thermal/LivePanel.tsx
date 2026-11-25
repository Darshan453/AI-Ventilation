"use client";

import { computeKpis } from "@/lib/thermal/kpi";
import type { ShedSpec } from "@/lib/thermal/types";
import type { LiveControls, LiveStats } from "@/lib/thermal/useLiveSim";
import type { LiveScenario } from "@/lib/thermal/useThermalSim";

const f1 = (v: number | undefined, d = 1) => (v === undefined || !Number.isFinite(v) ? "—" : v.toFixed(d));

export function LivePanel({ spec, live, stats, controls, running, setFan, setOpening, setShields, setHour, pause }: {
  spec: ShedSpec; live: LiveScenario | null; stats: LiveStats | null; controls: LiveControls; running: boolean;
  setFan: (id: string, s: number) => void; setOpening: (id: string, open: boolean) => void;
  setShields: (on: boolean) => void; setHour: (h: number) => void; pause: (p: boolean) => void;
}) {
  const row = live?.rows[0];
  const k = live ? computeKpis(spec, live.rows, 1, live.config.hotspotExcess, 1) : null;
  const fanKw = row ? row.fans.reduce((a, f) => a + f.kw, 0) : 0;
  const hasRadiant = spec.sources.some((s) => s.kind === "furnace" || s.kind === "pouring");
  const outIdx = spec.sensors.findIndex((s) => s.role === "outdoor");
  return (
    <>
      <section className="tt-verdict">
        <div className="tt-k">LIVE · {String(controls.hour).padStart(2, "0")}:00 conditions held · outdoor {f1(row?.tOut)} °C{spec.climate.hourly ? ` · ${spec.climate.hourly.label} (ERA5)` : ""}</div>
        <div className="tt-hero">
          <div><span className="tt-hero-num">{f1(k?.workerExcess)}<small style={{ fontSize: 14 }}> K</small></span><span className="tt-hero-lab">worker zone above outdoor</span></div>
          <div><span className="tt-hero-num">{f1(k?.workerMaxWBGT)}</span><span className="tt-hero-lab">peak WBGT now, °C (est.)</span></div>
          <div><span className="tt-hero-num">{f1(row?.ach)}</span><span className="tt-hero-lab">air changes / h</span></div>
        </div>
        <div className="tt-rule">
          Simulating at <b>{f1(stats?.simMinPerSec)} simulated min per second</b> · {f1((stats?.simSeconds ?? 0) / 60, 0)} min elapsed ·
          fans {f1(fanKw, 2)} kW. Change anything below — the field responds within seconds.
          {stats && (
            <em>Energy balance: heat in {f1(stats.heatIn / 1000)} kW = out with air {f1(stats.outHeat / 1000)} kW + through envelope {f1(stats.envLoss / 1000)} kW + storage.</em>
          )}
        </div>
        <button className="tt-run" onClick={() => pause(running)}>{running ? "Pause simulation" : "Resume simulation"}</button>
      </section>

      <section className="tt-measures">
        <div className="tt-h">Conditions</div>
        <label className="tt-range">Clock hour {String(controls.hour).padStart(2, "0")}:00 (sets outdoor air + roof sun)
          <input type="range" min={0} max={23} step={1} value={controls.hour} onChange={(e) => setHour(Number(e.target.value))} />
        </label>
        {hasRadiant && (
          <label><input type="checkbox" checked={controls.shields} onChange={(e) => setShields(e.target.checked)} />
            Radiant shields at furnaces <small>assumed 60% interception</small></label>
        )}
      </section>

      <section className="tt-measures">
        <div className="tt-h">Fans ({spec.fans.length})</div>
        {spec.fans.length === 0 && <p className="tt-note">No fans on the plan for this zone.</p>}
        {spec.fans.map((f) => {
          const sp = controls.speeds[f.id] ?? 0;
          return (
            <label key={f.id} className="tt-range">
              <span>{f.label} {f.proposed || f.retrofit ? <b className="tt-tag">PROPOSED</b> : null}
                <small> · {f.flow} m³/s rated · {(f.kw * sp ** 3).toFixed(2)} kW at {Math.round(sp * 100)}%</small></span>
              <input type="range" min={0} max={1} step={0.05} value={sp} onChange={(e) => setFan(f.id, Number(e.target.value))} />
            </label>
          );
        })}
      </section>

      <section className="tt-measures">
        <div className="tt-h">Openings ({spec.openings.length})</div>
        {spec.openings.length === 0 && <p className="tt-note">No openings — the room is sealed apart from infiltration.</p>}
        {spec.openings.map((o) => {
          const open = !controls.closed.includes(o.id);
          return (
            <label key={o.id}><input type="checkbox" checked={open} onChange={(e) => setOpening(o.id, e.target.checked)} />
              {o.label} <small>{o.leadsTo ?? o.kind} · {open ? "open" : "closed"}</small></label>
          );
        })}
      </section>

      <section>
        <div className="tt-h">Nodes now</div>
        <table className="tt-nodes">
          <thead><tr><th>Node</th><th>Role</th><th>°C</th><th>Δout</th><th>m/s</th><th>WBGT</th></tr></thead>
          <tbody>
            {spec.sensors.map((s, i) => (
              <tr key={s.id}>
                <td title={s.label}>{s.id}</td><td>{s.role}</td>
                <td>{row ? row.T[i].toFixed(1) : "—"}</td>
                <td>{row && i !== outIdx ? `${row.T[i] - row.tOut >= 0 ? "+" : ""}${(row.T[i] - row.tOut).toFixed(1)}` : "—"}</td>
                <td>{row && i !== outIdx ? row.V[i].toFixed(2) : "—"}</td>
                <td>{row && Number.isFinite(row.WBGT[i]) ? row.WBGT[i].toFixed(1) : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {spec.plan && (
        <section className="tt-notes">
          <div className="tt-h">Assumptions for this zone</div>
          {spec.plan.notes.map((n) => <p key={n}>{n}</p>)}
        </section>
      )}
    </>
  );
}
