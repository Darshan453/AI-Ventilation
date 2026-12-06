import type { Metadata } from "next";
import Link from "next/link";
import NoteLayout from "@/components/site/NoteLayout";

export const metadata: Metadata = { title: "Where still air collects" };

export default function StillAirNote() {
  return (
    <NoteLayout
      tag="airflow"
      title="Where still air collects in a rack hall"
      standfirst="Wakes behind racks, plumes above hot machines, stratification under a high ceiling. The dead zones are predictable, and so are the placement mistakes that create them."
      minutes={6}
      next={{ href: "/notes/doorway-exchange", label: "Why doors move heat" }}
    >
      <p>
        “There is no airflow here” is usually wrong. Air is moving — just slowly, and in a loop that does not
        exchange with the rest of the hall. The useful question is where those loops form, because rack halls
        produce the same four patterns in almost every layout.
      </p>

      <h2>1 · Obstacle wakes</h2>
      <p>
        Every rack is a bluff body. Behind it, the flow separates and forms a wake: a recirculating pocket fed
        by shear at its edges but never flushed by the main stream. The pocket is roughly as tall as the rack
        and extends several rack depths downstream. Put a machine or a work position there and it sits in
        yesterday&apos;s air.
      </p>
      <p>
        Wakes are also where heat accumulates. A hot surface inside a wake heats the pocket, the pocket
        stratifies, and the temperature climbs with no fresh air arriving to dilute it.
      </p>

      <h2>2 · Thermal plumes that bypass the breathing zone</h2>
      <p>
        A hot machine is a chimney. Air accelerates upward over it and carries heat toward the roof, which is
        useful only if the extract is above the plume. If extract sits at the opposite end of the hall, the
        plume climbs, spreads under the ceiling and returns down a wall somewhere far from the machine —
        often into an aisle that now looks warm for no obvious reason.
      </p>

      <h2>3 · Stratification under a high ceiling</h2>
      <p>
        In a tall hall, warm air collects in a stable layer at the top. If the supply enters low and extract
        is also low, that layer never leaves; if both are high, the occupied zone is bypassed. The vertical
        position of both ends matters more than their rating.
      </p>

      <h2>4 · Corners the jet never reaches</h2>
      <p>
        Supply jets have a throw length. Beyond it, momentum is spent and the room takes over. Corners,
        recesses and the far side of a partition frequently sit outside the throw, which is why two identical
        halls with different inlet positions behave differently.
      </p>

      <h2>The 0.25 m/s working threshold</h2>
      <p>
        The twin marks a region as still air below <strong>0.25 m/s</strong> at occupied height. This is a
        planning threshold chosen to surface stagnant regions on screen — not a comfort standard, and not a
        health limit. Comfort guidance and contaminant exposure are separate questions with their own
        criteria.
      </p>
      <p>
        What the threshold is good at is comparison: two fan positions on the same scene, ranked by how much
        still area each one clears. That is a decision aid, not a verification.
      </p>

      <h2>Placement heuristics that survive contact with racks</h2>
      <ul>
        <li>Aim flow <strong>along</strong> the aisle, not across it; racks then form walls instead of blockers.</li>
        <li>Put extract <strong>above or adjacent to</strong> the heat source, so the plume is captured before it spreads.</li>
        <li>Keep the makeup-air path short and predictable; a fan fighting a closed zone just recirculates.</li>
        <li>Check the doorway draft. A propped door can dominate the local field and pull air away from where you aimed it.</li>
        <li>Re-check after moving one rack — wakes scale with the obstacle, so a small move is not always a small change.</li>
      </ul>

      <h2>How the twin handles it</h2>
      <p>
        The screen-space solver treats every machine as an obstacle and produces wakes, stagnation regions and
        flow lines for the current layout. The advisor then searches eight bearings × four radii for a fan
        position, runs 26–60 candidate solves in roughly 0.2 s, and ranks positions by cleared still-air area.
      </p>
      <p>
        It is fast enough to argue with, and it is not CFD. A validated OpenFOAM study on the same scene graph
        is the intended verification step when a decision matters. Until then, treat the ranking as a shortlist
        to test, not a result to sign.
      </p>
      <p>
        <Link href="/app">Open the plant twin</Link> and switch on
        “Moving air” to see where the air goes still.
      </p>
    </NoteLayout>
  );
}
