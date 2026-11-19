"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Mark } from "./Mark";

const NAV = [
  { href: "/product", label: "Product" },
  { href: "/docs", label: "Docs" },
  { href: "/notes", label: "Notes" },
  { href: "/pricing", label: "Pricing" },
  { href: "/about", label: "About" },
  { href: "/faq", label: "FAQ" },
];

export function HarnessHeader() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  return (
    <header className="l-head">
      <div className="l-wrap">
        <div className="l-head-in">
          <Link href="/" className="l-brand" aria-label="VentTwin home">
            <Mark />
            <span>VentTwin</span>
          </Link>

          <nav className="l-nav" aria-label="Main">
            {NAV.map((item) => {
              const active = pathname === item.href || pathname.startsWith(item.href + "/");
              return (
                <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined}>
                  {item.label}
                </Link>
              );
            })}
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
