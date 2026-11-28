"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRef } from "react";
import benchmark from "@/lib/thermal/reference/benchmark.json";
import CountUp from "@/components/ui/reactbits/CountUp";
import BlurText from "@/components/ui/reactbits/BlurText";
import SpotlightCard from "@/components/ui/reactbits/SpotlightCard";
import TiltedCard from "@/components/ui/reactbits/TiltedCard";
import { HeroHeading } from "@/components/site/HeroHeading";
import { HomeFaq } from "@/components/site/HomeFaq";
import { useReveal } from "@/components/site/useReveal";
import { StepRail, useMagnetic } from "@/components/site/HomeMotion";
import "./home.css";

const HeroTwin = dynamic(() => import("@/components/studio/HeroTwin"), { ssr: false, loading: () => <div className="hx-twin hx-twin-loading" /> });
const BenchmarkChart = dynamic(() => import("@/components/site/BenchmarkChart").then((m) => m.BenchmarkChart), { ssr: false, loading: () => <div className="hx-chart-loading" /> });
const FlowField = dynamic(() => import("@/components/ui/kokonut/flow-field"), { ssr: false });

const STATS: { to: number; decimals?: number; prefix?: string; suffix: string; text: string; source: string }[] = [
  { to: 82, suffix: "%", text: "of Indian workers studied were exposed above safe heat limits in the hot season.", source: "Venugopal et al., IJERPH 2016" },
  { to: 33.5, decimals: 1, suffix: " °C", text: "WBGT measured at foundry furnaces in India. The limit for continuous heavy work is about 26 °C.", source: "Sharma et al., Work 2025" },
  { to: 90, prefix: "~", suffix: "%", text: "of heat-stress readings in a South Indian steel plant were above the limit for moderate and heavy work.", source: "Krishnamurthy et al., Safety & Health at Work 2017" },
];

const STEPS: [string, string, string, string][] = [
  ["01", "Upload a 2D plan", "A CAD PDF, scan or phone photo. OpenCV traces walls, rooms, doors and machines; AI names them; you check it over your own drawing.", "/app/step-plan.jpg"],
  ["02", "Get a 3D twin", "The whole plant rebuilt in 3D — floors, walls, doors, roof and every machine — inside and out, in the browser.", "/app/step-twin.jpg"],
  ["03", "See air and heat move", "A live 3D heat-and-airflow simulation of the whole plant on real 2024 weather, drawn inside the same model, with every workstation's heat stress.", "/app/step-heat.jpg"],
  ["04", "Apply the fixes", "Roof extracts, make-up louvres, shields and fan control are proposed room by room — apply them in the model and watch the heat drain out.", "/app/step-fix.jpg"],
];

const WHY: [string, string][] = [
  ["Physics, not guesswork", "A real 3D model of buoyant hot air, openings and fans — with the energy balance shown live, so anyone can check it adds up."],
  ["Work time, not just temperature", "We turn heat stress (WBGT) into what a plant manager runs on: how many minutes per hour each workstation can safely work."],
  ["Any floor, in a minute", "A drawing, a traced CAD plan, or a 30-second sketch. It all runs in the browser — no install, no sign-up."],
  ["Savings that don't cook workers", "An energy saving only counts if no workstation got hotter. That rule is built in, not left to a slide."],
];

const LOOP: [string, string][] = [
  ["Measure", "8–12 ESP32 nodes at worker height, ceiling, heat sources, supply, exhaust and outdoors."],
  ["Find", "A hotspot is above the site limit for ≥ 10% of a shift, in ≥ 2 shifts — persistent, not a spike."],
  ["Act", "Existing fans get temperature-triggered control with hysteresis. Mandatory extract stays on in every shift."],
  ["Prove", "Matched shifts, indoor-minus-outdoor, metered kWh. Savings count only if no workstation got hotter."],
];

export function HomeV2() {
  const root = useRef<HTMLElement>(null);
  useReveal(root);
  useMagnetic(root);
  const [b2] = benchmark.days;
  const pour = b2.nodes.find((n) => n.id === "N2")!;
  const bay = b2.nodes.reduce((a, n) => a + n.wbgtMean, 0) / b2.nodes.length;
  return (
    <main className="hx" ref={root}>
      <section className="hx-hero">
        <HeroTwin />
        <div className="hx-hero-shade" />
        <div className="hx-hero-in">
          <p className="hx-eyebrow">For hot shop floors — foundries, forging, glass, textiles</p>
          <HeroHeading />
          <BlurText
            className="hx-lede"
            text="VentTwin turns a 2D floor plan into a 3D twin of your plant, simulates how heat and air move through it, and shows — in the same model — which fixes cool which workstations."
            animateBy="words"
            direction="bottom"
            delay={28}
            trigger="load"
          />
          <div className="hx-ctas">
            <Link href="/app" className="hx-btn hx-btn-hot">Turn a plan into a twin →</Link>
            <Link href="/evidence" className="hx-btn hx-btn-ghost">See the evidence</Link>
          </div>
          <p className="hx-trust"><i />OpenCV + AI plan reading · real 3D physics · real 2024 weather · benchmarked against measured foundry data</p>
        </div>
      </section>

      <section className="hx-sec hx-problem">
        <div data-reveal="children">
          <p className="hx-eyebrow">The problem</p>
          <h2>Indian shop floors are hotter than the rules allow — and nobody can see where.</h2>
        </div>
        <div className="hx-stats" data-reveal="children">
          {STATS.map((s) => (
            <div key={s.source}>
              <b><CountUp to={s.to} decimals={s.decimals} prefix={s.prefix} suffix={s.suffix} duration={1.8} /></b>
              <p>{s.text}</p>
              <small>{s.source}</small>
            </div>
          ))}
        </div>
        <p className="hx-note" data-reveal>Fans run flat-out all day anyway. Plants pay for the power and still can&apos;t say which workstation is unsafe, or whether a new fan would help.</p>
      </section>

      <section className="hx-sec" id="how">
        <div data-reveal="children">
          <p className="hx-eyebrow">How it works</p>
          <h2>From a drawing to tested fixes — in one model.</h2>
        </div>
        <StepRail labels={["Plan", "3D twin", "Airflow & heat", "Fixes"]} />
        <div className="hx-steps" data-reveal="children">
          {STEPS.map(([n, t, d, img]) => (
            <article key={n}>
              <TiltedCard
                imageSrc={img}
                altText={t}
                containerHeight="auto"
                containerWidth="100%"
                imageHeight="100%"
                imageWidth="100%"
                rotateAmplitude={9}
                scaleOnHover={1.03}
                showTooltip={false}
                gyroscope={false}
                intro={false}
                radius={18}
                glare={0.35}
                className="hx-tilt"
              />
              <span>{n}</span>
              <h3>{t}</h3>
              <p>{d}</p>
            </article>
          ))}
        </div>
        <div className="hx-center"><Link href="/app" className="hx-btn hx-btn-hot">Open the sample plant — no sign-up</Link></div>
      </section>

      <section className="hx-sec">
        <div data-reveal="children">
          <p className="hx-eyebrow">Why it&apos;s different</p>
          <h2>Not another sensor dashboard.</h2>
        </div>
        <div className="hx-why" data-reveal="children">
          {WHY.map(([t, d]) => (
            <SpotlightCard key={t} className="hx-spot" spotlightColor="#ff8a3d" intensity={0.2} borderGlow={0.7} spotlightSize={260}>
              <h3>{t}</h3>
              <p>{d}</p>
            </SpotlightCard>
          ))}
        </div>
      </section>

      <section className="hx-sec">
        <div data-reveal="children">
          <p className="hx-eyebrow">The pilot</p>
          <h2>Measure first. Act second. Prove it.</h2>
        </div>
        <ol className="hx-loop" data-reveal="children">
          {LOOP.map(([t, d], i) => (
            <li key={t}><span>{String(i + 1).padStart(2, "0")}</span><h3>{t}</h3><p>{d}</p></li>
          ))}
        </ol>
      </section>

      <section className="hx-sec hx-proof">
        <div data-reveal="children">
          <p className="hx-eyebrow">Checked against reality</p>
          <h2>The model lands where real foundries were measured.</h2>
          <p>We ran our demo foundry on the real weather of 2 May 2024 and compared it with WBGT that researchers measured in Indian foundries. Pouring and the whole-bay average fall inside the measured range; at the furnace the model runs 1.5–2.5 °C hot — exactly what on-site calibration fixes.</p>
          <Link href="/evidence" className="hx-link">Read the full comparison →</Link>
        </div>
        <div className="hx-proof-card" data-reveal>
          <BenchmarkChart height={260} />
          <table>
            <thead><tr><th /><th>Measured</th><th>VentTwin</th></tr></thead>
            <tbody>
              <tr><td>Pouring</td><td>32.9 ± 0.7 °C</td><td>{pour.wbgtMean.toFixed(1)} °C <em className="ok">in range</em></td></tr>
              <tr><td>Whole foundry bay</td><td>33.0 ± 3.2 °C</td><td>{bay.toFixed(1)} °C <em className="ok">in range</em></td></tr>
              <tr><td>Furnace operator</td><td>33.5 ± 0.8 °C</td><td>{b2.nodes[0].wbgtMean.toFixed(1)} °C <em className="warn">runs hot</em></td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <HomeFaq />

      <section className="hx-final">
        <FlowField className="hx-flow" density={0.9} speed={0.8} />
        <div className="hx-final-in" data-reveal="children">
          <h2>Turn your plan into a twin now.</h2>
          <p>Then put sensors where the model says the heat is, and prove the fix on site in four weeks.</p>
          <div className="hx-ctas">
            <Link href="/app" className="hx-btn hx-btn-hot">Build my plant twin →</Link>
            <Link href="/method" className="hx-btn hx-btn-ghost">How the site pilot works</Link>
          </div>
        </div>
      </section>
    </main>
  );
}
