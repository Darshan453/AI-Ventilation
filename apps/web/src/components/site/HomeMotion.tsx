"use client";

// Small Anime.js interactions for the home page:
//  · magnetic call-to-action buttons (lean toward the cursor, spring back)
//  · a step rail over "how it works" that draws itself and pops each step in when it scrolls into view
import { useEffect, useRef, type RefObject } from "react";
import { animate, stagger } from "animejs";

const reduced = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export function useMagnetic(root: RefObject<HTMLElement | null>, selector = ".hx-btn") {
  useEffect(() => {
    const el = root.current;
    if (!el || reduced() || window.matchMedia?.("(hover: none)").matches) return;
    const btns = [...el.querySelectorAll<HTMLElement>(selector)];
    const offs: (() => void)[] = [];
    for (const b of btns) {
      const move = (e: PointerEvent) => {
        const r = b.getBoundingClientRect();
        const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
        animate(b, { translateX: dx * 0.22, translateY: dy * 0.3, duration: 260, ease: "out(3)" });
      };
      const leave = () => animate(b, { translateX: 0, translateY: 0, duration: 700, ease: "outElastic(1, .5)" });
      b.addEventListener("pointermove", move);
      b.addEventListener("pointerleave", leave);
      offs.push(() => { b.removeEventListener("pointermove", move); b.removeEventListener("pointerleave", leave); });
    }
    return () => offs.forEach((f) => f());
  }, [root, selector]);
}

export function StepRail({ labels }: { labels: string[] }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reduced() || typeof IntersectionObserver === "undefined") { el.classList.add("on"); return; }
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      el.classList.add("on");
      animate(el.querySelector(".hx-rail-line")!, { scaleX: [0, 1], duration: 1400, ease: "inOut(3)" });
      animate(el.querySelectorAll(".hx-rail-dot"), { scale: [0, 1], opacity: [0, 1], duration: 600, ease: "outBack(2)", delay: stagger(330, { start: 150 }) });
      animate(el.querySelectorAll(".hx-rail-label"), { opacity: [0, 1], translateY: [8, 0], duration: 500, ease: "out(3)", delay: stagger(330, { start: 300 }) });
    }, { threshold: 0.4 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div className="hx-rail" ref={ref} aria-hidden="true">
      <i className="hx-rail-line" />
      {labels.map((l, i) => (
        <span key={l} className="hx-rail-step" style={{ left: `${(100 * (i + 0.5)) / labels.length}%` }}>
          <i className="hx-rail-dot">{i + 1}</i><b className="hx-rail-label">{l}</b>
        </span>
      ))}
    </div>
  );
}
