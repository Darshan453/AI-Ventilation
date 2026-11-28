"use client";

// HTML side of the cinematic layer: blueprint minimap with a live "you are here", letterbox + title cards
// for the tour, and the build-up caption. All motion is GSAP.
import gsap from "gsap";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { camTap } from "@/components/studio/cinema";

/** The user's own drawing as a blueprint, with the camera's position, heading and trail drawn live. */
export function BlueprintMap({ src, mpp, ox, oy, show, label }: { src: string; mpp: number; ox: number; oy: number; show: boolean; label?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const [nat, setNat] = useState<[number, number] | null>(null);
  useEffect(() => { const im = new Image(); im.onload = () => setNat([im.naturalWidth, im.naturalHeight]); im.src = src; }, [src]);
  useLayoutEffect(() => {
    const el = box.current; if (!el) return;
    const tw = show
      ? gsap.fromTo(el, { autoAlpha: 0, x: -40, scale: 0.92, filter: "blur(8px)" }, { autoAlpha: 1, x: 0, scale: 1, filter: "blur(0px)", duration: 0.8, ease: "expo.out" })
      : getComputedStyle(el).visibility === "hidden" ? gsap.set(el, { autoAlpha: 0 }) : gsap.to(el, { autoAlpha: 0, x: -30, duration: 0.4, ease: "power2.in" });
    return () => { tw.kill(); };
  }, [show]);
  useEffect(() => {
    if (!show || !nat) return;
    const c = cv.current!; const g = c.getContext("2d")!;
    const trail: [number, number][] = [];
    let raf = 0;
    const draw = () => {
      const W = c.clientWidth, H = c.clientHeight, dpr = window.devicePixelRatio || 1;
      if (c.width !== W * dpr) { c.width = W * dpr; c.height = H * dpr; }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, W, H);
      const u = ((camTap.x / mpp + ox) / nat[0]) * W, v = ((camTap.z / mpp + oy) / nat[1]) * H;
      const last = trail[trail.length - 1];
      if (!last || Math.hypot(last[0] - u, last[1] - v) > 1.5) { trail.push([u, v]); if (trail.length > 240) trail.shift(); }
      if (last && Math.hypot(last[0] - u, last[1] - v) > 40) trail.splice(0, trail.length - 1); // a cut, not a walk
      g.lineWidth = 2; g.lineCap = "round"; g.lineJoin = "round";
      for (let i = 1; i < trail.length; i++) {
        g.strokeStyle = `rgba(255,180,80,${(i / trail.length) * 0.8})`;
        g.beginPath(); g.moveTo(...trail[i - 1]); g.lineTo(...trail[i]); g.stroke();
      }
      const ang = Math.atan2(camTap.dz, camTap.dx);
      const pulse = 1 + 0.25 * Math.sin(performance.now() / 260);
      const cone = g.createRadialGradient(u, v, 2, u, v, 46);
      cone.addColorStop(0, "rgba(255,200,120,.75)"); cone.addColorStop(1, "rgba(255,200,120,0)");
      g.fillStyle = cone; g.beginPath(); g.moveTo(u, v); g.arc(u, v, 46, ang - 0.55, ang + 0.55); g.closePath(); g.fill();
      const glow = g.createRadialGradient(u, v, 0, u, v, 16 * pulse);
      glow.addColorStop(0, "rgba(255,170,60,.9)"); glow.addColorStop(1, "rgba(255,120,30,0)");
      g.fillStyle = glow; g.beginPath(); g.arc(u, v, 16 * pulse, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#fff"; g.beginPath(); g.arc(u, v, 3.6, 0, Math.PI * 2); g.fill();
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [show, nat, mpp, ox, oy]);
  return (
    <div ref={box} className="bp-map" style={{ aspectRatio: nat ? `${nat[0]} / ${nat[1]}` : "1.15", visibility: "hidden" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" />
      <i className="bp-grid" />
      <canvas ref={cv} />
      <span className="bp-tag"><b>●</b> {label ?? "You are here"}</span>
    </div>
  );
}

/** Letterbox bars, a dip-to-black between shots, and a lower-third title card per shot. */
export function Letterbox({ on, shot }: { on: boolean; shot: { i: number; n: number; fade: "in" | "out"; title: string; sub: string } | null }) {
  const root = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const r = root.current; if (!r) return;
    const bars = r.querySelectorAll(".lb-bar");
    const tw = gsap.to(bars, { scaleY: on ? 1 : 0, duration: on ? 0.9 : 0.6, ease: on ? "expo.out" : "power2.in" });
    if (!on) { gsap.to(card.current, { autoAlpha: 0, duration: 0.4 }); gsap.to(r.querySelector(".lb-black"), { opacity: 0, duration: 0.4 }); }
    return () => { tw.kill(); };
  }, [on]);
  useLayoutEffect(() => {
    const r = root.current, c = card.current; if (!r || !c || !shot) return;
    const black = r.querySelector(".lb-black");
    if (shot.fade === "out") { const t = gsap.to(black, { opacity: 1, duration: 0.5, ease: "power1.in" }); gsap.to(c, { autoAlpha: 0, y: -10, duration: 0.35 }); return () => { t.kill(); }; }
    const tl = gsap.timeline();
    tl.to(black, { opacity: 0, duration: 0.7, ease: "power1.out" }, 0)
      .fromTo(c, { autoAlpha: 0 }, { autoAlpha: 1, y: 0, duration: 0.01 }, 0.2)
      .fromTo(c.querySelectorAll(".lb-k, .lb-t span, .lb-s"), { yPercent: 110, opacity: 0, filter: "blur(6px)" }, { yPercent: 0, opacity: 1, filter: "blur(0px)", duration: 0.9, ease: "expo.out", stagger: 0.06 }, 0.25)
      .fromTo(c.querySelector(".lb-rule"), { scaleX: 0 }, { scaleX: 1, duration: 1.1, ease: "expo.inOut" }, 0.3);
    return () => { tl.kill(); };
  }, [shot]);
  return (
    <div ref={root} className={`lb ${on ? "on" : ""}`} aria-hidden>
      <i className="lb-bar lb-top" /><i className="lb-bar lb-bot" />
      <i className="lb-black" />
      <div ref={card} className="lb-card">
        {shot && <>
          <div className="lb-k">VentTwin · cinematic tour · {String(shot.i + 1).padStart(2, "0")} / {String(shot.n).padStart(2, "0")}</div>
          <div className="lb-t">{shot.title.split(" ").map((w, i) => <span key={i}>{w}&nbsp;</span>)}</div>
          <i className="lb-rule" />
          <div className="lb-s">{shot.sub}</div>
        </>}
      </div>
    </div>
  );
}

/** Caption that narrates the build-up: drawing → walls rise → machines → roof. */
export function IntroCaption({ step, lines }: { step: number; lines: string[] }) {
  const el = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const e = el.current; if (!e) return;
    if (step >= lines.length) { const t = gsap.to(e, { autoAlpha: 0, y: 20, duration: 0.6, delay: 1.6, ease: "power2.in" }); return () => { t.kill(); }; }
    const t = gsap.timeline();
    if (step === 0) t.fromTo(e, { autoAlpha: 0, y: 30, scale: 0.96 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.7, ease: "expo.out" });
    t.fromTo(e.querySelector(".ic-line"), { yPercent: 100, opacity: 0, filter: "blur(6px)" }, { yPercent: 0, opacity: 1, filter: "blur(0px)", duration: 0.6, ease: "expo.out" }, step === 0 ? 0.2 : 0);
    t.to(e.querySelector(".ic-bar i"), { scaleX: (step + 1) / lines.length, duration: 0.9, ease: "power3.out" }, 0);
    return () => { t.kill(); };
  }, [step, lines.length]);
  const i = Math.min(step, lines.length - 1);
  return (
    <div ref={el} className="ic" style={{ visibility: "hidden" }}>
      <span className="ic-k">{step >= lines.length - 1 ? "Ready" : `Building · ${i + 1}/${lines.length}`}</span>
      <div className="ic-clip"><div className="ic-line" key={i}>{lines[i]}</div></div>
      <div className="ic-bar"><i /></div>
    </div>
  );
}
