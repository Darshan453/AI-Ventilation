"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { PageHead } from "@/components/harness/PageParts";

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
    <main className="l-page">
      <div className="l-wrap">
        <PageHead
          eyebrow="Contact"
          title="Send one drawing page and the questions you need answered"
          lede="This build has no inbound inbox, so the form below composes a pilot brief on your machine and copies it. Nothing is transmitted — you take the brief to whatever channel you already use with us."
        >
          <span className="l-chip">no account needed</span>
          <span className="l-chip">one zone to start</span>
        </PageHead>

        <div className="l-contact-grid">
          <form onSubmit={submit} className="l-form">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
              <h2 className="l-h2 l-h2-sm" style={{ margin: 0 }}>
                Pilot brief
              </h2>
              <span className="l-hint">stays on this machine</span>
            </div>

            <div className="l-form-grid">
              <label className="l-field">
                <span>Your name *</span>
                <input
                  className="l-input"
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
              <label className="l-field">
                <span>Organisation</span>
                <input
                  className="l-input"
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
              <label className="l-field">
                <span>Site / zone</span>
                <input
                  className="l-input"
                  name="site"
                  value={site}
                  onChange={(e) => {
                    setSite(e.target.value);
                    reset();
                  }}
                  placeholder="e.g. rack hall, building B"
                />
              </label>
              <label className="l-field">
                <span>Zones in scope</span>
                <select
                  className="l-select"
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

            <label className="l-field" style={{ marginTop: 20 }}>
              <span>What do you need to answer? *</span>
              <textarea
                className="l-textarea"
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

            <div className="l-form-actions">
              <button type="submit" className="l-btn l-btn-light" disabled={!ready}>
                {state === "copied" ? "Copied — copy again" : "Copy the brief"}
              </button>
              <button
                type="button"
                className="l-btn l-btn-ghost"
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
              <span className="l-hint">
                {ready ? "ready" : "name and a question are required"}
              </span>
            </div>

            {state === "copied" && (
              <div className="l-callout-ok" role="status">
                <span className="l-label">Brief copied</span>
                Paste it into the email or chat thread you already have with the team. Include one page of the
                floor plan if you can — vector PDF is easiest to trace.
              </div>
            )}

            {state === "failed" && (
              <div className="l-callout-acc" role="alert">
                <span className="l-label">Clipboard blocked — select and copy manually</span>
                <textarea
                  ref={textarea}
                  readOnly
                  value={brief}
                  className="l-textarea"
                  style={{
                    marginTop: 10,
                    minHeight: 150,
                    fontFamily: 'ui-monospace, "Cascadia Mono", Consolas, monospace',
                    fontSize: 12,
                  }}
                  onFocus={(e) => e.currentTarget.select()}
                />
              </div>
            )}
          </form>

          <div className="l-side">
            <div className="l-box">
              <h2 className="l-h2 l-h2-sm">What happens next</h2>
              <ol className="l-steps-sm" style={{ marginTop: 22 }}>
                {[
                  ["01", "We look at the drawing", "One page is enough to judge trace effort and photo coverage."],
                  ["02", "We scope one zone", "Questions, scenarios and deliverable are agreed in writing before work starts."],
                  ["03", "You get a quoted pilot", "No subscription, no self-serve checkout, no surprise seat fees."],
                ].map(([num, title, body]) => (
                  <li key={num}>
                    <span className="n">{num}</span>
                    <span>
                      <b>{title}</b>
                      {body}
                    </span>
                  </li>
                ))}
              </ol>
            </div>

            <div className="l-box">
              <h2 className="l-h2 l-h2-sm">Not ready to talk?</h2>
              <p className="l-hint" style={{ marginTop: 14, fontSize: 14.5, lineHeight: 1.55 }}>
                The demo twin and the docs are the fastest way to judge whether the approach is worth a
                conversation.
              </p>
              <div className="l-form-actions" style={{ marginTop: 20 }}>
                <Link href="/app" className="l-btn l-btn-light l-btn-s">
                  Plant twin
                </Link>
                <Link href="/docs" className="l-btn l-btn-ghost l-btn-s">
                  Docs
                </Link>
                <Link href="/pricing" className="l-btn l-btn-ghost l-btn-s">
                  Pricing
                </Link>
              </div>
            </div>

            <div className="l-note" style={{ marginTop: 0 }}>
              <span className="l-label">Honesty note</span>
              <p>
                A deployed version of this site would post the brief to a support queue. This prototype does
                not, and the page says so instead of pretending.
              </p>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
