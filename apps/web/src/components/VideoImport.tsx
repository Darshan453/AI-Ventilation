"use client";

import { useEffect, useMemo, useRef, useState } from "react";

export interface VideoZoneWindow {
  name: string;
  start_s: number;
  end_s: number;
  segment: number;
}

export interface VideoCut {
  file: File;
  duration: number;
  zones: VideoZoneWindow[];
}

const MAX_ZONE_SECONDS = 45;

function formatTime(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function buildWindows(
  breaks: number[],
  names: Record<number, string>,
  duration: number,
): VideoZoneWindow[] {
  const edges = [
    0,
    ...breaks.filter((b) => b > 0.5 && b < duration - 0.5).sort((a, b) => a - b),
    duration,
  ];
  const out: VideoZoneWindow[] = [];
  for (let i = 0; i < edges.length - 1; i++) {
    const start = edges[i];
    const end = edges[i + 1];
    if (end - start < 0.4) continue;
    const base = (names[i] ?? `Zone ${i + 1}`).trim() || `Zone ${i + 1}`;
    const parts = Math.max(1, Math.ceil((end - start) / MAX_ZONE_SECONDS));
    const step = (end - start) / parts;
    for (let j = 0; j < parts; j++) {
      out.push({
        name: parts === 1 ? base : `${base} (${j + 1})`,
        start_s: Math.round((start + step * j) * 100) / 100,
        end_s: Math.round((start + step * (j + 1)) * 100) / 100,
        segment: i,
      });
    }
  }
  return out;
}

export default function VideoImport({
  onZones,
  onClear,
  disabled,
  framesPerZone = 18,
}: {
  onZones: (cut: VideoCut) => void;
  onClear: () => void;
  disabled?: boolean;
  framesPerZone?: number;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [duration, setDuration] = useState(0);
  const [breaks, setBreaks] = useState<number[]>([]);
  const [names, setNames] = useState<Record<number, string>>({});
  const [error, setError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const notify = useRef(onZones);
  notify.current = onZones;

  const zones = useMemo(
    () => (duration > 0 ? buildWindows(breaks, names, duration) : []),
    [breaks, names, duration],
  );

  useEffect(() => {
    if (file && duration > 0 && zones.length) {
      notify.current({ file, duration, zones });
    }
  }, [file, duration, zones]);

  useEffect(() => {
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [url]);

  function choose(next: File | undefined) {
    if (!next) return;
    if (url) URL.revokeObjectURL(url);
    setFile(next);
    setUrl(URL.createObjectURL(next));
    setBreaks([]);
    setNames({});
    setDuration(0);
    setError(null);
  }

  function clear() {
    if (url) URL.revokeObjectURL(url);
    setFile(null);
    setUrl(null);
    setDuration(0);
    setBreaks([]);
    setNames({});
    setError(null);
    onClear();
    if (inputRef.current) inputRef.current.value = "";
  }

  function markDoor() {
    const video = videoRef.current;
    if (!video) return;
    const at = video.currentTime;
    if (at < 1 || at > duration - 1) {
      setError("Move the playhead at least 1 s from either end before marking a doorway.");
      return;
    }
    if (breaks.some((b) => Math.abs(b - at) < 1.5)) {
      setError("A doorway is already marked here.");
      return;
    }
    setBreaks((prev) => [...prev, at]);
    setError(null);
  }

  const totalFrames = zones.length * framesPerZone;

  return (
    <div className="panel-soft mt-4 p-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="mono text-[10px] uppercase tracking-[0.16em] text-[var(--faint)]">
            Walkthrough video
          </div>
          <div className="mt-1 text-[12px] leading-4">
            One clip, cut into rooms at the doorways
          </div>
        </div>
        {file && (
          <button className="btn btn-ghost h-7 px-2 text-[11px] mono" onClick={clear} disabled={disabled}>
            REMOVE
          </button>
        )}
      </div>

      {!file && (
        <label className="dropzone mt-3">
          <div className="mono text-[12px] text-[var(--ink)]">Choose a walkthrough video</div>
          <div className="mono text-[10px] text-[var(--faint)]">
            MP4 / MOV / WebM · slow continuous walk · under 10 min
          </div>
          <input
            ref={inputRef}
            type="file"
            accept="video/mp4,video/quicktime,video/webm"
            className="sr-only"
            disabled={disabled}
            onChange={(e) => choose(e.target.files?.[0])}
          />
        </label>
      )}

      {file && url && (
        <div className="mt-3">
          <video
            ref={videoRef}
            src={url}
            controls
            playsInline
            preload="metadata"
            className="h-44 w-full rounded-md border border-[var(--line)] bg-black"
            onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
            onError={() => setError("The browser cannot decode this video. Try an MP4 (H.264).")}
          />

          <div className="mt-2 flex items-center justify-between gap-2">
            <div className="mono text-[10px] text-[var(--faint)]">
              {duration ? `${formatTime(duration)} · ${zones.length} zone${zones.length === 1 ? "" : "s"}` : "reading clip…"}
            </div>
            <button
              className="btn h-7 px-2.5 text-[11px] mono"
              onClick={markDoor}
              disabled={disabled || !duration}
            >
              + SPLIT AT DOORWAY
            </button>
          </div>

          <div className="scroll-thin mt-2 max-h-[176px] space-y-1.5 overflow-y-auto pr-1">
            {zones.map((zone, i) => (
              <div key={`${zone.start_s}-${i}`} className="flex items-center gap-2 rounded-md border border-[var(--line-soft)] px-2 py-1.5">
                <button
                  className="mono shrink-0 text-[10px] text-[var(--amber)]"
                  onClick={() => {
                    if (videoRef.current) videoRef.current.currentTime = zone.start_s + 0.1;
                  }}
                  title="Jump to zone start"
                >
                  {formatTime(zone.start_s)}
                </button>
                <input
                  className="field h-6 flex-1 text-[11px]"
                  value={zone.name}
                  disabled={disabled}
                  onChange={(e) =>
                    setNames((prev) => ({ ...prev, [zone.segment]: e.target.value }))
                  }
                />
                <span className="mono shrink-0 text-[9px] uppercase tracking-wider text-[var(--faint)]">
                  {formatTime(zone.end_s)}
                </span>
              </div>
            ))}
          </div>

          {breaks.length > 0 && (
            <div className="mt-1.5 flex flex-wrap gap-1">
              {breaks.map((b, i) => (
                <button
                  key={b}
                  className="mono rounded border border-[var(--line)] px-1.5 py-0.5 text-[9px] text-[var(--muted)] hover:border-[var(--bad)] hover:text-[var(--bad)]"
                  onClick={() => setBreaks((prev) => prev.filter((_, idx) => idx !== i))}
                  disabled={disabled}
                  title="Remove doorway mark"
                >
                  door {formatTime(b)} ×
                </button>
              ))}
            </div>
          )}

          <div className="mono mt-2 text-[10px] leading-4 text-[var(--faint)]">
            {zones.length > 1 ? (
              <>
                {zones.length} zones · {totalFrames} frames on submit · each zone is reconstructed on its
                own and pinned onto the plan in the viewer.
              </>
            ) : (
              <>
                Play the clip, pause at each doorway and press <span className="text-[var(--ink)]">SPLIT</span>.
                Anything over {MAX_ZONE_SECONDS} s is cut automatically.
              </>
            )}
          </div>
        </div>
      )}

      {error && <div className="mono mt-2 text-[10px] leading-4 text-[var(--bad)]">{error}</div>}
    </div>
  );
}
