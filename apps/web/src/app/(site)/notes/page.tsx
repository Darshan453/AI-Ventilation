import type { Metadata } from "next";
import Link from "next/link";
import PageIntro from "@/components/site/PageIntro";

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
    <main className="mx-auto w-full max-w-6xl px-4 pb-16 pt-6">
      <PageIntro
        eyebrow="engineering notes"
        title="The ventilation questions that come before the software"
        lede="Short, technical notes on how industrial ventilation behaves — written from the same assumptions the twin uses. Each one states where the model is simple and where you would need a full study."
      >
        <span className="chip">no newsletter</span>
        <span className="chip">no gated PDFs</span>
      </PageIntro>

      <div className="mt-4 grid gap-3 lg:grid-cols-3">
        {NOTES.map((note, index) => (
          <Link
            key={note.href}
            href={note.href}
            className="panel group flex flex-col p-5 transition-colors hover:border-[#2b3b4a]"
          >
            <div className="flex items-center justify-between">
              <span className="mono text-[9.5px] uppercase tracking-[0.16em] text-[var(--amber)]">
                {String(index + 1).padStart(2, "0")} · {note.tag}
              </span>
              <span className="mono text-[9.5px] text-[var(--faint)]">{note.minutes} min</span>
            </div>
            <h2 className="mt-3 text-[17px] font-semibold leading-snug tracking-tight">{note.title}</h2>
            <p className="mt-2 flex-1 text-[12px] leading-5 text-[var(--muted)]">{note.standfirst}</p>
            <span className="mono mt-4 text-[10px] uppercase tracking-[0.12em] text-[var(--amber)] opacity-60 transition-opacity group-hover:opacity-100">
              read the note →
            </span>
          </Link>
        ))}
      </div>

      <div className="band mt-6 flex flex-col items-start justify-between gap-4 p-6 sm:flex-row sm:items-center">
        <div className="text-[12.5px] leading-5 text-[var(--muted)]">
          Want to see these effects in a real layout? The demo twin runs the same rules.
        </div>
        <Link href="/projects/prj_ddbc7ce812" className="btn btn-amber shrink-0">
          Open the demo twin
        </Link>
      </div>
    </main>
  );
}
