"use client";

import { useState } from "react";
import { useProjectStore } from "@/lib/store";
import { useSensingStore, type SensingNode } from "@/lib/sensing";
import dynamic from "next/dynamic";

const ShiftChart = dynamic(() => import("@/components/charts/ShiftChart").then((m) => m.ShiftChart), { ssr: false, loading: () => <div style={{ height: 190 }} /> });

function fmtMinute(day: number, minute: number) {
  const h = String(Math.floor(minute / 60)).padStart(2, "0");
  const m = String(minute % 60).padStart(2, "0");
  return `D${day} ${h}:${m}`;
}

function tempTone(t: number | null, limit: number) {
  if (t == null) return "text-[var(--faint)]";
  if (t > limit) return "text-[var(--bad)]";
  if (t > limit - 1.5) return "text-[var(--amber)]";
  return "text-[var(--ok)]";
}

function Stat({
  label,
  value,
  sub,
  tone = "muted",
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: "ok" | "amber" | "bad" | "muted";
}) {
  const color =
    tone === "ok"
      ? "text-[var(--ok)]"
      : tone === "amber"
        ? "text-[var(--amber)]"
        : tone === "bad"
          ? "text-[var(--bad)]"
          : "";
  const edge =
    tone === "ok" ? "var(--ok)" : tone === "amber" ? "var(--amber)" : tone === "bad" ? "var(--bad)" : "#64748b";
  return (
    <div
      className="panel-soft px-3.5 py-2.5"
      style={{ borderLeft: `2px solid ${edge}` }}
    >
      <div className="mono text-[9px] uppercase tracking-[0.16em] text-[var(--faint)]">{label}</div>
      <div className={`stat-num mt-1.5 text-[19px] leading-none font-semibold ${color}`}>{value}</div>
      {sub && <div className="mono mt-1.5 truncate text-[9px] text-[var(--faint)]">{sub}</div>}
    </div>
  );
}

function Section({
  n,
  title,
  right,
  children,
}: {
  n: string;
  title: string;
  right?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="panel p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="mono rounded-md border border-[rgba(245,165,36,0.3)] bg-[var(--amber-soft)] px-1.5 py-0.5 text-[9px] text-[var(--amber)]">
            {n}
          </span>
          <span className="text-[13px] font-semibold tracking-tight">{title}</span>
        </div>
        {right}
      </div>
      <div className="mt-3.5">{children}</div>
    </div>
  );
}

function NodeRow({ node, limit }: { node: SensingNode; limit: number }) {
  const before = node.share_before_pct;
  const after = node.share_after_pct;
  return (
    <div className="mono -mx-1 grid grid-cols-[1.4fr_0.5fr_0.5fr_0.9fr_0.9fr] items-baseline gap-x-2 rounded-md border-t border-[var(--line-soft)] px-1 py-1.5 text-[11px] transition-colors hover:bg-white/[0.03]">
      <span className="min-w-0">
        <span className="block truncate text-[var(--muted)]">{node.label}</span>
        <span className="block truncate text-[8px] uppercase tracking-wider text-[var(--faint)]">
          {node.id} · {node.role} · {node.height_m} m
        </span>
      </span>
      <span className={tempTone(node.temp_c, limit)}>
        {node.temp_c == null ? "—" : `${node.temp_c.toFixed(1)}°`}
      </span>
      <span className="text-[var(--faint)]">{node.rh == null ? "—" : `${node.rh.toFixed(0)}%`}</span>
      <span className="text-[var(--faint)]">
        {before == null ? "—" : `${before.toFixed(1)}%`}
        {node.hotspot_before && <span className="text-[var(--bad)]"> ●</span>}
      </span>
      <span>
        {after == null ? (
          <span className="text-[var(--faint)]">—</span>
        ) : (
          <span className={node.hotspot_after ? "text-[var(--amber)]" : "text-[var(--ok)]"}>
            {after.toFixed(1)}%{node.hotspot_after ? " ●" : ""}
          </span>
        )}
      </span>
    </div>
  );
}

export default function SensingPanel() {
  const open = useProjectStore((s) => s.sensingPanel);
  const setOpen = useProjectStore((s) => s.setSensingPanel);
  const state = useSensingStore((s) => s.state);
  const error = useSensingStore((s) => s.error);
  const busy = useSensingStore((s) => s.busy);
  const sendFan = useSensingStore((s) => s.sendFan);
  const sendSim = useSensingStore((s) => s.sendSim);
  const [toast, setToast] = useState<{ ok: boolean; message: string } | null>(null);

  if (!open) return null;

  const fan = state?.fan;
  const before = state?.hotspots.before.length ?? 0;
  const after = state?.hotspots.after.length ?? 0;
  const limit = state?.pilot.threshold_c ?? 34;

  const request = async (on: boolean) => {
    const res = await sendFan(on, 60);
    setToast(res);
    setTimeout(() => setToast(null), 5000);
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-[#04070b]/93 backdrop-blur-md">
      <div className="mx-auto flex min-h-full w-full max-w-6xl flex-col gap-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="chip chip-amber">SENSING · TESTBED</span>
            <div>
              <div className="text-[17px] font-semibold tracking-tight">
                Live nodes → MQTT → PostgreSQL → hotspot rule → fan control
              </div>
              <div className="mono text-[9.5px] uppercase tracking-[0.18em] text-[var(--faint)]">
                {state?.pilot.zone_name ?? "pilot zone"} · {state?.pilot.zone_id} ·{" "}
                {state?.nodes.length ?? 0} nodes ·{" "}
                {state?.pilot.threshold_c ?? 34} °C threshold · simulated readings
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              className="btn btn-ghost h-8 px-3 text-[11px] mono"
              onClick={() => sendSim(state?.clock.running ? "pause" : "start")}
              disabled={busy || !state}
            >
              {state?.clock.running ? "PAUSE" : "RESUME"}
            </button>
            <button
              className="btn btn-ghost h-8 px-3 text-[11px] mono"
              onClick={() => sendSim("reset")}
              disabled={busy}
              title="Wipe the database and replay the two baseline days"
            >
              RESET RUN
            </button>
            <button className="btn btn-ghost h-8 px-3 text-[11px] mono" onClick={() => setOpen(false)}>
              CLOSE
            </button>
          </div>
        </div>

        {error && (
          <div className="panel border-[rgba(240,113,103,0.5)] px-3 py-2">
            <div className="mono text-[11px] text-[var(--bad)]">
              sensing service unreachable — start it with `npm start` in sensing/. {error}
            </div>
          </div>
        )}
        {!state && !error && (
          <div className="panel px-3 py-2">
            <div className="mono text-[11px] text-[var(--faint)]">connecting to the testbed…</div>
          </div>
        )}

        {state && (
          <>
            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <Stat
                label="sim clock"
                value={state.clock.label}
                sub={`${state.clock.shift ? `shift ${state.clock.shift}` : "unoccupied"} · ×${state.clock.sim_minutes_per_second}`}
              />
              <Stat
                label="zone mean · 1.2 m"
                value={state.zone_mean_c == null ? "—" : `${state.zone_mean_c.toFixed(1)} °C`}
                sub={`outdoor ${state.outdoor ? state.outdoor.temp_c.toFixed(1) : "—"} °C`}
                tone={state.zone_mean_c != null && state.zone_mean_c > state.fan.on_c ? "amber" : "muted"}
              />
              <Stat
                label="hotspots now"
                value={`${before} → ${after}`}
                sub="baseline days → with control"
                tone={after < before ? "ok" : "amber"}
              />
              <Stat
                label="measured ACH"
                value={state.ach.available ? state.ach.value!.toFixed(1) : "n/a"}
                sub={
                  state.ach.available
                    ? `${state.ach.inputs.samples} grid points · ${state.ach.inputs.mean_v} m/s`
                    : state.ach.reason ?? "not established"
                }
                tone={state.ach.available ? "ok" : "amber"}
              />
              <Stat
                label="extract fan"
                value={fan?.on ? "ON" : "OFF"}
                sub={`${fan?.m3h ?? 3000} m³/h · ${fan?.energy_shift_kwh.toFixed(2) ?? "0.00"} kWh this shift`}
                tone={fan?.on ? "ok" : "muted"}
              />
              <Stat
                label="ingested rows"
                value={state.ingest.readings.toLocaleString()}
                sub={`MQTT :${state.ingest.mqtt_port} · ${state.ingest.last_ts ? new Date(state.ingest.last_ts).toLocaleTimeString() : "waiting"}`}
              />
            </div>

            <div className="grid gap-3 lg:grid-cols-[1.4fr_1fr]">
              <Section
                n="01"
                title="Nodes — live readings and the hotspot rule"
                right={
                  <span className="mono text-[8px] uppercase tracking-[0.14em] text-[var(--faint)]">
                    above {limit} °C for ≥10% of a shift, ≥2 shifts
                  </span>
                }
              >
                <div className="mono grid grid-cols-[1.4fr_0.5fr_0.5fr_0.9fr_0.9fr] gap-2 border-b border-[var(--line-soft)] pb-1 text-[8px] uppercase tracking-[0.14em] text-[var(--faint)]">
                  <span>node</span>
                  <span>now</span>
                  <span>rh</span>
                  <span>before</span>
                  <span>after</span>
                </div>
                <div className="mt-1">
                  {state.nodes.map((n) => (
                    <NodeRow key={n.id} node={n} limit={limit} />
                  ))}
                </div>
                <div className="mono mt-2 text-[8px] uppercase tracking-[0.14em] text-[var(--faint)]">
                  % of occupied shift minutes above threshold · ● = hotspot · before = D-2/D-1 fan off
                </div>
              </Section>

              <div className="flex flex-col gap-3">
                <Section n="02" title="Fan control — hysteresis, interlock, override">
                  <div className="space-y-1.5">
                    <div className="mono flex items-baseline justify-between text-[11px]">
                      <span className="text-[var(--muted)]">state</span>
                      <span className={fan?.on ? "text-[var(--ok)]" : "text-[var(--faint)]"}>
                        {fan?.on ? "RUNNING" : "STOPPED"}
                      </span>
                    </div>
                    <div className="mono flex items-baseline justify-between text-[11px]">
                      <span className="text-[var(--muted)]">band</span>
                      <span className="text-[var(--faint)]">
                        ON {fan?.on_c} °C · OFF {fan?.off_c} °C
                      </span>
                    </div>
                    <div className="mono text-[10px] leading-4 text-[var(--muted)]">
                      {fan?.decision ? `${fan.decision.at} · ${fan.decision.reason}` : "waiting for the first reading"}
                    </div>
                    {fan?.override?.active && (
                      <div className="mono text-[10px] text-[var(--amber)]">
                        operator override active · {fan.override.on ? "forced ON" : "forced OFF"}
                      </div>
                    )}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      className="btn btn-amber h-8 px-3 text-[11px] mono"
                      onClick={() => request(true)}
                      disabled={busy}
                      title="Manual boost for 60 minutes"
                    >
                      BOOST 60 MIN
                    </button>
                    <button
                      className="btn h-8 px-3 text-[11px] mono"
                      onClick={() => request(false)}
                      disabled={busy}
                      title="Refused during an occupied shift: the extract is mandatory"
                    >
                      STOP FAN
                    </button>
                  </div>
                  {toast && (
                    <div
                      className={`mono mt-2 text-[10px] ${toast.ok ? "text-[var(--ok)]" : "text-[var(--bad)]"}`}
                    >
                      {toast.message}
                    </div>
                  )}
                  <div className="mono mt-2 text-[8px] uppercase tracking-[0.14em] text-[var(--faint)]">
                    mandatory extract · a stop is refused while a shift is occupied
                  </div>
                </Section>

                <Section n="03" title="Controller event log">
                  <div className="space-y-1">
                    {state.events.length === 0 && (
                      <div className="mono text-[10px] text-[var(--faint)]">no events yet</div>
                    )}
                    {state.events.slice(0, 8).map((e, i) => (
                      <div
                        key={`${e.sim_day}-${e.sim_min}-${i}`}
                        className="mono flex items-baseline justify-between gap-2 border-t border-[var(--line-soft)] py-1 text-[10px]"
                      >
                        <span className="text-[var(--faint)]">{fmtMinute(e.sim_day, e.sim_min)}</span>
                        <span
                          className={
                            e.action.includes("blocked") || e.action === "fan_off"
                              ? "text-[var(--amber)]"
                              : "text-[var(--ok)]"
                          }
                        >
                          {e.action}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-right text-[var(--muted)]">
                          {e.reason}
                        </span>
                      </div>
                    ))}
                  </div>
                </Section>
              </div>
            </div>

            <Section n="04" title="Before / after by shift — simulated baseline vs controlled">
              <div className="mb-2">
                <ShiftChart slices={state.history_chart ?? state.history} controlFrom={0} limit={limit} />
              </div>
              <div className="mono grid grid-cols-[0.7fr_0.6fr_0.9fr_0.9fr_1fr_0.7fr] gap-2 border-b border-[var(--line-soft)] pb-1 text-[8px] uppercase tracking-[0.14em] text-[var(--faint)]">
                <span>day</span>
                <span>shift</span>
                <span>mean °C</span>
                <span>peak °C</span>
                <span>minutes hot</span>
                <span>kWh</span>
              </div>
              <div className="mt-1">
                {state.history.map((h) => (
                  <div
                    key={`${h.day}-${h.shift}`}
                    className="mono -mx-1 grid grid-cols-[0.7fr_0.6fr_0.9fr_0.9fr_1fr_0.7fr] items-baseline gap-2 rounded-md border-t border-[var(--line-soft)] px-1 py-1.5 text-[11px] transition-colors hover:bg-white/[0.03]"
                  >
                    <span className={h.day < 0 ? "text-[var(--faint)]" : "text-[var(--muted)]"}>
                      D{h.day}
                    </span>
                    <span className="text-[var(--faint)]">{h.shift}</span>
                    <span className="text-[var(--muted)]">{h.mean_c?.toFixed(1) ?? "—"}</span>
                    <span className={h.peak_c != null && h.peak_c > limit ? "text-[var(--bad)]" : "text-[var(--muted)]"}>
                      {h.peak_c?.toFixed(1) ?? "—"}
                    </span>
                    <span className="text-[var(--faint)]">{h.hot_share_pct.toFixed(1)}%</span>
                    <span className={h.kwh > 0 ? "text-[var(--amber)]" : "text-[var(--faint)]"}>
                      {h.kwh.toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
              <div className="mono mt-2 text-[8px] uppercase tracking-[0.14em] text-[var(--faint)]">
                D-2 and D-1 are the untouched baseline · control starts on D0 · 30 simulated minutes per tick
              </div>
            </Section>

            <div className="panel p-3">
              <div className="mono text-[9px] uppercase tracking-[0.16em] text-[var(--faint)]">
                what is real here
              </div>
              <div className="mono mt-1 text-[10px] leading-4 text-[var(--muted)]">
                Real: the MQTT broker ({state.ingest.broker}), the ingestion service, the Postgres tables and
                queries, the hotspot/ACH rules, the hysteresis controller, the interlock and the event log.
                Simulated: the temperatures, humidity and anemometer grid, published in the exact ESP32 payload
                format (see sensing/firmware/node.ino). This is a testbed run, not plant proof.
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}