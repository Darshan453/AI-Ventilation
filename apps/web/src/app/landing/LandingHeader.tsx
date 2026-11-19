"use client";

import Link from "next/link";
import { useState } from "react";

const NAV = [
  { href: "/product", label: "Product" },
  { href: "#proof", label: "Evidence" },
  { href: "/pricing", label: "Pricing" },
  { href: "/docs", label: "Docs" },
];

function Mark() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" fill="none">
      <rect x="1" y="1" width="18" height="18" stroke="currentColor" strokeWidth="1.4" />
      <path d="M4 13.5c3.4-6.2 8.6-6.2 12 0" stroke="#f5a524" strokeWidth="1.4" />
      <path d="M4 8.5c3.4 6.2 8.6 6.2 12 0" stroke="currentColor" strokeWidth="1.4" opacity=".55" />
    </svg>
  );
}

export function LandingHeader() {
  const [open, setOpen] = useState(false);

  return (
    <header className="l-head">
      <div className="l-wrap">
        <div className="l-head-in">
          <Link href="/landing" className="l-brand" aria-label="VentTwin home">
            <Mark />
            <span>VentTwin</span>
          </Link>

          <nav className="l-nav" aria-label="Main">
            {NAV.map((item) => (
              <Link key={item.href} href={item.href}>
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="l-head-actions">
            <Link href="/projects" className="l-btn l-btn-ghost l-btn-s">
              Open app
            </Link>
            <Link href="/contact" className="l-btn l-btn-light l-btn-s">
              Start a pilot
            </Link>
            <button
              type="button"
              className="l-menu"
              aria-label="Menu"
              aria-expanded={open}
              onClick={() => setOpen((v) => !v)}
            >
              <span />
            </button>
          </div>
        </div>

        {open && (
          <nav className="l-menu-panel" aria-label="Menu">
            {NAV.map((item) => (
              <Link key={item.href} href={item.href} onClick={() => setOpen(false)}>
                {item.label}
              </Link>
            ))}
            <Link href="/projects" onClick={() => setOpen(false)}>
              Open app
            </Link>
          </nav>
        )}
      </div>
    </header>
  );
}
