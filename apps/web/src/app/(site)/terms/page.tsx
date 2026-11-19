import Link from "next/link";
import type { Metadata } from "next";
import { PageHead } from "@/components/harness/PageParts";

export const metadata: Metadata = { title: "Terms" };

export default function TermsPage() {
  return (
    <main className="l-page">
      <div className="l-wrap">
        <div className="l-page-narrow">
          <PageHead
            eyebrow="Terms"
            title="Terms for using the prototype"
            lede="Short version: this is an early-stage planning instrument provided as-is. It does not sign off a ventilation design, and its outputs must be reviewed by a qualified engineer before they influence safety decisions."
          />

          <div className="l-box l-prose" style={{ marginTop: 48 }}>
            <h2>1 · What this is</h2>
            <p>
              VentTwin is a prototype that reconstructs a facility from a drawing and photos and computes planning
              indicators — zone temperatures, air changes, still-air regions, placement suggestions. It is not a
              certified engineering tool and produces no design approval.
            </p>

            <h2>2 · No warranty</h2>
            <p>
              The software and outputs are provided “as is”, without warranty of any kind. Reconstruction accuracy
              depends on the drawing and photos you supply; flow results come from a fast screen solver that has
              not been validated against measured velocities. Model outputs can be wrong.
            </p>

            <h2>3 · Your responsibility</h2>
            <ul>
              <li>Have a qualified ventilation or safety engineer review anything used for a real decision.</li>
              <li>Do not treat hotspots, ACH values or placement rankings as compliance evidence.</li>
              <li>Only upload drawings and photos you have the right to use.</li>
            </ul>

            <h2>4 · Safety-critical systems</h2>
            <p>
              The sensing testbed includes a fan controller with an occupied-shift interlock, but its readings are
              simulated in this build. Do not connect this prototype to a live safety system without a separate
              engineering review, hardware commissioning and site-specific risk assessment.
            </p>

            <h2>5 · Data and availability</h2>
            <p>
              Data lives on the machine running the stack. You are responsible for backups. Local databases can be
              reset, and the prototype may change between builds without notice.
            </p>

            <h2>6 · Model providers</h2>
            <p>
              Reconstruction calls the model providers configured in your environment, subject to their terms and
              usage limits. You are responsible for those accounts and costs.
            </p>

            <h2>7 · Contact</h2>
            <p>
              Questions about these terms can be raised through the <Link href="/contact">contact page</Link>.
            </p>
          </div>

          <p className="l-hint" style={{ marginTop: 22 }}>
            November 2026 · prototype terms, not a negotiated commercial agreement
          </p>
        </div>
      </div>
    </main>
  );
}
