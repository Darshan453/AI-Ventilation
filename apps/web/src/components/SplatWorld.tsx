"use client";

import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import { SparkRenderer, SplatMesh } from "@sparkjsdev/spark";
import { fileUrl } from "@/lib/api";
import { useProjectStore } from "@/lib/store";

export default function SplatWorld({ url }: { url: string }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const setSplatStatus = useProjectStore((s) => s.setSplatStatus);

  useEffect(() => {
    setSplatStatus("loading", "Loading photoreal splat…");
    const renderer = new SparkRenderer({ renderer: gl });
    scene.add(renderer);
    const mesh = new SplatMesh({
      url: fileUrl(url),
      onProgress: (e) => {
        if (e.lengthComputable && e.total > 0) {
          setSplatStatus("loading", `Loading splat ${Math.round((e.loaded / e.total) * 100)}%`);
        }
      },
      onLoad: () => setSplatStatus("ready", null),
    });
    scene.add(mesh);
    mesh.initialized?.then(
      () => setSplatStatus("ready", null),
      (err: unknown) => {
        console.error("Splat load failed", err);
        setSplatStatus("error", err instanceof Error ? err.message : String(err));
      },
    );
    return () => {
      scene.remove(mesh);
      mesh.dispose();
      scene.remove(renderer);
      renderer.dispose();
      setSplatStatus("idle", null);
    };
  }, [gl, scene, setSplatStatus, url]);

  return null;
}
