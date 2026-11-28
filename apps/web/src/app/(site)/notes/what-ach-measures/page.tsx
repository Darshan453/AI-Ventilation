import type { Metadata } from "next";
import Link from "next/link";
import NoteLayout from "@/components/site/NoteLayout";

export const metadata: Metadata = { title: "What ACH actually measures" };

export default function AchNote() {
  return (
    <NoteLayout
      tag="ventilation basics"
      title="What air changes per hour actually measures"
      standfirst="ACH is the most quoted number in industrial ventilation and the easiest to misread. It assumes the air mixes everywhere — which is exactly what a rack hall fails to do."
      minutes={5}
      next={{ href: "/notes/still-air-rack-halls", label: "Where still air collects" }}
    >
      <p>
        Air changes per hour is a ratio: the volume of air moved through a space in an hour, divided by the
        volume of the space itself.
      </p>
      <div className="l-code">{`ACH = Q / V
Q = volumetric flow (m³/h)
V = room volume (m³)`}</div>
      <p>
        A 1,000 m³ hall with 6,000 m³/h of extract runs at 6 ACH. On a drawing, that looks like a clean number
        to compare two proposals. It is not a measurement of what a person breathes.
      </p>

      <h2>The assumption hiding inside the number</h2>
      <p>
        ACH inherits a <strong>well-mixed</strong> assumption: the volume is treated as one stirred tank, so
        six changes mean every cubic metre sees six exchanges. Real halls are not stirred tanks. Supply jets
        travel as narrow streams, extract points pull from a short radius, racks split the space into
        corridors, and warm air stratifies under the roof.
      </p>
      <p>
        The consequence is that the same 6 ACH can mean very different local conditions. Air that travels from
        inlet to extract without crossing the occupied zone — short-circuiting — contributes fully to the
        number while contributing nothing to the aisle.
      </p>

      <h2>How the number is actually obtained</h2>
      <p>
        In the twin and the sensing testbed, ACH is computed from a velocity field across the openings rather
        than assumed from fan ratings:
      </p>
      <ul>
        <li>Sample a grid of velocity points across the relevant openings.</li>
        <li>Take the mean velocity and multiply by the opening area to get Q.</li>
        <li>Divide by the zone volume and scale to per-hour units.</li>
        <li>If fewer than eight usable grid points exist, report ACH as unavailable instead of guessing.</li>
      </ul>
      <p>
        That last rule matters more than it looks. A number with no support is worse than a gap, because it
        gets compared against other numbers.
      </p>

      <h2>What to pair it with</h2>
      <p>
        ACH answers “how much air is moving through the volume”, not “is the air reaching this machine”. In
        practice it needs three companions:
      </p>
      <ul>
        <li><strong>Local velocity</strong> at the occupied height, which exposes dead corners.</li>
        <li><strong>Temperature or contaminant distribution</strong>, which shows where the air is going.</li>
        <li><strong>The path</strong> from supply to extract — whether it crosses the zone you care about.</li>
      </ul>
      <p>
        The demo twin shows ACH next to still-air regions and temperature for exactly this reason: the ratio
        alone can look healthy while an aisle sits at 0.05 m/s.
      </p>

      <h2>When to stop using it</h2>
      <p>
        For a compliance argument, a contaminant with a health limit, or a design sign-off, ACH is a
        screening input, not evidence. Those cases need tracer testing, a validated CFD study or measured
        concentrations. The honest role of a planning tool is to show where a full study is worth paying for.
      </p>
      <p>
        See how the twin reports it in the{" "}
        <Link href="/app">plant twin</Link>, or read the rule in{" "}
        <Link href="/docs#rules">the docs</Link>.
      </p>
    </NoteLayout>
  );
}
