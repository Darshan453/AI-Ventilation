"use client";

// The landing-page hero: the foundry bay simulating live behind the headline.
import { useMemo, useRef } from "react";
import { ThermalScene, type CamGoal, type SceneMarker, type WalkerProbe } from "@/components/thermal/ThermalScene";
import type { LayerState } from "@/components/thermal/FieldLayers";
import { defaultScenarios } from "@/lib/thermal/pilot";
import { buildDomain } from "@/lib/thermal/run";
import { useLiveSim } from "@/lib/thermal/useLiveSim";
import { schedule, type WorkLoad } from "@/lib/thermal/workrest";
import { DAY, FACTORIES } from "./factories";

const HOUR = 11;

export default function HeroTwin() {
  const spec = useMemo(() => FACTORIES[0].build(), []);
  const cfg = useMemo(() => defaultScenarios(HOUR, DAY.tMax)[1], []);
  const initial = useMemo(() => ({ hour: HOUR, tMax: DAY.tMax, shields: false, closed: [] as string[], speeds: Object.fromEntries(spec.fans.map((f) => [f.id, f.retrofit ? 0 : 1])) }), [spec]);
  const sim = useLiveSim(spec, initial, cfg);
  const { domain } = useMemo(() => buildDomain(spec, true, false, new Set()), [spec]);
  const probe = useRef<WalkerProbe>({ x: 0, z: 0 });
  const layers: LayerState = { slice: "worker", source: "model", particles: true, hotspots: false, zSlice: 12 };
  const home = useMemo<CamGoal>(() => ({ pos: [58, 34, -24], target: [24, 0, 12], key: 0 }), []);
  const row = sim.live?.rows[0];
  const warm = (sim.stats?.simSeconds ?? 0) > 900;
  const markers: SceneMarker[] = useMemo(() => {
    if (!row || !warm) return [];
    return spec.sensors.map((s, i) => ({ s, i })).filter(({ s }) => s.role === "worker").map(({ s, i }, n) => {
      const st = spec.stations.reduce((b, x) => (Math.hypot(x.x - s.x, x.z - s.z) < Math.hypot(b.x - s.x, b.z - s.z) ? x : b), spec.stations[0]);
      const sc = schedule(row.WBGT[i], st.work as WorkLoad);
      return { id: s.id, x: s.x, z: s.z, color: sc.color, title: s.label, value: `${row.WBGT[i].toFixed(1)}°C`, note: sc.short, pulse: sc.level >= 4, scale: 2.4, lift: (n % 3) * 1.5 };
    });
  }, [row, warm, spec]);
  return (
    <div className="hx-twin">
      <ThermalScene spec={spec} domain={domain} live={sim.live} minute={0} layers={layers} cutaway view="orbit" retrofit={false} shields={false}
        hotspotExcess={2} hotNodes={new Set()} probe={probe} camGoal={null} home={home} xray autoRotate markers={markers} showPods={false} />
      <div className="hx-live">
        <i />LIVE SIMULATION · {String(HOUR).padStart(2, "0")}:00, 2 May 2024 · outdoor {row ? row.tOut.toFixed(1) : "—"} °C
        {sim.stats && <span> · {sim.stats.simMinPerSec.toFixed(0)}× real time</span>}
      </div>
    </div>
  );
}
