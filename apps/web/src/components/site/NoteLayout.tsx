import Link from "next/link";

export default function NoteLayout({
  tag,
  title,
  standfirst,
  minutes,
  children,
  next,
}: {
  tag: string;
  title: string;
  standfirst: string;
  minutes: number;
  children: React.ReactNode;
  next?: { href: string; label: string };
}) {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 pb-16 pt-6">
      <Link href="/notes" className="mono text-[10px] uppercase tracking-[0.14em] text-[var(--faint)] hover:text-[var(--ink)]">
        ← engineering notes
      </Link>

      <article className="panel mt-3 p-6 sm:p-8">
        <div className="flex flex-wrap items-center gap-2">
          <span className="chip chip-amber">{tag}</span>
          <span className="mono text-[10px] text-[var(--faint)]">{minutes} min read · November 2026</span>
        </div>
        <h1 className="mt-4 text-[30px] font-semibold leading-[1.15] tracking-[-0.02em]">{title}</h1>
        <p className="lede mt-3 text-[14.5px]">{standfirst}</p>
        <div className="topline mt-6" />
        <div className="prose-site">{children}</div>

        <div
          className="mt-8 rounded-lg border px-4 py-3 text-[11.5px] leading-5 text-[var(--muted)]"
          style={{ borderColor: "rgba(148,163,184,0.12)" }}
        >
          Engineering note, not design guidance. Any change to a real ventilation system needs a qualified
          engineer, site measurements and a safety review.
        </div>
      </article>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <Link href="/notes" className="btn">
          All notes
        </Link>
        {next ? (
          <Link href={next.href} className="btn btn-amber">
            Next: {next.label} →
          </Link>
        ) : (
          <Link href="/contact" className="btn btn-amber">
            Ask about your plant →
          </Link>
        )}
      </div>
    </main>
  );
}
