import type { Metadata } from "next";
import Link from "next/link";
import { PageHead, CtaBand } from "@/components/harness/PageParts";

export const metadata: Metadata = { title: "Engineering notes" };

const NOTES = [
  {
    href: "/notes/what-ach-measures",
    tag: "ventilation basics",
    title: "What air changes per hour actually measures",
    standfirst:
      "ACH is the most quoted number in industrial ventilation and the easiest to misread. It assumes the air mixes everywhere — which is exactly what a rack hall fails to do.",
    minutes: 5,
  },
  {
    href: "/notes/still-air-rack-halls",
    tag: "airflow",
    title: "Where still air collects in a rack hall",
    standfirst:
      "Wakes behind racks, plumes above hot machines, stratification under a high ceiling. The dead zones are predictable, and so are the placement mistakes that create them.",
    minutes: 6,
  },
  {
    href: "/notes/doorway-exchange",
    tag: "physics",
    title: "Why an open door moves more heat than a fan",
    standfirst:
      "A 3 m doorway with an 8 K temperature difference exchanges roughly 3,900 m³/h by buoyancy alone. Here is the arithmetic — and why propped doors wreck an extract balance.",
    minutes: 5,
  },
];

export default function NotesPage() {
  return (
    <main className="l-page">
      <div className="l-wrap">
        <PageHead
          eyebrow="Engineering notes"
          title="The ventilation questions that come before the software"
          lede="Short, technical notes on how industrial ventilation behaves — written from the same assumptions the twin uses. Each one states where the model is simple and where you would need a full study."
        >
          <span className="l-chip">no newsletter</span>
          <span className="l-chip">no gated PDFs</span>
        </PageHead>

        <div className="l-note-grid">
          {NOTES.map((note, index) => (
            <Link key={note.href} href={note.href} className="l-note-card">
              <div className="l-note-meta">
                <span>{String(index + 1).padStart(2, "0")} · {note.tag}</span>
                <span>{note.minutes} min</span>
              </div>
              <h2>{note.title}</h2>
              <p>{note.standfirst}</p>
              <span className="more">read the note →</span>
            </Link>
          ))}
        </div>

        <CtaBand
          title="See these effects in a real layout"
          body="The demo twin runs the same rules on a plant floor traced from its drawing."
          actions={[{ href: "/app", label: "Open the plant twin" }]}
        />
      </div>
    </main>
  );
}
