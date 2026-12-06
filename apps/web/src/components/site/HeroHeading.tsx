"use client";

// Hero headline: each line slides up out of a clip mask (Anime.js timeline).
// Rendered fully visible on the server; the animation only runs on the client.
import { useEffect, useRef } from "react";
import { animate, stagger } from "animejs";

export function HeroHeading() {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const lines = el.querySelectorAll<HTMLElement>(".hx-line > span");
    const a = animate(lines, {
      translateY: ["105%", "0%"],
      opacity: [0, 1],
      duration: 900,
      ease: "out(4)",
      delay: stagger(140, { start: 120 }),
    });
    return () => { a.revert(); };
  }, []);
  return (
    <h1 ref={ref}>
      <span className="hx-line"><span>See the heat your</span></span>
      <span className="hx-line"><span>workers feel.</span></span>
      <span className="hx-line hx-hot"><span>Fix it before you</span></span>
      <span className="hx-line hx-hot"><span>spend a rupee.</span></span>
    </h1>
  );
}
