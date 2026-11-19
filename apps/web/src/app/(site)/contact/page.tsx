"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import PageIntro from "@/components/site/PageIntro";

type CopyState = "idle" | "copied" | "failed";

export default function ContactPage() {
  const [name, setName] = useState("");
  const [org, setOrg] = useState("");
  const [site, setSite] = useState("");
  const [zones, setZones] = useState("1");
  const [needs, setNeeds] = useState("");
  const [state, setState] = useState<CopyState>("idle");
  const [brief, setBrief] = useState("");
  const textarea = useRef<HTMLTextAreaElement>(null);

  const ready = name.trim().length > 1 && needs.trim().length > 10;

  function buildBrief() {
    return [
      "VentTwin pilot brief",
      "",
      `Name: ${name.trim()}`,
      `Organisation: ${org.trim() || "—"}`,
      `Site / zone: ${site.trim() || "—"}`,
      `Zones in scope: ${zones}`,
      "",
      "Questions to answer:",
      needs.trim(),
      "",
      `Generated ${new Date().toISOString().slice(0, 10)} · not sent automatically`,
    ].join("\n");
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!ready) return;
    const text = buildBrief();
    setBrief(text);
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("failed");
    }
  }

  function reset() {
    setState("idle");
    setBrief("");
  }

  return (
    <main className="mx-auto w-full max-w-6xl px-4 pb-16 pt-6">
      <PageIntro
        eyebrow="contact"
        title="Send one drawing page and the questions you need answered"
        lede="This build has no inbound inbox, so the form below composes a pilot brief on your machine and copies it. Nothing is transmitted — you take the brief to whatever channel you already use with us."
      >
        <span className="chip">no account needed</span>
        <span className="chip">one zone to start</span>
      </PageIntro>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
        <form onSubmit={submit} className="panel p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-[17px] font-semibold tracking-tight">Pilot brief</h2>
            <span className="mono text-[9.5px] uppercase tracking-[0.14em] text-[var(--faint)]">
              stays on this machine
            </span>
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <label>
              <span className="field-label">Your name *</span>
              <input
                className="field"
                name="name"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  reset();
                }}
                placeholder="Who is asking"
                autoComplete="name"
                required
              />
            </label>
            <label>
              <span className="field-label">Organisation</span>
              <input
                className="field"
                name="org"
                value={org}
                onChange={(e) => {
                  setOrg(e.target.value);
                  reset();
                }}
                placeholder="Plant, contractor or owner"
                autoComplete="organization"
              />
            </label>
            <label>
              <span className="field-label">Site / zone</span>
              <input
                className="field"
                name="site"
                value={site}
                onChange={(e) => {
                  setSite(e.target.value);
                  reset();
                }}
                placeholder="e.g. rack hall, building B"
              />
            </label>
            <label>
              <span className="field-label">Zones in scope</span>
              <select
                className="field"
                name="zones"
                value={zones}
                onChange={(e) => {
                  setZones(e.target.value);
                  reset();
                }}
              >
                <option value="1">1 — pilot</option>
                <option value="2–4">2–4</option>
                <option value="5+">5 or more</option>
              </select>
            </label>
          </div>

          <label className="mt-4 block">
            <span className="field-label">What do you need to answer? *</span>
            <textarea
              className="field min-h-[120px] py-2.5 leading-6"
              name="needs"
              value={needs}
              onChange={(e) => {
                setNeeds(e.target.value);
                reset();
              }}
              placeholder="e.g. does moving the extract fan to the east wall clear the still air above the ovens? Two placements to compare."
              required
            />
          </label>

          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            <button type="submit" className="btn btn-amber" disabled={!ready}>
              {state === "copied" ? "Copied — copy again" : "Copy the brief"}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                setName("");
                setOrg("");
                setSite("");
                setZones("1");
                setNeeds("");
                reset();
              }}
            >
              Clear
            </button>
            <span className="mono text-[10px] text-[var(--faint)]">
              {ready ? "ready" : "name and a question are required"}
            </span>
          </div>

          {state === "copied" && (
            <div
              className="mt-5 rounded-lg border bg-[rgba(61,220,151,0.06)] px-4 py-3"
              style={{ borderColor: "rgba(61,220,151,0.3)" }}
              role="status"
            >
              <div className="mono text-[9.5px] uppercase tracking-[0.16em] text-[var(--ok)]">brief copied</div>
              <div className="mt-1.5 text-[12px] leading-5 text-[var(--muted)]">
                Paste it into the email or chat thread you already have with the team. Include one page of the
                floor plan if you can — vector PDF is easiest to trace.
              </div>
            </div>
          )}

          {state === "failed" && (
            <div
              className="mt-5 rounded-lg border bg-[rgba(245,165,36,0.05)] px-4 py-3"
              style={{ borderColor: "rgba(245,165,36,0.35)" }}
              role="alert"
            >
              <div className="mono text-[9.5px] uppercase tracking-[0.16em] text-[var(--amber)]">
                clipboard blocked — select and copy manually
              </div>
              <textarea
                ref={textarea}
                readOnly
                value={brief}
                className="field mt-2 min-h-[140px] py-2.5 font-mono text-[11.5px] leading-5"
                onFocus={(e) => e.currentTarget.select()}
              />
            </div>
          )}
        </form>

        <div className="grid content-start gap-4">
          <div className="panel p-6">
            <h2 className="text-[17px] font-semibold tracking-tight">What happens next</h2>
            <ol className="mt-4 grid gap-3">
              {[
                ["1", "We look at the drawing", "One page is enough to judge trace effort and photo coverage."],
                ["2", "We scope one zone", "Questions, scenarios and deliverable are agreed in writing before work starts."],
                ["3", "You get a quoted pilot", "No subscription, no self-serve checkout, no surprise seat fees."],
              ].map(([num, title, body]) => (
                <li key={num} className="flex gap-3">
                  <span className="mono mt-0.5 text-[10px] text-[var(--amber)]">{num}</span>
                  <span>
                    <span className="block text-[12.5px] font-semibold">{title}</span>
                    <span className="mt-0.5 block text-[11.5px] leading-5 text-[var(--muted)]">{body}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>

          <div className="panel p-6">
            <h2 className="text-[17px] font-semibold tracking-tight">Not ready to talk?</h2>
            <p className="mt-2 text-[12px] leading-5 text-[var(--muted)]">
              The demo twin and the docs are the fastest way to judge whether the approach is worth a
              conversation.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link href="/projects/prj_ddbc7ce812" className="btn btn-amber h-8 px-3 text-[11px]">
                Demo twin
              </Link>
              <Link href="/docs" className="btn h-8 px-3 text-[11px]">
                Docs
              </Link>
              <Link href="/pricing" className="btn h-8 px-3 text-[11px]">
                Pricing
              </Link>
            </div>
          </div>

          <div className="rounded-xl border border-[rgba(148,163,184,0.1)] bg-[rgba(255,255,255,0.02)] px-4 py-3">
            <div className="mono text-[9.5px] uppercase tracking-[0.16em] text-[var(--faint)]">honesty note</div>
            <div className="mt-1.5 text-[11.5px] leading-5 text-[var(--muted)]">
              A deployed version of this site would post the brief to a support queue. This prototype does
              not, and the page says so instead of pretending.
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
