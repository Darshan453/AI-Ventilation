"use client";

import { useProjectStore } from "@/lib/store";

function Stat({
  label,
  value,
  sub,
  tone = "muted",
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: "ok" | "amber" | "muted";
}) {
  const color = tone === "ok" ? "text-[var(--ok)]" : tone === "amber" ? "text-[var(--amber)]" : "";
  return (
    <div className="panel-soft px-3 py-2">
      <div className="mono text-[9px] uppercase tracking-[0.14em] text-[var(--faint)]">{label}</div>
      <div className={`mono mt-1 text-[17px] leading-none ${color}`}>{value}</div>
      {sub && <div className="mono mt-1 text-[9px] text-[var(--faint)]">{sub}</div>}
    </div>
  );
}

function Section({
  n,
  title,
  children,
}: {
  n: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="panel p-4">
      <div className="flex items-baseline gap-2">
        <span className="mono text-[10px] text-[var(--amber)]">{n}</span>
        <span className="text-[12px] font-semibold">{title}</span>
      </div>
      <div className="mt-3">{children}</div>
    </div>
  );
}

export default function VentPanel() {
  const vent = useProjectStore((s) => s.vent);
  const open = useProjectStore((s) => s.ventPanel);
  const setOpen = useProjectStore((s) => s.setVentPanel);
  const showFlow = useProjectStore((s) => s.showFlow);
  const toggleFlow = useProjectStore((s) => s.toggleFlow);
  if (!open || !vent) return null;

  const { baseline: b, post: p, room, pilot, energy, hotspots, flow, rooms } = vent;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-[#05080b]/95 backdrop-blur-sm">
      <div className="mx-auto flex min-h-full w-full max-w-5xl flex-col gap-3 p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="chip chip-amber">VENT REPORT</span>
            <div className="text-[14px] font-semibold">Baseline vs. proposed extraction</div>
            <span className="mono text-[9px] uppercase tracking-[0.16em] text-[var(--faint)]">
              pilot · {pilot.name} · modelled estimate
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              className={`btn h-8 px-3 text-[11px] mono ${showFlow ? "btn-amber" : ""}`}
              onClick={toggleFlow}
            >
              AIRFLOW {showFlow ? "ON" : "OFF"}
            </button>
            <button className="btn btn-ghost h-8 px-3 text-[11px] mono" onClick={() => setOpen(false)}>
              CLOSE
            </button>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-4">
          <Stat label="air changes / h" value={`${room.ach_baseline} → ${room.ach_post.toFixed(1)}`} sub={`+${pilot.ach_gain_pct.toFixed(0)}%`} tone="ok" />
          <Stat label="avg exposure index" value={`${b.exposure_index.toFixed(2)} → ${p.exposure_index.toFixed(2)}`} sub={`−${pilot.exposure_cut_pct.toFixed(0)}%`} tone="ok" />
          <Stat label="avg PM2.5" value={`${b.avg_pm25.toFixed(0)} → ${p.avg_pm25.toFixed(0)}`} sub="µg/m³" tone="ok" />
          <Stat label="avg temp" value={`${b.avg_temp_c.toFixed(1)} → ${p.avg_temp_c.toFixed(1)}`} sub={`−${pilot.temp_drop_c.toFixed(1)} °C`} tone="ok" />
        </div>

        <div className="grid gap-3 lg:grid-cols-2">
          <Section n="01" title="Baseline and post-solution parameters">
            <div className="space-y-1">
              {[
                ["Temperature", `${b.avg_temp_c.toFixed(1)} °C`, `${p.avg_temp_c.toFixed(1)} °C`],
                ["Air speed", `${b.avg_airspeed_ms.toFixed(2)} m/s`, `${p.avg_airspeed_ms.toFixed(2)} m/s`],
                ["PM2.5", `${b.avg_pm25.toFixed(1)} µg/m³`, `${p.avg_pm25.toFixed(1)} µg/m³`],
                ["CO₂", `${b.avg_co2} ppm`, `${p.avg_co2} ppm`],
                ["Exposure index", b.exposure_index.toFixed(3), p.exposure_index.toFixed(3)],
              ].map(([k, base, post]) => (
                <div
                  key={k}
                  className="mono flex items-center justify-between border-t border-[var(--line-soft)] py-1.5 text-[11px]"
                >
                  <span className="text-[var(--muted)]">{k}</span>
                  <span className="text-[var(--faint)]">{base}</span>
                  <span className="text-[var(--ok)]">{post}</span>
                </div>
              ))}
            </div>
            <div className="mono mt-2 text-[8px] uppercase tracking-[0.14em] text-[var(--faint)]">
              average over {vent.sensors.length} sensor nodes
            </div>
          </Section>

          <Section n="02" title="Hotspot locations identified">
            <div className="space-y-2">
              {hotspots.map((h) => (
                <div key={h.sensor} className="rounded-md border border-[var(--line-soft)] px-2.5 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="truncate text-[12px]">
                      <span className="mono mr-2 text-[var(--amber)]">#{h.rank}</span>
                      {h.label}
                    </div>
                    <span className="mono text-[10px] text-[var(--faint)]">
                      {h.position[0].toFixed(1)}, {h.position[1].toFixed(1)} m
                    </span>
                  </div>
                  <div className="mt-1.5 h-1 w-full rounded bg-[#1a232c]">
                    <div
                      className="h-1 rounded bg-[var(--bad)]"
                      style={{ width: `${Math.min(100, h.exposure * 100)}%` }}
                    />
                  </div>
                  <div className="mono mt-1 text-[9px] uppercase tracking-wider text-[var(--faint)]">
                    {h.zone} · exposure {h.exposure.toFixed(2)} · {h.pm25.toFixed(0)} µg/m³ · {h.temp_c.toFixed(1)} °C
                  </div>
                </div>
              ))}
              {!hotspots.length && (
                <div className="mono text-[11px] text-[var(--faint)]">No heat sources found in the twin.</div>
              )}
            </div>
          </Section>

          <Section n="03" title="Air-change / airflow improvement">
            <div className="grid grid-cols-3 gap-2">
              <Stat label="baseline ACH" value={room.ach_baseline.toFixed(1)} sub={`${room.volume_m3} m³ room`} />
              <Stat label="proposed ACH" value={room.ach_post.toFixed(1)} sub={`${energy.fans_proposed} fans`} tone="ok" />
              <Stat label="gain" value={`+${pilot.ach_gain_pct.toFixed(0)}%`} sub="air changes" tone="ok" />
            </div>
          </Section>

          <Section n="04" title="Work-zone exposure / comfort">
            <div className="grid grid-cols-3 gap-2">
              <Stat label="exposure now" value={b.exposure_index.toFixed(2)} sub="0 low · 1 severe" tone="amber" />
              <Stat label="exposure after" value={p.exposure_index.toFixed(2)} sub={`−${pilot.exposure_cut_pct.toFixed(0)}%`} tone="ok" />
              <Stat label="air speed" value={`${b.avg_airspeed_ms.toFixed(2)} → ${p.avg_airspeed_ms.toFixed(2)}`} sub="m/s at work zone" tone="ok" />
            </div>
            <div className="mono mt-2 text-[10px] leading-4 text-[var(--muted)]">
              {pilot.exposure_cut_pct >= 20
                ? "Operators at the hottest machines move from the high-exposure band into the moderate band."
                : "Exposure improves but stays near the high band — add capture at the second hotspot."}
            </div>
          </Section>

          <Section n="05" title="Ventilation energy monitored">
            <div className="grid grid-cols-3 gap-2">
              <Stat label="baseline kWh/yr" value={energy.kwh_year_baseline.toLocaleString()} sub={`${energy.fans_baseline} fan`} />
              <Stat label="proposed kWh/yr" value={energy.kwh_year_post.toLocaleString()} sub={`${energy.fans_proposed} fans · ${energy.fan_kw} kW`} tone="amber" />
              <Stat label="delta" value={`+${energy.delta_pct.toFixed(0)}%`} sub="fan energy" tone="amber" />
            </div>
            <div className="mono mt-2 text-[9px] leading-4 text-[var(--faint)]">{energy.note}</div>
          </Section>

          <Section n="06" title="Pilot-area improvement demonstrated">
            <div className="grid grid-cols-2 gap-2">
              <Stat label="pilot zone" value={pilot.name} sub="selected from hotspot #1" />
              <Stat label="exposure cut" value={`−${pilot.exposure_cut_pct.toFixed(0)}%`} sub="average across nodes" tone="ok" />
              <Stat label="PM2.5 cut" value={`−${pilot.pm_cut_pct.toFixed(0)}%`} sub="particulate load" tone="ok" />
              <Stat label="temp drop" value={`−${pilot.temp_drop_c.toFixed(1)} °C`} sub="air temperature" tone="ok" />
            </div>
          </Section>
        </div>

        <Section n="07" title={`Whole-floor room breakdown · ${rooms.length} rooms`}>
          <div className="mono grid grid-cols-[1.6fr_0.6fr_0.6fr_0.9fr_0.9fr_0.7fr] gap-2 border-b border-[var(--line-soft)] pb-1 text-[8px] uppercase tracking-[0.14em] text-[var(--faint)]">
            <span>room</span>
            <span>area</span>
            <span>nodes</span>
            <span>exposure</span>
            <span>pm2.5</span>
            <span>ach</span>
          </div>
          <div className="mt-1 space-y-0.5">
            {rooms.map((rm) => (
              <div
                key={rm.id}
                className="mono grid grid-cols-[1.6fr_0.6fr_0.6fr_0.9fr_0.9fr_0.7fr] items-baseline gap-x-2 border-t border-[var(--line-soft)] py-1.5 text-[11px]"
              >
                <span className="min-w-0">
                  <span className="block truncate text-[var(--muted)]">
                    {rm.name}
                    {rm.fans > 0 && <span className="ml-1.5 text-[var(--amber)]">+fan</span>}
                  </span>
                  {rm.worst && (
                    <span className="block truncate text-[8px] uppercase tracking-wider text-[var(--faint)]">
                      worst · {rm.worst.label} {rm.worst.exposure.toFixed(2)}
                    </span>
                  )}
                </span>
                <span className="text-[var(--faint)]">{rm.area_m2.toFixed(0)} m²</span>
                <span className="text-[var(--faint)]">{rm.sensors}</span>
                <span>
                  {rm.baseline && rm.post ? (
                    <>
                      <span className="text-[var(--faint)]">{rm.baseline.exposure_index.toFixed(2)}</span>
                      <span className="mx-1 text-[var(--faint)]">→</span>
                      <span className="text-[var(--ok)]">{rm.post.exposure_index.toFixed(2)}</span>
                    </>
                  ) : (
                    <span className="text-[var(--faint)]">—</span>
                  )}
                </span>
                <span className="text-[var(--faint)]">
                  {rm.baseline && rm.post
                    ? `${rm.baseline.avg_pm25.toFixed(0)} → ${rm.post.avg_pm25.toFixed(0)}`
                    : "—"}
                </span>
                <span className="text-[var(--faint)]">
                  {rm.ach_baseline.toFixed(1)}
                  {rm.ach_post > rm.ach_baseline && (
                    <span className="text-[var(--ok)]"> → {rm.ach_post.toFixed(1)}</span>
                  )}
                </span>
              </div>
            ))}
          </div>
          <div className="mono mt-2 text-[8px] uppercase tracking-[0.14em] text-[var(--faint)]">
            exposure averaged over each room&apos;s machine and ambient nodes · rooms above 0.6 get a local extract fan
          </div>
        </Section>

        <div className="panel p-4">
          <div className="mono text-[9px] uppercase tracking-[0.16em] text-[var(--faint)]">
            model assumptions · {flow.nx}×{flow.nz} flow grid
          </div>
          <ul className="mt-2 list-disc space-y-1 pl-4 text-[10px] leading-4 text-[var(--muted)]">
            {vent.assumptions.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
