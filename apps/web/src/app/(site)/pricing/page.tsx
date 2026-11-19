import Link from "next/link";
import type { Metadata } from "next";
import PageIntro from "@/components/site/PageIntro";

export const metadata: Metadata = { title: "Pricing" };

const TIERS = [
  {
    name: "Evaluation",
    price: "Free",
    note: "self-hosted",
    body: "Run the full stack on your own machine with the bundled demo plant.",
    items: [
      "Demo twin and project index",
      "Sensing testbed with simulated nodes",
      "Documentation and rule tests",
      "No account, no telemetry",
    ],
    cta: { href: "/docs", label: "Read the quickstart", style: "btn" },
    featured: false,
  },
  {
    name: "Pilot",
    price: "Quoted",
    note: "per zone",
    body: "One zone of your plant, traced and analysed against the questions you actually have.",
    items: [
      "Drawing traced at a measured scale",
      "Twin built from photos you supply",
      "Hotspot, ACH and still-air analysis",
      "Flow advisor placement runs",
      "Per-zone ventilation report",
      "Two scenario revisions",
    ],
    cta: { href: "/contact", label: "Request a pilot", style: "btn btn-amber" },
    featured: true,
  },
  {
    name: "Deployment",
    price: "Quoted",
    note: "per site",
    body: "Instrumented monitoring on the floor, using hardware you own or buy.",
    items: [
      "Node firmware and gateway setup",
      "Controller and interlock configuration",
      "Site-specific thresholds and shifts",
      "Report templates and handover",
    ],
    cta: { href: "/contact", label: "Talk to us", style: "btn" },
    featured: false,
  },
];

export default function PricingPage() {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 pb-16 pt-6">
      <PageIntro
        eyebrow="pricing"
        title="Priced per zone, quoted after we see the drawing"
        lede="There is no self-serve checkout, because a pilot depends on the drawing, the photo coverage and the questions you need answered. The evaluation tier is free and complete enough to judge the product."
      >
        <span className="chip">pilot = one zone</span>
        <span className="chip">no subscription tiers yet</span>
      </PageIntro>

      <div className="mt-4 grid gap-3 lg:grid-cols-3">
        {TIERS.map((tier) => (
          <div
            key={tier.name}
            className={`panel flex flex-col p-6 ${tier.featured ? "ring-1 ring-[rgba(245,165,36,0.35)]" : ""}`}
          >
            <div className="flex items-center justify-between">
              <div className="text-[15px] font-semibold">{tier.name}</div>
              {tier.featured && <span className="chip chip-amber">start here</span>}
            </div>
            <div className="mt-4 flex items-baseline gap-2">
              <span className="mono text-[27px] leading-none tracking-[-0.03em]">{tier.price}</span>
              <span className="mono text-[10px] uppercase tracking-[0.12em] text-[var(--faint)]">{tier.note}</span>
            </div>
            <p className="mt-3 text-[12px] leading-5 text-[var(--muted)]">{tier.body}</p>
            <ul className="mt-4 grid flex-1 gap-2">
              {tier.items.map((item) => (
                <li key={item} className="flex gap-2 text-[12px] leading-5 text-[var(--muted)]">
                  <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-[var(--amber)]" aria-hidden />
                  {item}
                </li>
              ))}
            </ul>
            <Link href={tier.cta.href} className={`${tier.cta.style} mt-6 w-full`}>
              {tier.cta.label}
            </Link>
          </div>
        ))}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_1fr]">
        <div className="panel p-6">
          <h2 className="text-[19px] font-semibold tracking-tight">What sets the quote</h2>
          <div className="prose-site">
            <ul>
              <li><strong>Drawing quality</strong> — a vector PDF traces quickly; a scanned or hand-drawn plan needs more work.</li>
              <li><strong>Photo coverage</strong> — 5–6 tagged photos per area is the working rule; gaps make the twin guess.</li>
              <li><strong>Zone extent</strong> — one process hall is a pilot; a whole plant is a deployment.</li>
              <li><strong>Questions</strong> — placements and scenarios are bounded in the pilot scope, not open-ended consulting.</li>
              <li><strong>Hardware</strong> — only for deployment, and only if you want instrumented monitoring.</li>
            </ul>
          </div>
        </div>
        <div className="panel p-6">
          <h2 className="text-[19px] font-semibold tracking-tight">What is not for sale yet</h2>
          <div className="prose-site">
            <ul>
              <li><strong>Certified ventilation design</strong> — the twin is a planning instrument, not a signed engineering deliverable.</li>
              <li><strong>CFD validation studies</strong> — the OpenFOAM path is planned, not delivered.</li>
              <li><strong>Turnkey sensor installation</strong> — the firmware and pipeline are ready; site electrical work is not ours.</li>
            </ul>
            <p className="mt-3">
              We would rather decline a scope than sell a number the model cannot support.
            </p>
          </div>
        </div>
      </div>

      <div className="band mt-4 flex flex-col items-start justify-between gap-4 p-6 sm:flex-row sm:items-center">
        <div className="text-[12.5px] leading-5 text-[var(--muted)]">
          Not sure which tier fits? Send one drawing page and the questions you need answered.
        </div>
        <Link href="/contact" className="btn btn-amber shrink-0">
          Build a pilot brief
        </Link>
      </div>
    </main>
  );
}
