"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { API_BASE } from "@/lib/api";
import { MAX_PLANT_CELLS, plantCells } from "@/lib/thermal/fromPlant";
import type { Extraction } from "@/lib/thermal/fromExtraction";
import { PlantView } from "./PlantView";

export interface BuildArgs {
  ex: Extraction; fileName: string; widthM: number; ceiling: number; excluded: string[];
  names: Record<string, string>; eq: Record<string, EqLabel>;
}

// Upload a floor plan → computer vision finds walls, rooms, doors and equipment (exact, repeatable)
// → GenAI labels the numbered marks and groups rooms that machinery outlines split → the user checks it
// over their own drawing → the whole plant is built as a 3D twin and simulated.

type P2 = [number, number];
interface Room { id: string; members: string[]; polygon: P2[]; bbox: [number, number, number, number]; area_px: number }
interface Door { id: string; x: number; y: number; width_px: number; horiz: boolean; a: string; b: string | null }
interface Equip { id: string; bbox: [number, number, number, number]; room: string; area_px: number }
interface Geo {
  width_px: number; height_px: number; unit_px: number; building_bbox_px: [number, number, number, number]; rooms: Room[]; doors: Door[]; equipment: Equip[];
  walls?: number[][]; outline?: P2[]; scale_guess?: { building_width_m: number; basis: string } | null; fallback?: boolean;
}
interface EqLabel { label: string; category: string; heat: "high" | "low" | "none"; real: boolean }
interface Result {
  drawing: string; geometry: Geo;
  labels: { rooms: Record<string, { name: string; kind: string; ceiling_m?: number | null }>; equipment: Record<string, EqLabel> };
  scale: { building_width_m?: number; basis?: string } | null; notes: string[]; merges: string[][];
  ai: { used: boolean; reason?: string | null; groups?: { rooms: string[]; name?: string; why?: string }[] };
}

const CATS = ["furnace", "oven", "boiler", "dryer", "reactor", "generator", "compressor", "machine", "chiller", "transformer",
  "centrifuge", "pump", "panel", "tank", "conveyor", "rack", "workbench", "fan", "vehicle", "furniture", "other"];
const PAL = ["#ff9a3c", "#38d3e2", "#f5c04a", "#a3d65c", "#f078a0", "#78a0ff", "#ff6a2b", "#3ddc97"];

const iou = (a: number[], b: number[]) => {
  const x0 = Math.max(a[0], b[0]), y0 = Math.max(a[1], b[1]), x1 = Math.min(a[0] + a[2], b[0] + b[2]), y1 = Math.min(a[1] + a[3], b[1] + b[3]);
  const i = Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
  return i / (a[2] * a[3] + b[2] * b[3] - i + 1e-9);
};
const polyArea = (p: P2[]) => Math.abs(p.reduce((a, [x, y], i) => { const [x2, y2] = p[(i + 1) % p.length]; return a + x * y2 - x2 * y; }, 0)) / 2;

export function UploadPlan({ onBuild, onBack, initial }: { onBuild: (b: BuildArgs) => void; onBack: () => void; initial?: Extraction | null }) {
  const [file, setFile] = useState<File | null>(null);
  const [res, setRes] = useState<Result | null>(null);
  const [isSample, setIsSample] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [aiState, setAiState] = useState<"idle" | "pending" | "done" | "failed">("idle");
  const [err, setErr] = useState<string | null>(null);
  const [widthM, setWidthM] = useState<number | null>(null);
  // where the width came from: a typed value is never overwritten; the AI estimate beats the door guess
  const [widthSrc, setWidthSrcState] = useState<"none" | "doors" | "ai" | "user">("none");
  const widthSrcRef = useRef(widthSrc);
  const setWidthSrc = (s: typeof widthSrc) => { widthSrcRef.current = s; setWidthSrcState(s); };
  const [ceiling, setCeiling] = useState(8);
  const [names, setNames] = useState<Record<string, string>>({});
  const [eq, setEq] = useState<Record<string, EqLabel>>({});
  const [sel, setSel] = useState<string[]>([]);
  const [excluded, setExcluded] = useState<string[]>([]);
  const [tool, setTool] = useState<"select" | "wall">("select");
  const [pending, setPending] = useState<P2 | null>(null);
  const [walls, setWalls] = useState<number[][]>([]);
  const [merges, setMerges] = useState<string[][]>([]);
  const [visionMs, setVisionMs] = useState(0);
  const [view, setView] = useState<"2d" | "3d">("2d");
  const svg = useRef<SVGSVGElement>(null);

  const call = async (f: File, options: Record<string, unknown>): Promise<Result> => {
    const fd = new FormData();
    fd.append("file", f);
    fd.append("options", JSON.stringify(options));
    const r = await fetch(`${API_BASE}/api/plan/extract`, { method: "POST", body: fd });
    if (!r.ok) throw new Error((await r.json().catch(() => null))?.detail ?? `Extraction failed (${r.status})`);
    return r.json();
  };

  const roomName = (r: Result | null, id: string) => names[id] ?? r?.labels.rooms[id]?.name ?? id;

  // a prepared sample: same result shape as a live extraction, labels done in advance
  useEffect(() => {
    if (!initial) return;
    setRes(initial as unknown as Result); setIsSample(true); setMerges(initial.merges ?? []);
    const w = initial.scale?.building_width_m;
    if (w) { setWidthM(w); setWidthSrc("ai"); }
    const c = Object.values(initial.labels.rooms).map((r) => r.ceiling_m).filter((x): x is number => !!x);
    if (c.length) setCeiling(Math.round(c[0]));
    // keep a File so wall/merge edits can be re-run through the vision service
    fetch(initial.drawing).then((r) => r.blob()).then((b) => setFile(new File([b], initial.sample?.file ?? "sample.jpg", { type: b.type }))).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial]);

  /** Re-run vision with the current walls/merges and carry names + equipment edits across. */
  const rerun = async (nextWalls: number[][], nextMerges: string[][]) => {
    if (!file || !res) return;
    setBusy("Re-reading the drawing…");
    try {
      // ids are stable only while the extra walls are unchanged (a new wall renumbers rooms)
      const sameWalls = JSON.stringify(nextWalls) === JSON.stringify(walls);
      const carry = res.geometry.rooms.map((r) => ({ id: sameWalls ? r.id : undefined, bbox: r.bbox, name: roomName(res, r.id), kind: res.labels.rooms[r.id]?.kind }));
      const out = await call(file, { use_ai: false, extra_walls: nextWalls, merges: nextMerges, carry });
      // carry equipment labels by box overlap (ids can shift when rooms change)
      const old = res.geometry.equipment;
      const lab: Record<string, EqLabel> = {};
      for (const e of out.geometry.equipment) {
        const m = old.map((o) => ({ o, s: iou(o.bbox, e.bbox) })).sort((a, b) => b.s - a.s)[0];
        if (m && m.s > 0.5) lab[e.id] = eq[m.o.id] ?? res.labels.equipment[m.o.id];
      }
      out.labels.equipment = { ...out.labels.equipment, ...lab };
      setRes(out); setEq({}); setNames({}); setSel([]);
      setWalls(nextWalls); setMerges(nextMerges);
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    setBusy(null);
  };

  const pick = async (f: File) => {
    setIsSample(false);
    setFile(f); setErr(null); setRes(null); setNames({}); setEq({}); setSel([]); setExcluded([]); setWalls([]); setMerges([]); setWidthM(null); setWidthSrc("none");
    setBusy("Computer vision is tracing walls, rooms, doors and equipment…");
    const t0 = performance.now();
    try {
      const v = await call(f, { use_ai: false });
      setVisionMs(performance.now() - t0);
      setRes(v); setBusy(null);
      // a scale from door widths lets the 3D plant appear at once (the user is asked to check it)
      const g = v.geometry.scale_guess?.building_width_m;
      if (g) { setWidthM(Math.round(g * 10) / 10); setWidthSrc("doors"); }
      setAiState("pending");
      call(f, { use_ai: true }).then((a) => {
        if (!a.ai.used) { setAiState("failed"); setRes((r) => (r ? { ...r, ai: a.ai } : r)); return; }
        setRes(a); setMerges(a.merges ?? []); setAiState("done");
        // AI merges can remove room ids — drop selections/exclusions that no longer exist
        const ids = new Set(a.geometry.rooms.map((r) => r.id));
        setSel((s) => s.filter((id) => ids.has(id))); setExcluded((x) => x.filter((id) => ids.has(id)));
        if (a.scale?.building_width_m && widthSrcRef.current !== "user") {
          setWidthM(Math.round(a.scale.building_width_m)); setWidthSrc("ai");
        }
        const c = Object.values(a.labels.rooms).map((r) => r.ceiling_m).filter((x): x is number => !!x && x > 2 && x < 30);
        if (c.length) setCeiling(Math.round(c.sort((x, y) => x - y)[Math.floor(c.length / 2)]));
      }).catch(() => setAiState("failed"));
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); setBusy(null); }
  };

  const toSvg = (ev: React.MouseEvent): P2 => {
    const pt = svg.current!.createSVGPoint(); pt.x = ev.clientX; pt.y = ev.clientY;
    const p = pt.matrixTransform(svg.current!.getScreenCTM()!.inverse());
    return [p.x, p.y];
  };
  const onCanvas = (ev: React.MouseEvent) => {
    if (tool !== "wall" || !res) return;
    let p = toSvg(ev);
    if (!pending) { setPending(p); return; }
    // snap to horizontal/vertical when close
    const dx = Math.abs(p[0] - pending[0]), dy = Math.abs(p[1] - pending[1]);
    if (dy < dx * 0.15) p = [p[0], pending[1]]; else if (dx < dy * 0.15) p = [pending[0], p[1]];
    const next = [...walls, [pending[0], pending[1], p[0], p[1]]];
    setPending(null);
    rerun(next, []);
  };

  const geo = res?.geometry;
  const bb = geo?.building_bbox_px;
  const mpp = geo && widthM ? widthM / bb![2] : null;
  const rooms = useMemo(() => (geo ? [...geo.rooms].sort((a, b) => b.area_px - a.area_px) : []), [geo]);
  const eqOf = (id: string) => (res ? geo!.equipment.filter((e) => e.room === id) : []);
  const eqLab = (id: string): EqLabel => eq[id] ?? res!.labels.equipment[id] ?? { label: id, category: "machine", heat: "low", real: true };
  const one = sel.length === 1 ? geo?.rooms.find((r) => r.id === sel[0]) ?? null : null;
  const liveRooms = geo ? geo.rooms.filter((r) => !excluded.includes(r.id)) : [];
  const cells = geo && mpp ? plantCells({ ceiling, rooms: liveRooms.map((r) => ({ poly: r.polygon.map(([x, y]) => [(x - bb![0]) * mpp, (y - bb![1]) * mpp] as P2) })) as never }) : 0;
  const tooBig = cells > MAX_PLANT_CELLS;

  const build = () => {
    if (!res || !geo || !widthM || !liveRooms.length || tooBig) return;
    onBuild({ ex: res as unknown as Extraction, fileName: file?.name ?? "plan", widthM, ceiling, excluded, names, eq });
  };

  return (
    <main className="up">
      {!res ? (
        <section className="up-drop">
          <p className="st-eyebrow">Upload your plan</p>
          <h1>Drop a floor plan. We&apos;ll rebuild it.</h1>
          <p className="st-lede">PDF straight from CAD works best; a clear PNG or JPG scan works too. Computer vision traces the walls, rooms, doors and equipment exactly; AI then names what it found. You check it on top of your own drawing before anything is simulated.</p>
          <label className={`up-zone ${busy ? "busy" : ""}`} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files?.[0]; if (f) pick(f); }}>
            <input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.bmp,.tif,.tiff,.gif,application/pdf,image/*" onChange={(e) => e.target.files?.[0] && pick(e.target.files[0])} />
            {busy ? <><i className="up-spin" /><b>{busy}</b></> : <><b>Drop a floor plan here</b><span>PDF, PNG, JPG, WEBP, TIFF — CAD export, scan or phone photo · up to 25 MB · nothing is stored</span></>}
          </label>
          {err && <p className="sk-err">{err}{err.includes("fetch") ? " — is the VentTwin backend running on " + API_BASE + "?" : ""}</p>}
          <div className="st-actions"><button className="st-ghost" onClick={onBack}>← Back</button></div>
          <ol className="up-how">
            <li><b>Vision</b> — OpenCV finds bold and double-line walls, bridges door gaps, fills rooms, boxes equipment. Deterministic: same drawing, same result.</li>
            <li><b>AI</b> — Gemini only labels the numbered marks (room names, equipment type and heat) and merges rooms that machinery outlines split. It never draws geometry.</li>
            <li><b>You</b> — set the scale, fix names, merge or split rooms with a click, then simulate.</li>
          </ol>
        </section>
      ) : (
        <div className="up-review">
          <section className="up-canvas">
            <div className="up-toolbar">
              <span className="up-seg">
                <button className={view === "2d" ? "on" : ""} onClick={() => setView("2d")}>2D check</button>
                <button className={view === "3d" ? "on" : ""} onClick={() => { setView("3d"); setTool("select"); setPending(null); }}>3D plant</button>
              </span>
              {view === "2d" && <>
              <button className={tool === "select" ? "on" : ""} onClick={() => { setTool("select"); setPending(null); }}>Select rooms</button>
              <button className={tool === "wall" ? "on" : ""} onClick={() => setTool("wall")}>Add a wall</button>
              <button disabled={sel.length < 2 || !!busy} onClick={() => rerun(walls, [...merges, sel])}>Merge selected ({sel.length})</button>
              <button disabled={!walls.length || !!busy} onClick={() => rerun([], [])}>Reset walls</button>
              </>}
              {busy && <span className="up-busy"><i className="up-spin" />{busy}</span>}
              {tool === "wall" && !busy && <span className="up-hint">{pending ? "Click the wall's other end" : "Click where the wall starts"}</span>}
            </div>
            {view === "3d" ? (
              mpp ? (
                <PlantView real geo={geo!} mpp={mpp} ceiling={ceiling} roomName={(id) => roomName(res, id)} roomKind={(id) => res.labels.rooms[id]?.kind ?? "production"}
                  eq={eqLab} excluded={excluded} selected={sel}
                  onSelect={(id, add) => setSel(add ? (sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]) : sel.length === 1 && sel[0] === id ? [] : [id])} />
              ) : <div className="pv pv-empty">Set the building width on the right to build the plant in 3D.</div>
            ) : (
            <svg ref={svg} viewBox={`0 0 ${geo!.width_px} ${geo!.height_px}`} onClick={onCanvas} className={tool === "wall" ? "wall" : ""}>
              <image href={res.drawing} x={0} y={0} width={geo!.width_px} height={geo!.height_px} />
              {geo!.rooms.map((r, i) => {
                const on = sel.includes(r.id), ex = excluded.includes(r.id);
                return (
                  <g key={r.id} onClick={(e) => { if (tool !== "select") return; e.stopPropagation(); setSel(e.shiftKey || e.ctrlKey || sel.length > 1 ? (on ? sel.filter((x) => x !== r.id) : [...sel, r.id]) : on ? [] : [r.id]); }}>
                    <polygon points={r.polygon.map((p) => p.join(",")).join(" ")} fill={ex ? "rgba(120,120,120,.15)" : PAL[i % PAL.length]} fillOpacity={on ? 0.5 : 0.24}
                      stroke={on ? "#ff6a2b" : PAL[i % PAL.length]} strokeWidth={on ? geo!.unit_px * 0.45 : geo!.unit_px * 0.15} style={{ cursor: tool === "select" ? "pointer" : "crosshair" }} />
                  </g>
                );
              })}
              {geo!.equipment.filter((e) => eqLab(e.id).real).map((e) => (
                <rect key={e.id} x={e.bbox[0]} y={e.bbox[1]} width={e.bbox[2]} height={e.bbox[3]} fill="none" pointerEvents="none"
                  stroke={eqLab(e.id).heat === "high" ? "#ff3b30" : "#7a8ea3"} strokeWidth={geo!.unit_px * (sel.includes(e.room) ? 0.25 : 0.1)} opacity={sel.length && !sel.includes(e.room) ? 0.35 : 0.9} />
              ))}
              {geo!.doors.map((d) => <circle key={d.id} cx={d.x} cy={d.y} r={geo!.unit_px * 0.45} fill={d.b ? "#38d3e2" : "#3ddc97"} pointerEvents="none" />)}
              {walls.map((w, i) => <line key={i} x1={w[0]} y1={w[1]} x2={w[2]} y2={w[3]} stroke="#f5a524" strokeWidth={geo!.unit_px * 0.4} pointerEvents="none" />)}
              {pending && <circle cx={pending[0]} cy={pending[1]} r={geo!.unit_px * 0.6} fill="#f5a524" />}
              {geo!.rooms.map((r) => (
                <text key={r.id + "t"} x={r.bbox[0] + r.bbox[2] / 2} y={r.bbox[1] + r.bbox[3] / 2} textAnchor="middle" pointerEvents="none"
                  fontSize={geo!.unit_px * 1.15} className="up-label">{roomName(res, r.id)}</text>
              ))}
            </svg>
            )}
            <p className="up-legend"><i style={{ background: "#ff3b30" }} />hot equipment <i style={{ background: "#7a8ea3" }} />other equipment <i style={{ background: "#38d3e2" }} />door between rooms <i style={{ background: "#3ddc97" }} />door to outside <i style={{ background: "#f5a524" }} />walls you added</p>
          </section>

          <aside className="up-side">
            <p className="st-eyebrow">Check your plan · {file?.name}</p>
            <div className="up-status">
              <span className="ok">Vision · {geo!.rooms.length} rooms, {geo!.doors.length} openings, {geo!.equipment.length} equipment · {(visionMs / 1000).toFixed(1)} s</span>
              {aiState === "pending" && <span className="wait"><i className="up-spin" />AI is naming rooms and equipment…</span>}
              {aiState === "done" && <span className="ok">AI · named {Object.keys(res.labels.rooms).length} rooms · merged {(res.ai.groups ?? []).length} split areas</span>}
              {aiState === "failed" && <span className="warn">AI unavailable{res.ai.reason ? ` — ${res.ai.reason}` : ""}. Names are placeholders; rename below.</span>}
              {isSample && <span className="ok">Sample plan · geometry from OpenCV · names and equipment types prepared in advance (no live AI call)</span>}
            </div>

            <label className="up-field">Building width, left to right outer wall (m)
              <input type="number" min={3} max={1000} step="any" value={widthM ?? ""} placeholder="e.g. 85" onChange={(e) => { setWidthM(e.target.value ? Number(e.target.value) : null); setWidthSrc("user"); }} />
              <small>
                {widthSrc === "ai" && res.scale?.basis ? `AI estimate: ${res.scale.building_width_m} m — ${res.scale.basis}. Check it.`
                  : widthSrc === "doors" && geo?.scale_guess ? `Rough estimate from ${geo.scale_guess.basis} — check it against a known dimension.`
                  : widthSrc === "user" ? "Your value." : "Type one known dimension from the drawing. Everything rescales from it."}
                {mpp ? ` · 1 px = ${(mpp * 100).toFixed(1)} cm` : ""}
              </small>
            </label>
            <label className="st-slider"><span>Roof / ceiling height <b>{ceiling} m</b></span><input type="range" min={3} max={16} value={ceiling} onChange={(e) => setCeiling(Number(e.target.value))} /></label>

            <div className="up-rooms">
              {rooms.map((r) => {
                const on = sel.includes(r.id), ex = excluded.includes(r.id);
                const area = mpp ? polyArea(r.polygon) * mpp * mpp : null;
                return (
                  <div key={r.id} className={`up-room ${on ? "on" : ""} ${ex ? "ex" : ""}`} onClick={(e) => setSel(e.shiftKey || e.ctrlKey ? (on ? sel.filter((x) => x !== r.id) : [...sel, r.id]) : [r.id])}>
                    <input value={roomName(res, r.id)} onClick={(e) => e.stopPropagation()} onChange={(e) => setNames({ ...names, [r.id]: e.target.value })} />
                    <small>{area ? `${area.toFixed(0)} m²` : "set width"} · {eqOf(r.id).filter((e) => eqLab(e.id).real).length} items{eqOf(r.id).some((e) => eqLab(e.id).real && eqLab(e.id).heat === "high") ? " · hot" : ""}{r.members.length > 1 ? ` · merged ${r.members.join("+")}` : ""}</small>
                    <button onClick={(e) => { e.stopPropagation(); setExcluded(ex ? excluded.filter((x) => x !== r.id) : [...excluded, r.id]); }}>{ex ? "restore" : "not a room"}</button>
                  </div>
                );
              })}
            </div>

            {one && (
              <div className="up-eq">
                <p className="st-eyebrow">{roomName(res, one.id)} · equipment</p>
                {eqOf(one.id).length === 0 && <p className="st-fine">No equipment found in this room. Heat will come from the roof and neighbours only.</p>}
                {eqOf(one.id).map((e) => {
                  const l = eqLab(e.id);
                  return (
                    <div key={e.id} className={`up-eqrow ${l.real ? "" : "off"}`}>
                      <input type="checkbox" checked={l.real} onChange={(ev) => setEq({ ...eq, [e.id]: { ...l, real: ev.target.checked } })} title="Real equipment" />
                      <input value={l.label} onChange={(ev) => setEq({ ...eq, [e.id]: { ...l, label: ev.target.value } })} />
                      <select value={l.category} onChange={(ev) => setEq({ ...eq, [e.id]: { ...l, category: ev.target.value } })}>{CATS.map((c) => <option key={c}>{c}</option>)}</select>
                      <select value={l.heat} onChange={(ev) => setEq({ ...eq, [e.id]: { ...l, heat: ev.target.value as EqLabel["heat"] } })}>
                        <option value="high">hot</option><option value="low">warm</option><option value="none">no heat</option>
                      </select>
                    </div>
                  );
                })}
              </div>
            )}

            {err && <p className="sk-err">{err}</p>}
            {tooBig && <p className="sk-err">The whole plant would be {cells.toLocaleString()} cells at 1 m (limit {MAX_PLANT_CELLS.toLocaleString()}). Check the building width, lower the ceiling, or mark large yards as “not a room”.</p>}
            <div className="st-actions">
              <button className="st-primary" disabled={!mpp || !!busy || !liveRooms.length || tooBig} onClick={build}>
                {!mpp ? "Set the building width first" : tooBig ? "Plant too large for a live run" : `Build the 3D twin · ${liveRooms.length} rooms →`}
              </button>
              <button className="st-ghost" onClick={() => { setRes(null); setFile(null); setAiState("idle"); setIsSample(false); }}>Different file</button>
            </div>
            {res.notes.length > 0 && <div className="up-notes"><b>Notes for the engineer</b>{res.notes.slice(0, 5).map((n) => <p key={n}>{n}</p>)}</div>}
            <p className="st-fine">Geometry: OpenCV, deterministic. Names, equipment types and merges: Gemini — check them. Room names in drawings without text labels are the AI&apos;s inference from what is inside.</p>
          </aside>
        </div>
      )}
    </main>
  );
}
