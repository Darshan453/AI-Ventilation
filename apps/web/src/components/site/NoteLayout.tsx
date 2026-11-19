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
    <main className="l-page">
      <div className="l-wrap">
        <article className="l-article">
          <Link href="/notes" className="l-back">
            ← Engineering notes
          </Link>

          <div className="l-article-meta">
            <span className="l-chip on">{tag}</span>
            <span>{minutes} min read · November 2026</span>
          </div>

          <h1>{title}</h1>
          <p className="l-lede">{standfirst}</p>

          <div className="l-prose">{children}</div>

          <div className="l-note">
            <p>
              Engineering note, not design guidance. Any change to a real ventilation system needs a
              qualified engineer, site measurements and a safety review.
            </p>
          </div>
        </article>

        <div className="l-article l-article-foot">
          <Link href="/notes" className="l-btn l-btn-ghost">
            All notes
          </Link>
          {next ? (
            <Link href={next.href} className="l-btn l-btn-light">
              Next: {next.label} →
            </Link>
          ) : (
            <Link href="/contact" className="l-btn l-btn-light">
              Ask about your plant →
            </Link>
          )}
        </div>
      </div>
    </main>
  );
}
