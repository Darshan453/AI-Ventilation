import Link from "next/link";
import { Mark } from "./Mark";

const COLUMNS = [
  {
    title: "Product",
    links: [
      { href: "/product", label: "How it works" },
      { href: "/docs", label: "Documentation" },
      { href: "/notes", label: "Engineering notes" },
      { href: "/pricing", label: "Pricing" },
    ],
  },
  {
    title: "Company",
    links: [
      { href: "/about", label: "About" },
      { href: "/faq", label: "FAQ" },
      { href: "/contact", label: "Contact" },
    ],
  },
  {
    title: "Open",
    links: [
      { href: "/app", label: "Plant twin" },
      { href: "/evidence", label: "Data & calibration" },
      { href: "/method", label: "Method & jury Q&A" },
    ],
  },
  {
    title: "Legal",
    links: [
      { href: "/privacy", label: "Privacy" },
      { href: "/terms", label: "Terms" },
    ],
  },
];

export function HarnessFooter() {
  return (
    <footer className="l-foot">
      <div className="l-wrap">
        <div className="l-foot-grid">
          <div className="l-foot-brand">
            <Link href="/" className="l-brand">
              <Mark />
              <span>VentTwin</span>
            </Link>
            <p>
              Ventilation planning inside a walkable twin of the plant. Prototype build; readings are
              modelled unless stated otherwise.
            </p>
          </div>

          {COLUMNS.map((column) => (
            <div key={column.title}>
              <h4>{column.title}</h4>
              <ul>
                {column.links.map((link) => (
                  <li key={link.href + link.label}>
                    <Link href={link.href}>{link.label}</Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="l-foot-base">
          <span>© 2026 VentTwin · early-stage prototype</span>
          <span className="l-foot-note">
            Not a certified ventilation design tool. Sensor readings are modelled.
          </span>
        </div>
      </div>
    </footer>
  );
}
