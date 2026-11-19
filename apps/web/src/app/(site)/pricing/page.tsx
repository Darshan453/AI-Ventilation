import Link from "next/link";
import type { Metadata } from "next";
import { PageHead, CtaBand } from "@/components/harness/PageParts";

export const metadata: Metadata = { title: "Pricing" };

const TIERS = [
  {
    name: "Evaluation",
    price: "Free",
    note: "this machine · no account",
    body: "Run the full stack on your own machine with the bundled demo plant.",
    items: [
      "Demo twin and project index",
      "Sensing testbed with simulated nodes",
      "Documentation and rule tests",
      "No account, no telemetry",
    ],
    cta: { href: "/docs", label: "Read the quickstart" },
    featured: false,
  },
  {
    name: "Pilot",
    price: "Quoted",
    note: "per zone · typically one hall",
    body: "One zone of your plant, traced and analysed against the questions you actually have.",
    items: [
      "Drawing traced at a measured scale",
      "Twin built from photos you supply",
      "Hotspot, ACH and still-air analysis",
      "Flow advisor placement runs",
      "Per-zone ventilation report",
      "Two scenario revisions",
    ],
    cta: { href: "/contact", label: "Request a pilot" },
    featured: true,
  },
  {
    name: "Deployment",
    price: "Quoted",
    note: "per site · multi-zone",
    body: "Instrumented monitoring on the floor, using hardware you own or buy.",
    items: [
      "Node firmware and gateway setup",
      "Controller and interlock configuration",
      "Site-specific thresholds and shifts",
      "Report templates and handover",
    ],
    cta: { href: "/contact", label: "Talk to us" },
    featured: false,
  },
];

export default function PricingPage() {
  return (
    <main className="l-page">
      <div className="l-wrap">
        <PageHead
          eyebrow="Pricing"
          title="Priced per zone, quoted after we see the drawing"
          lede="There is no self-serve checkout, because a pilot depends on the drawing, the photo coverage and the questions you need answered. The evaluation tier is free and complete enough to judge the product."
        >
          <span className="l-chip">pilot = one zone</span>
          <span className="l-chip">no subscription tiers yet</span>
        </PageHead>

        <div className="l-prices">
          {TIERS.map((tier) => (
            <div key={tier.name} className={"l-price" + (tier.featured ? " rec" : "")}>
              <div className="l-price-top">
                <span className="l-price-name">{tier.name}</span>
                {tier.featured && <span className="l-price-tag">Recommended</span>}
              </div>
              <div className="amount">{tier.price}</div>
              <div className="per">{tier.note}</div>
              <p className="desc">{tier.body}</p>
              <ul>
                {tier.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              <Link
                href={tier.cta.href}
                className={"l-btn " + (tier.featured ? "l-btn-light" : "l-btn-ghost")}
              >
                {tier.cta.label}
              </Link>
            </div>
          ))}
        </div>

        <div className="l-grid l-grid-2 l-sec">
          <div className="l-box">
            <h2 className="l-h2 l-h2-sm">What sets the quote</h2>
            <div className="l-prose" style={{ marginTop: 18 }}>
              <ul>
                <li><strong>Drawing quality</strong> — a vector PDF traces quickly; a scanned or hand-drawn plan needs more work.</li>
                <li><strong>Photo coverage</strong> — 5–6 tagged photos per area is the working rule; gaps make the twin guess.</li>
                <li><strong>Zone extent</strong> — one process hall is a pilot; a whole plant is a deployment.</li>
                <li><strong>Questions</strong> — placements and scenarios are bounded in the pilot scope, not open-ended consulting.</li>
                <li><strong>Hardware</strong> — only for deployment, and only if you want instrumented monitoring.</li>
              </ul>
            </div>
          </div>
          <div className="l-box">
            <h2 className="l-h2 l-h2-sm">What is not for sale yet</h2>
            <div className="l-prose" style={{ marginTop: 18 }}>
              <ul>
                <li><strong>Certified ventilation design</strong> — the twin is a planning instrument, not a signed engineering deliverable.</li>
                <li><strong>CFD validation studies</strong> — the OpenFOAM path is planned, not delivered.</li>
                <li><strong>Turnkey sensor installation</strong> — the firmware and pipeline are ready; site electrical work is not ours.</li>
              </ul>
              <p>
                We would rather decline a scope than sell a number the model cannot support.
              </p>
            </div>
          </div>
        </div>

        <CtaBand
          title="Not sure which tier fits?"
          body="Send one drawing page and the questions you need answered."
          actions={[{ href: "/contact", label: "Build a pilot brief" }]}
        />
      </div>
    </main>
  );
}
