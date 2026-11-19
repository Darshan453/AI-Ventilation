"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import VideoImport, { type VideoCut } from "@/components/VideoImport";
import { api, errorMessage } from "@/lib/api";
import type { Project } from "@/lib/types";

interface PhotoDraft {
  file: File;
  label: string;
  preview: string;
}

const MAX_PHOTOS = 32;

const FACILITY_TYPES = [
  ["warehouse", "Warehouse"],
  ["manufacturing", "Manufacturing plant"],
  ["workshop", "Workshop"],
  ["logistics", "Logistics hub"],
  ["food_processing", "Food processing"],
  ["other", "Other industrial"],
];

export default function NewProjectPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [facilityType, setFacilityType] = useState("manufacturing");
  const [widthM, setWidthM] = useState(24);
  const [ceilingM, setCeilingM] = useState(6);
  const [floorplan, setFloorplan] = useState<File | null>(null);
  const [planPreview, setPlanPreview] = useState<string | null>(null);
  const [photos, setPhotos] = useState<PhotoDraft[]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [video, setVideo] = useState<VideoCut | null>(null);
  const totalSources =
    (floorplan ? 1 : 0) +
    photos.length +
    (video ? 1 + video.zones.length : 0);

  function pickFloorplan(file: File | undefined) {
    if (!file) return;
    setFloorplan(file);
    setPlanPreview(URL.createObjectURL(file));
  }

  function addPhotos(list: FileList | null) {
    if (!list) return;
    const next: PhotoDraft[] = [];
    for (const file of Array.from(list)) {
      if (!file.type.startsWith("image/")) continue;
      next.push({ file, label: "", preview: URL.createObjectURL(file) });
    }
    setPhotos((prev) => [...prev, ...next].slice(0, MAX_PHOTOS));
  }

  function setVideoCut(cut: VideoCut) {
    setVideo(cut);
  }

  async function submit() {
    setError(null);
    if (!name.trim()) {
      setError("Give the facility a name.");
      return;
    }
    if (!floorplan) {
      setError("Upload the floor plan image.");
      return;
    }
    if (photos.length < 1 && !video) {
      setError("Add a walkthrough video or at least one interior photo.");
      return;
    }
    setBusy(true);
    try {
      setStatus("Creating facility project…");
      const project = await api<Project>("/api/projects", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          facility_type: facilityType,
          width_m: widthM,
          ceiling_m: ceilingM,
        }),
      });

      setStatus("Uploading floor plan…");
      const planForm = new FormData();
      planForm.append("file", floorplan);
      await api(`/api/projects/${project.id}/floorplan`, { method: "POST", body: planForm });

      if (video) {
        setStatus(`Uploading walkthrough (${Math.round(video.duration)} s)…`);
        const videoForm = new FormData();
        videoForm.append("file", video.file);
        const uploaded = await api<{ id: string; duration_s?: number }>(
          `/api/projects/${project.id}/videos`,
          { method: "POST", body: videoForm },
        );
        setStatus(`Cutting ${video.zones.length} zone${video.zones.length === 1 ? "" : "s"} and extracting frames…`);
        await api(`/api/projects/${project.id}/videos/${uploaded.id}/zones`, {
          method: "POST",
          body: JSON.stringify({
            zones: video.zones.map(({ name, start_s, end_s }) => ({ name, start_s, end_s })),
          }),
        });
      }

      if (photos.length) {
        setStatus("Uploading interior photos…");
        const photoForm = new FormData();
        photos.forEach((p) => photoForm.append("files", p.file));
        photoForm.append("labels", JSON.stringify(photos.map((p) => p.label || "Auto")));
        await api(`/api/projects/${project.id}/photos`, { method: "POST", body: photoForm });
      }

      setStatus("Starting reconstruction…");
      await api(`/api/projects/${project.id}/run`, { method: "POST" });
      router.push(`/projects/${project.id}`);
    } catch (err) {
      setError(errorMessage(err));
      setStatus(null);
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen pb-16">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-5">
        <Link href="/" className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-md border border-[rgba(245,165,36,0.4)] bg-[var(--amber-soft)]">
            <span className="mono text-[13px] font-bold text-[var(--amber)]">VT</span>
          </div>
          <div>
            <div className="text-[15px] font-semibold leading-tight">VentTwin</div>
            <div className="mono text-[9px] uppercase tracking-[0.18em] text-[var(--faint)]">
              new facility project
            </div>
          </div>
        </Link>
        <Link href="/projects" className="btn btn-ghost h-8 px-3 text-[11px] mono">
          {"<"} PROJECTS
        </Link>
      </header>

      <div className="mx-auto grid w-full max-w-6xl gap-4 px-4 lg:grid-cols-[1.1fr_0.9fr]">
        <section className="panel p-5">
          <div className="mono text-[10px] uppercase tracking-[0.16em] text-[var(--faint)]">
            Facility
          </div>
          <h1 className="mt-1 text-[24px] font-semibold leading-tight">Digitize a facility</h1>
          <p className="mt-2 max-w-lg text-[12px] leading-5 text-[var(--muted)]">
            One floor plan and five to six interior photos are enough. Gemini Vision surveys the plan; the six
            agent teams cross-check the photos against it.
          </p>

          <div className="mt-5 grid gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="field-label" htmlFor="name">
                  Facility name
                </label>
                <input
                  id="name"
                  className="field"
                  value={name}
                  placeholder="North Ridge Assembly Hall"
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div>
                <label className="field-label" htmlFor="type">
                  Facility type
                </label>
                <select
                  id="type"
                  className="field"
                  value={facilityType}
                  onChange={(e) => setFacilityType(e.target.value)}
                >
                  {FACILITY_TYPES.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="field-label" htmlFor="width">
                  Footprint width (m)
                </label>
                <input
                  id="width"
                  className="field mono"
                  type="number"
                  min={5}
                  max={300}
                  value={widthM}
                  onChange={(e) => setWidthM(Number(e.target.value))}
                />
                <div className="mono mt-1 text-[10px] text-[var(--faint)]">
                  Used to scale the floor plan to real meters.
                </div>
              </div>
              <div>
                <label className="field-label" htmlFor="ceiling">
                  Ceiling height (m)
                </label>
                <input
                  id="ceiling"
                  className="field mono"
                  type="number"
                  min={2}
                  max={20}
                  step={0.5}
                  value={ceilingM}
                  onChange={(e) => setCeilingM(Number(e.target.value))}
                />
                <div className="mono mt-1 text-[10px] text-[var(--faint)]">
                  Overridden by a surveyed ceiling if one is detected.
                </div>
              </div>
            </div>

            <div>
              <span className="field-label">Floor plan image</span>
              <label className="dropzone">
                {planPreview ? (
                  <div className="flex w-full items-center gap-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={planPreview}
                      alt="Floor plan preview"
                      className="h-24 w-36 rounded border border-[var(--line)] object-contain bg-black/40"
                    />
                    <div className="min-w-0 text-left">
                      <div className="truncate text-[12px] text-[var(--ink)]">{floorplan?.name}</div>
                      <div className="mono mt-1 text-[10px] text-[var(--faint)]">
                        click to replace · PNG / JPG / WEBP
                      </div>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="mono text-[12px] text-[var(--ink)]">Drop or choose a floor plan</div>
                    <div className="mono text-[10px] text-[var(--faint)]">
                      Scaled plans with dimensions work best
                    </div>
                  </>
                )}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  onChange={(e) => pickFloorplan(e.target.files?.[0])}
                />
              </label>
            </div>
          </div>
        </section>

        <section className="panel p-5">
          <div className="flex items-center justify-between">
            <div>
              <div className="mono text-[10px] uppercase tracking-[0.16em] text-[var(--faint)]">
                Walkthrough capture
              </div>
              <h2 className="mt-1 text-[18px] font-semibold">Video zones or photos</h2>
            </div>
            <span className="chip">{photos.length}/{MAX_PHOTOS}</span>
          </div>
          <p className="mt-2 text-[12px] leading-5 text-[var(--muted)]">
            Drop one phone walkthrough and mark each doorway. Every zone is reconstructed on its own and
            pinned onto the floor plan. Photos still work as a fallback — tag them with the area they show.
          </p>

          <VideoImport
            onZones={setVideoCut}
            onClear={() => setVideo(null)}
            disabled={busy}
          />

          <label className="dropzone mt-4">
            <div className="mono text-[12px] text-[var(--ink)]">Add photos</div>
            <div className="mono text-[10px] text-[var(--faint)]">5–6 photos · JPG / PNG / WEBP</div>
            <input
              type="file"
              accept="image/*"
              multiple
              className="sr-only"
              onChange={(e) => {
                addPhotos(e.target.files);
                e.target.value = "";
              }}
            />
          </label>

          <div className="scroll-thin mt-4 max-h-[330px] space-y-2 overflow-y-auto pr-1">
            {photos.map((p, i) => (
              <div key={`${p.file.name}-${i}`} className="panel-soft flex items-center gap-3 p-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={p.preview}
                  alt={p.file.name}
                  className="h-12 w-16 rounded border border-[var(--line)] object-cover"
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[11px]">{p.file.name}</div>
                  <input
                    className="field mt-1 h-7 text-[11px]"
                    placeholder="Area label (e.g. Production Floor)"
                    value={p.label}
                    onChange={(e) =>
                      setPhotos((prev) =>
                        prev.map((item, idx) =>
                          idx === i ? { ...item, label: e.target.value } : item,
                        ),
                      )
                    }
                  />
                </div>
                <button
                  className="btn btn-ghost h-7 px-2 text-[11px]"
                  onClick={() => setPhotos((prev) => prev.filter((_, idx) => idx !== i))}
                  aria-label="Remove photo"
                >
                  ×
                </button>
              </div>
            ))}
            {photos.length === 0 && (
              <div className="mono text-[10px] leading-5 text-[var(--faint)]">
                No photos added yet. The pipeline needs at least one interior image.
              </div>
            )}
          </div>

          <div className="mt-4 border-t border-[var(--line-soft)] pt-4">
            {error && (
              <div className="mono mb-3 text-[11px] leading-5 text-[var(--bad)]">{error}</div>
            )}
            <div className="flex items-center justify-between gap-3">
              <div className="mono text-[10px] uppercase tracking-wider text-[var(--faint)]">
                {busy ? status : `${totalSources} scan sources ready`}
              </div>
              <button className="btn btn-amber" onClick={submit} disabled={busy}>
                {busy ? "UPLOADING…" : "RECONSTRUCT TWIN"}
              </button>
            </div>
            <div className="mono mt-3 text-[10px] leading-4 text-[var(--faint)]">
              On submit: project created → assets uploaded → six agent teams dispatched → consensus scene
              graph → first-person twin.
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
