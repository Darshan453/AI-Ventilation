import Link from "next/link";

export function PageHead({
  eyebrow,
  title,
  lede,
  children,
}: {
  eyebrow: string;
  title: string;
  lede: string;
  children?: React.ReactNode;
}) {
  return (
    <header className="l-page-head">
      <p className="l-eyebrow">{eyebrow}</p>
      <h1 className="l-title">{title}</h1>
      <p className="l-page-lede">{lede}</p>
      {children ? <div className="l-chips">{children}</div> : null}
    </header>
  );
}

export function CtaBand({
  title,
  body,
  actions,
}: {
  title: string;
  body: string;
  actions: { href: string; label: string; variant?: "light" | "ghost" }[];
}) {
  return (
    <section className="l-cta">
      <div>
        <h2>{title}</h2>
        <p>{body}</p>
      </div>
      <div className="l-cta-actions">
        {actions.map((action) => (
          <Link
            key={action.href + action.label}
            href={action.href}
            className={"l-btn " + (action.variant === "ghost" ? "l-btn-ghost" : "l-btn-light")}
          >
            {action.label}
          </Link>
        ))}
      </div>
    </section>
  );
}
