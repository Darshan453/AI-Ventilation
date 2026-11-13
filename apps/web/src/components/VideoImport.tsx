"use client";

import { useRef, useState } from "react";

export interface ExtractedFrame {
  file: File;
  preview: string;
  label: string;
}

const FRAME_CHOICES = [12, 24, 32];
const MAX_EDGE = 1280;

function waitForEvent(video: HTMLVideoElement, name: "loadedmetadata" | "seeked", timeoutMs: number) {
  return new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error(`Video ${name} timed out`));
    }, timeoutMs);
    const onEvent = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error("The browser cannot decode this video. Try an MP4 (H.264)."));
    };
    const cleanup = () => {
      window.clearTimeout(timer);
      video.removeEventListener(name, onEvent);
      video.removeEventListener("error", onError);
    };
    video.addEventListener(name, onEvent, { once: true });
    video.addEventListener("error", onError, { once: true });
  });
}

async function extractFrames(
  file: File,
  count: number,
  onProgress: (done: number, total: number) => void,
): Promise<ExtractedFrame[]> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.preload = "auto";
  video.muted = true;
  video.playsInline = true;
  video.src = url;

  try {
    await waitForEvent(video, "loadedmetadata", 20000);
    if (!video.videoWidth || !video.videoHeight) {
      throw new Error("This file has no video track.");
    }
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    if (duration < 1) throw new Error("Video is too short to sample frames from.");

    const scale = Math.min(1, MAX_EDGE / Math.max(video.videoWidth, video.videoHeight));
    const width = Math.round(video.videoWidth * scale);
    const height = Math.round(video.videoHeight * scale);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas is unavailable in this browser.");

    const frames: ExtractedFrame[] = [];
    for (let i = 0; i < count; i++) {
      const t = duration * (0.05 + 0.9 * (count === 1 ? 0.5 : i / (count - 1)));
      video.currentTime = Math.min(Math.max(0, t), duration - 0.05);
      await waitForEvent(video, "seeked", 15000);
      await new Promise((r) => requestAnimationFrame(r));
      ctx.drawImage(video, 0, 0, width, height);
      const blob = await new Promise<Blob | null>((res) =>
        canvas.toBlob(res, "image/jpeg", 0.85),
      );
      if (!blob) throw new Error("Frame encoding failed.");
      const stamp = `${String(i + 1).padStart(2, "0")}-${Math.round(t)}s`;
      const frame = new File([blob], `video-${stamp}.jpg`, { type: "image/jpeg" });
      frames.push({ file: frame, preview: URL.createObjectURL(frame), label: "Auto" });
      onProgress(i + 1, count);
    }
    return frames;
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}

export default function VideoImport({
  onFrames,
  disabled,
}: {
  onFrames: (frames: ExtractedFrame[]) => void;
  disabled?: boolean;
}) {
  const [count, setCount] = useState(24);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    setProgress({ done: 0, total: count });
    try {
      const frames = await extractFrames(file, count, (done, total) =>
        setProgress({ done, total }),
      );
      onFrames(frames);
      setProgress(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setProgress(null);
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div className="panel-soft mt-4 p-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="mono text-[10px] uppercase tracking-[0.16em] text-[var(--faint)]">
            Walkthrough video
          </div>
          <div className="mt-1 text-[12px] leading-4">
            Import a clip, extract keyframes
          </div>
        </div>
        <select
          className="field mono h-7 w-[92px] text-[11px]"
          value={count}
          disabled={busy || disabled}
          onChange={(e) => setCount(Number(e.target.value))}
          aria-label="Keyframes to extract"
        >
          {FRAME_CHOICES.map((n) => (
            <option key={n} value={n}>
              {n} frames
            </option>
          ))}
        </select>
      </div>

      <label className={`mt-3 flex cursor-pointer items-center justify-center rounded-md border border-dashed border-[var(--line)] px-3 py-3 text-center transition-colors hover:border-[rgba(245,165,36,0.45)] ${busy || disabled ? "opacity-60" : ""}`}>
        {busy && progress ? (
          <div className="w-full">
            <div className="mono text-[11px] text-[var(--ink)]">
              Extracting frame {progress.done}/{progress.total}…
            </div>
            <div className="mt-2 h-1 w-full overflow-hidden rounded bg-black/40">
              <div
                className="h-full bg-[var(--amber)] transition-all"
                style={{ width: `${Math.round((progress.done / Math.max(1, progress.total)) * 100)}%` }}
              />
            </div>
          </div>
        ) : (
          <div>
            <div className="mono text-[11px] text-[var(--ink)]">Choose a walkthrough video</div>
            <div className="mono mt-1 text-[10px] text-[var(--faint)]">
              MP4 / WebM · slow, continuous walk · frames are sampled locally
            </div>
          </div>
        )}
        <input
          ref={inputRef}
          type="file"
          accept="video/mp4,video/webm,video/quicktime"
          className="sr-only"
          disabled={busy || disabled}
          onChange={(e) => handleFile(e.target.files?.[0])}
        />
      </label>

      {error && <div className="mono mt-2 text-[10px] leading-4 text-[var(--bad)]">{error}</div>}
      {!error && (
        <div className="mono mt-2 text-[10px] leading-4 text-[var(--faint)]">
          Walk slowly and keep overlap between frames. Extracted frames land in the list below.
        </div>
      )}
    </div>
  );
}
