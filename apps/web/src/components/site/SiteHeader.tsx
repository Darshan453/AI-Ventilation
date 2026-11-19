"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const NAV = [
  { href: "/product", label: "Product" },
  { href: "/docs", label: "Docs" },
  { href: "/pricing", label: "Pricing" },
  { href: "/faq", label: "FAQ" },
  { href: "/about", label: "About" },
];

export default function SiteHeader() {
  const pathname = usePathname();

  return (
    <header className="site-head sticky top-0 z-40">
      <div className="topline" />
      <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5">
        <Link href="/" className="flex shrink-0 items-center gap-2.5">
          <span className="brand-mark" aria-hidden />
          <span>
            <span className="block text-[15px] font-semibold leading-tight tracking-tight">VentTwin</span>
            <span className="mono hidden text-[8.5px] uppercase tracking-[0.18em] text-[var(--faint)] sm:block">
              ventilation intelligence
            </span>
          </span>
        </Link>

        <nav className="no-bar order-3 flex w-full items-center gap-0.5 overflow-x-auto sm:order-none sm:ml-4 sm:w-auto">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="site-link"
              data-active={pathname === item.href || pathname.startsWith(item.href + "/")}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex shrink-0 items-center gap-2">
          <Link href="/projects" className="btn btn-ghost h-8 px-3 text-[10.5px] mono uppercase tracking-[0.1em]">
            Open app
          </Link>
          <Link href="/contact" className="btn btn-amber h-8 px-3.5 text-[10.5px] uppercase tracking-[0.08em]">
            Start a pilot
          </Link>
        </div>
      </div>
    </header>
  );
}
