import Link from "next/link";

const COLUMNS: { title: string; links: { href: string; label: string }[] }[] = [
  {
    title: "Product",
    links: [
      { href: "/product", label: "How it works" },
      { href: "/product#airflow", label: "Airflow engine" },
      { href: "/product#sensing", label: "Sensing testbed" },
      { href: "/docs", label: "Documentation" },
    ],
  },
  {
    title: "Company",
    links: [
      { href: "/about", label: "About" },
      { href: "/pricing", label: "Pricing" },
      { href: "/faq", label: "FAQ" },
      { href: "/contact", label: "Contact" },
    ],
  },
  {
    title: "Legal",
    links: [
      { href: "/privacy", label: "Privacy" },
      { href: "/terms", label: "Terms" },
    ],
  },
  {
    title: "Open",
    links: [
      { href: "/projects", label: "Project index" },
      { href: "/projects/prj_ddbc7ce812", label: "Demo twin" },
    ],
  },
];

export default function SiteFooter() {
  return (
    <footer className="site-foot">
      <div className="mx-auto w-full max-w-6xl px-4 pb-8 pt-10">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-[1.4fr_repeat(4,1fr)]">
          <div>
            <Link href="/" className="flex items-center gap-2.5">
              <span className="brand-mark" aria-hidden />
              <span className="text-[15px] font-semibold tracking-tight">VentTwin</span>
            </Link>
            <p className="mt-3 max-w-[280px] text-[12px] leading-5 text-[var(--faint)]">
              Industrial ventilation planning inside a walkable twin of the plant. Built as a working
              prototype, with its limits stated as plainly as its results.
            </p>
            <div className="mt-4 flex flex-wrap gap-1.5">
              <span className="chip">prototype build</span>
              <span className="chip">runs local</span>
            </div>
          </div>

          {COLUMNS.map((column) => (
            <div key={column.title}>
              <div className="mono text-[9.5px] uppercase tracking-[0.16em] text-[var(--faint)]">
                {column.title}
              </div>
              <div className="mt-2.5">
                {column.links.map((link) => (
                  <Link key={link.href + link.label} href={link.href} className="foot-link">
                    {link.label}
                  </Link>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="hairline mt-8" />
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="mono text-[10px] text-[var(--faint)]">
            © 2026 VentTwin · early-stage prototype, not a certified ventilation design tool
          </div>
          <div className="mono text-[10px] text-[var(--faint)]">
            sensor readings are modelled · see{" "}
            <Link href="/product#status" className="link">
              what is real
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
