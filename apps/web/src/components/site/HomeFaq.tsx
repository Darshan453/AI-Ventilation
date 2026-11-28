"use client";

// Tabbed FAQ. Layout adapted from Watermelon UI's "FAQ 2" block
// (ui.watermelon.sh, MIT): category pills over a single-open accordion.
// Re-implemented without Radix/shadcn so it uses the site's own tokens.
import { useId, useState } from "react";
import Link from "next/link";

type Item = { q: string; a: React.ReactNode };
type Category = { id: string; label: string; items: Item[] };

const CATEGORIES: Category[] = [
  {
    id: "model",
    label: "The model",
    items: [
      {
        q: "Is this CFD?",
        a: <>No. The plant-wide airflow screen is a fast 2D solver for layout conversations. The pilot-zone thermal twin is a coarse 3D model — buoyant flow on a 1 m grid with real openings, fans and an energy balance enforced every step. Neither is validated CFD; we label every figure &ldquo;in our model&rdquo;.</>,
      },
      {
        q: "Why WBGT and not just temperature?",
        a: <>Heat stress depends on humidity, radiant heat and air speed as well as air temperature. WBGT combines them and has accepted limits by workload, so we can turn it into safe work/rest minutes per hour.</>,
      },
      {
        q: "Why not just add more fans?",
        a: <>In a hot-process bay, extra air changes barely reach the work zone: hot air stratifies under the roof and much of the load on operators is radiant. That is why the fix pairs fan control with radiant shields and extraction at the source.</>,
      },
    ],
  },
  {
    id: "data",
    label: "Data & proof",
    items: [
      {
        q: "Are the sensor readings real?",
        a: <>Not yet. The pipeline is real — MQTT, ingestion, Postgres, hotspot rule, fan controller and safety interlock — but the readings in this build are simulated and labelled so. Flashing the ESP32 firmware swaps them for real boards with nothing downstream changing.</>,
      },
      {
        q: "How do you prove it wasn't just a cooler week?",
        a: <>Control off and on on alternating days, compared across matched shifts and production levels, using indoor-minus-outdoor temperature so a hot day doesn&apos;t pass for a ventilation failure.</>,
      },
      {
        q: "How do you count energy savings?",
        a: <>Metered fan kWh per shift, before and after. A saving only counts if no workstation got hotter — WBGT, excess heat and hotspot area must all be no worse than baseline.</>,
      },
    ],
  },
  {
    id: "site",
    label: "On site",
    items: [
      {
        q: "Will installation stop production?",
        a: <>No. Sensor nodes are clamp- or magnet-mounted and wireless; nothing is moved. The fan control panel sits beside the existing starter.</>,
      },
      {
        q: "What if the software fails?",
        a: <>Mandatory ventilation never depends on the app. During an occupied shift the extract fan is held on — temperature control cannot switch it off and a stop command is refused by both the software and the relay. A manual override expires on its own.</>,
      },
      {
        q: "What does a pilot cost?",
        a: <>A monitoring kit for one zone is about ₹40–60k (indicative); VFDs about ₹12–20k per fan. We quote payback only from metered data. See <Link href="/method">the method</Link>.</>,
      },
    ],
  },
];

export function HomeFaq() {
  const [cat, setCat] = useState(CATEGORIES[0].id);
  const [open, setOpen] = useState<number | null>(0);
  const base = useId();
  const items = CATEGORIES.find((c) => c.id === cat)?.items ?? [];

  return (
    <section className="hx-sec hx-faq" aria-labelledby={`${base}-h`}>
      <div className="hx-faq-head" data-reveal="children">
        <p className="hx-eyebrow">Questions a jury asks</p>
        <h2 id={`${base}-h`}>Straight answers, limits included.</h2>
      </div>
      <div className="hx-faq-tabs" role="tablist" aria-label="FAQ topics">
        {CATEGORIES.map((c) => (
          <button
            key={c.id}
            role="tab"
            aria-selected={cat === c.id}
            className={cat === c.id ? "on" : ""}
            onClick={() => { setCat(c.id); setOpen(0); }}
          >
            {c.label}
          </button>
        ))}
      </div>
      <div className="hx-faq-list" role="tabpanel">
        {items.map((it, i) => {
          const isOpen = open === i;
          const id = `${base}-${cat}-${i}`;
          return (
            <div key={id} className={`hx-faq-item${isOpen ? " open" : ""}`}>
              <button
                aria-expanded={isOpen}
                aria-controls={id}
                onClick={() => setOpen(isOpen ? null : i)}
              >
                <span>{it.q}</span>
                <i aria-hidden="true">{isOpen ? "−" : "+"}</i>
              </button>
              <div id={id} className="hx-faq-a" hidden={!isOpen}>
                <p>{it.a}</p>
              </div>
            </div>
          );
        })}
      </div>
      <p className="hx-faq-more">More in the <Link href="/faq">FAQ</Link> and the <Link href="/method">method &amp; jury Q&amp;A</Link>.</p>
    </section>
  );
}
