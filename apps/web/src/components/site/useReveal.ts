"use client";

// Scroll reveals with Anime.js. Elements marked [data-reveal] inside the root
// fade and rise into place the first time they scroll into view; siblings
// stagger. Content is fully visible without JS, above the fold, and for
// prefers-reduced-motion — the animation never hides anything permanently.
import { useEffect, type RefObject } from "react";
import { animate, stagger } from "animejs";

export function useReveal(root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = root.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

    const groups = [...el.querySelectorAll<HTMLElement>("[data-reveal]")];
    const pending = groups.filter((g) => g.getBoundingClientRect().top > window.innerHeight * 0.92);
    if (!pending.length) return;

    const items = (g: HTMLElement) => {
      const kids = g.dataset.reveal === "children" ? [...g.children] : [g];
      return kids as HTMLElement[];
    };
    for (const g of pending) for (const k of items(g)) k.style.opacity = "0";

    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const g = entry.target as HTMLElement;
          io.unobserve(g);
          animate(items(g), {
            opacity: [0, 1],
            translateY: [28, 0],
            duration: 760,
            ease: "out(3)",
            delay: stagger(90),
          });
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.12 },
    );
    pending.forEach((g) => io.observe(g));
    return () => {
      io.disconnect();
      for (const g of pending) for (const k of items(g)) k.style.opacity = "";
    };
  }, [root]);
}
