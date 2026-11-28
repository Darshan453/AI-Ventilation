import type { Metadata } from "next";
import Link from "next/link";
import NoteLayout from "@/components/site/NoteLayout";

export const metadata: Metadata = { title: "Why an open door moves heat" };

export default function DoorwayNote() {
  return (
    <NoteLayout
      tag="physics"
      title="Why an open door moves more heat than a fan"
      standfirst="A 3 m doorway with an 8 K temperature difference exchanges roughly 3,900 m³/h by buoyancy alone. Here is the arithmetic — and why propped doors wreck an extract balance."
      minutes={5}
    >
      <p>
        A doorway between a warm hall and a cooler bay is not a hole. It is a two-way exchanger: warm air
        leaves through the top half, cool air enters through the bottom, and the boundary between the two sits
        at the neutral plane.
      </p>

      <h2>The relation</h2>
      <p>
        For a wide, sharp-edged opening with buoyancy-driven flow, the volume exchange rate is commonly
        written as:
      </p>
      <div className="l-code">q = ⅓ · C_d · W · H^1.5 · √(g · ΔT / T)</div>
      <p>
        with width W and height H in metres, discharge coefficient C_d ≈ 0.61, gravitational acceleration
        g = 9.81 m/s², absolute temperature T in kelvin, and q in m³/s.
      </p>

      <h2>A worked example</h2>
      <p>
        Take a 2 m wide, 3 m high doorway, 8 K warmer on the hot side, with the hot side at 300 K:
      </p>
      <div className="l-code">{`√(g·ΔT/T) = √(9.81 × 8 / 300) = √0.2616 = 0.511
H^1.5       = 3^1.5 = 5.20
q = ⅓ × 0.61 × 2 × 5.20 × 0.511 ≈ 1.08 m³/s ≈ 3,900 m³/h`}</div>
      <p>
        That is a single door, standing open, with no fan involved — comparable to a mid-size extract unit.
        Because exchange scales with the square root of ΔT, doubling the temperature difference multiplies it
        by about 1.41, so a 16 K split moves roughly 5,500 m³/h.
      </p>

      <h2>Why this matters for extract design</h2>
      <ul>
        <li>
          <strong>Open doors compete with your fan.</strong> If a door exchanges thousands of cubic metres per
          hour by itself, the pressure balance you designed around a closed envelope no longer describes the
          building.
        </li>
        <li>
          <strong>Propped fire doors are ventilation decisions.</strong> A door held open to “help the airflow”
          often short-circuits a cleaner path and moves heat into the corridor instead of out of the hall.
        </li>
        <li>
          <strong>Closed doors isolate zones.</strong> The same physics means a closed door seals the exchange:
          the hot zone keeps its heat and its plume, which is good or bad depending on what you intended.
        </li>
      </ul>

      <h2>What the twin does with it</h2>
      <p>
        All 53 traced doors in the demo plant are physical: they swing on their hinges, they collide with the
        player, and their state changes the airflow. A closed door is sealed; an open one applies the buoyancy
        exchange above, each frame, using the temperature difference across it.
      </p>
      <p>
        The sensing testbed models the same idea in its control logic: the fan&apos;s 60-minute override and
        occupied-shift interlock exist because ventilation state and door state are not independent.
      </p>

      <h2>Where the relation stops</h2>
      <p>
        The formula assumes still air on both sides, no wind, no mechanical pressure difference, and a wide
        sharp-edged opening. Real doorways have wind, stack pressure from the whole building, machinery
        pressure, people traffic and hinged leaves that redirect the jet. Use the number to understand
        magnitude, not to certify a design.
      </p>
      <p>
        <Link href="/app">Open the plant twin</Link> and watch, in Airflow &amp; heat, how air and heat move
        through the doorways between rooms and out of the doors to outside.
      </p>
    </NoteLayout>
  );
}
