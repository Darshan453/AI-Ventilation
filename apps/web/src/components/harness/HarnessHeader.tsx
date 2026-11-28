"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Mark } from "./Mark";

const NAV = [
  { href: "/app", label: "Plant twin" },
  { href: "/#how", label: "How it works" },
  { href: "/evidence", label: "Evidence" },
  { href: "/method", label: "For engineers" },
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
            <Link href="/app" className="l-btn l-btn-light l-btn-s">
              Run a heat check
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
            <Link href="/app" onClick={() => setOpen(false)}>
              Run a heat check
            </Link>
          </nav>
        )}
      </div>
    </header>
  );
}
