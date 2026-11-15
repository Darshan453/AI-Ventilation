"use client";

import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import { SparkRenderer, SplatMesh } from "@sparkjsdev/spark";
import { fileUrl } from "@/lib/api";
import { useProjectStore } from "@/lib/store";

export default function SplatWorld({
  url,
  x = 0,
  y = 0,
  z = 0,
  rotationY = 0,
  scale = 1,
}: {
  url: string;
  x?: number;
  y?: number;
  z?: number;
  rotationY?: number;
  scale?: number;
}) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const setSplatStatus = useProjectStore((s) => s.setSplatStatus);

  useEffect(() => {
    setSplatStatus("loading", "Loading photoreal splat…");
    // Tighter Gaussians + a higher alpha cut drop the faint floaters and
    // near-field smears the raw reconstruction leaves in mid-air.
    const renderer = new SparkRenderer({
      renderer: gl,
      maxStdDev: 2.0,
      minAlpha: 0.01,
      maxPixelRadius: 256,
    });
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
    // Zone splats are solved in their own frame; the wrapper group applies the
    // plan alignment (uniform scale, yaw, translation) without touching the mesh.
    const group = new THREE.Group();
    group.position.set(x, y, z);
    group.rotation.y = rotationY;
    group.scale.setScalar(scale);
    group.add(mesh);
    scene.add(group);
    mesh.initialized?.then(
      () => setSplatStatus("ready", null),
      (err: unknown) => {
        console.error("Splat load failed", err);
        setSplatStatus("error", err instanceof Error ? err.message : String(err));
      },
    );
    return () => {
      scene.remove(group);
      mesh.dispose();
      group.clear();
      scene.remove(renderer);
      renderer.dispose();
      setSplatStatus("idle", null);
    };
  }, [gl, scene, setSplatStatus, url, x, y, z, rotationY, scale]);

  return null;
}
