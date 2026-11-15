"use client";

import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { Segment } from "@/lib/sceneMath";
import { useProjectStore } from "@/lib/store";

const EYE_HEIGHT = 1.65;
const RADIUS = 0.38;

function resolveCollisions(pos: THREE.Vector3, colliders: Segment[], radius: number) {
  for (let pass = 0; pass < 2; pass++) {
    for (const seg of colliders) {
      const dx = seg.bx - seg.ax;
      const dz = seg.bz - seg.az;
      const len2 = dx * dx + dz * dz;
      let t = len2 > 0 ? ((pos.x - seg.ax) * dx + (pos.z - seg.az) * dz) / len2 : 0;
      t = Math.max(0, Math.min(1, t));
      const cx = seg.ax + dx * t;
      const cz = seg.az + dz * t;
      let ox = pos.x - cx;
      let oz = pos.z - cz;
      let dist = Math.hypot(ox, oz);
      if (dist >= radius) continue;
      if (dist < 1e-5) {
        ox = 1;
        oz = 0;
        dist = 1e-5;
      }
      const push = (radius - dist) / dist;
      pos.x += ox * push;
      pos.z += oz * push;
    }
  }
}

function clampToTrack(pos: THREE.Vector3, track: Array<[number, number]>, radius: number) {
  let bestDist = Infinity;
  let cx = pos.x;
  let cz = pos.z;
  for (let i = 0; i < track.length - 1; i++) {
    const [ax, az] = track[i];
    const [bx, bz] = track[i + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const len2 = dx * dx + dz * dz;
    let t = len2 > 0 ? ((pos.x - ax) * dx + (pos.z - az) * dz) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    const px = ax + dx * t;
    const pz = az + dz * t;
    const dist = Math.hypot(pos.x - px, pos.z - pz);
    if (dist < bestDist) {
      bestDist = dist;
      cx = px;
      cz = pz;
    }
  }
  if (bestDist <= radius) return;
  const ox = pos.x - cx;
  const oz = pos.z - cz;
  const scale = radius / (bestDist || 1);
  pos.x = cx + ox * scale;
  pos.z = cz + oz * scale;
}

export default function FirstPersonController({
  spawn,
  colliders,
  bounds,
  track,
  trackRadius = 1,
  walkSpeed = 3.8,
  sprintSpeed = 7.5,
}: {
  spawn: { position: [number, number, number]; yaw: number };
  colliders: Segment[];
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  track?: Array<[number, number]>;
  trackRadius?: number;
  walkSpeed?: number;
  sprintSpeed?: number;
}) {
  const { camera, gl } = useThree();
  const setLocked = useProjectStore((s) => s.setLocked);
  const respawnTick = useProjectStore((s) => s.respawnTick);

  const keys = useRef<Set<string>>(new Set());
  const view = useRef({ yaw: spawn.yaw, pitch: 0 });
  const eyeY = useRef(Math.abs(spawn.position[1]) > 0.05 ? spawn.position[1] : EYE_HEIGHT);
  const activeRef = useRef(false);
  // Where the walker stood when they paused, so resuming does not teleport them.
  const resumeRef = useRef<{ x: number; z: number; yaw: number; pitch: number } | null>(null);
  const pointerRef = useRef(false);
  const dragModeRef = useRef(false);
  const draggingRef = useRef(false);
  const setPointerMode = useProjectStore((s) => s.setPointerMode);
  const collidersRef = useRef(colliders);
  collidersRef.current = colliders;
  const boundsRef = useRef(bounds);
  boundsRef.current = bounds;
  const trackRef = useRef(track);
  trackRef.current = track;

  useEffect(() => {
    camera.rotation.order = "YXZ";
  }, [camera]);

  useEffect(() => {
    eyeY.current = Math.abs(spawn.position[1]) > 0.05 ? spawn.position[1] : EYE_HEIGHT;
    camera.position.set(spawn.position[0], eyeY.current, spawn.position[2]);
    view.current = { yaw: spawn.yaw, pitch: 0 };
    camera.quaternion.setFromEuler(new THREE.Euler(0, spawn.yaw, 0, "YXZ"));
    resumeRef.current = null;
  }, [spawn, respawnTick, camera]);

  useEffect(() => {
    const el = gl.domElement;

    const deactivate = () => {
      if (activeRef.current) {
        resumeRef.current = {
          x: camera.position.x,
          z: camera.position.z,
          yaw: view.current.yaw,
          pitch: view.current.pitch,
        };
      }
      activeRef.current = false;
      pointerRef.current = false;
      dragModeRef.current = false;
      draggingRef.current = false;
      keys.current.clear();
      el.style.cursor = "";
      setLocked(false);
      setPointerMode("none");
      if (document.pointerLockElement === el) document.exitPointerLock();
    };

    const activate = () => {
      if (activeRef.current) return;
      activeRef.current = true;
      // The overview owns the camera while paused, so put the walker back on
      // their feet before taking over: resume where they stood, else at spawn.
      const r = resumeRef.current;
      if (r) {
        camera.position.set(r.x, eyeY.current, r.z);
        view.current = { yaw: r.yaw, pitch: r.pitch };
      } else {
        camera.position.set(spawn.position[0], eyeY.current, spawn.position[2]);
        view.current = { yaw: spawn.yaw, pitch: 0 };
      }
      camera.quaternion.setFromEuler(
        new THREE.Euler(view.current.pitch, view.current.yaw, 0, "YXZ"),
      );
      setLocked(true);
      if (dragModeRef.current) return;
      try {
        const req = el.requestPointerLock() as unknown;
        if (req instanceof Promise) {
          req.catch(() => {
            if (activeRef.current) enableDrag();
          });
        }
      } catch {
        enableDrag();
      }
    };

    const enableDrag = () => {
      dragModeRef.current = true;
      pointerRef.current = false;
      el.style.cursor = "grab";
      setPointerMode("drag");
    };

    const onClick = () => {
      if (useProjectStore.getState().placing) return;
      if (!activeRef.current) activate();
    };
    const onLockChange = () => {
      const locked = document.pointerLockElement === el;
      pointerRef.current = locked;
      if (locked) {
        dragModeRef.current = false;
        el.style.cursor = "";
        setPointerMode("locked");
      } else if (activeRef.current) {
        deactivate();
      }
    };
    const onLockError = () => {
      if (activeRef.current) enableDrag();
    };
    const onMouseDown = () => {
      if (!activeRef.current || pointerRef.current || !dragModeRef.current) return;
      draggingRef.current = true;
      el.style.cursor = "grabbing";
    };
    const onMouseUp = () => {
      draggingRef.current = false;
      if (dragModeRef.current) el.style.cursor = "grab";
    };
    const onMouseMove = (e: MouseEvent) => {
      if (!activeRef.current) return;
      if (!pointerRef.current && !draggingRef.current) return;
      const sens = 0.0022;
      view.current.yaw -= e.movementX * sens;
      view.current.pitch = THREE.MathUtils.clamp(
        view.current.pitch - e.movementY * sens,
        -1.35,
        1.35,
      );
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === "Escape" && activeRef.current && !pointerRef.current) {
        deactivate();
        return;
      }
      if (!activeRef.current) return;
      keys.current.add(e.code);
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) {
        e.preventDefault();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => keys.current.delete(e.code);
    const onLockRequest = () => activate();

    el.addEventListener("click", onClick);
    el.addEventListener("mousedown", onMouseDown);
    document.addEventListener("mouseup", onMouseUp);
    document.addEventListener("pointerlockchange", onLockChange);
    document.addEventListener("pointerlockerror", onLockError);
    document.addEventListener("mousemove", onMouseMove);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("venttwin:lock", onLockRequest);

    return () => {
      el.removeEventListener("click", onClick);
      el.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("mouseup", onMouseUp);
      document.removeEventListener("pointerlockchange", onLockChange);
      document.removeEventListener("pointerlockerror", onLockError);
      document.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("venttwin:lock", onLockRequest);
      if (document.pointerLockElement === el) document.exitPointerLock();
      el.style.cursor = "";
      setLocked(false);
      setPointerMode("none");
    };
  }, [gl, setLocked, setPointerMode, spawn]);

  useFrame((_, rawDt) => {
    // While paused the camera belongs to the overview, so leave it alone.
    if (!activeRef.current) return;
    const dt = Math.min(rawDt, 0.05);
    const { yaw, pitch } = view.current;
    camera.quaternion.setFromEuler(new THREE.Euler(pitch, yaw, 0, "YXZ"));
    camera.position.y = eyeY.current;
    const k = keys.current;
    const forward =
      (k.has("KeyW") || k.has("ArrowUp") ? 1 : 0) -
      (k.has("KeyS") || k.has("ArrowDown") ? 1 : 0);
    const strafe =
      (k.has("KeyD") || k.has("ArrowRight") ? 1 : 0) -
      (k.has("KeyA") || k.has("ArrowLeft") ? 1 : 0);
    if (!forward && !strafe) return;

    const speed = k.has("ShiftLeft") || k.has("ShiftRight") ? sprintSpeed : walkSpeed;
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    let vx = -sin * forward + cos * strafe;
    let vz = -cos * forward - sin * strafe;
    const norm = Math.hypot(vx, vz) || 1;
    vx /= norm;
    vz /= norm;

    const target = new THREE.Vector3(
      camera.position.x + vx * speed * dt,
      EYE_HEIGHT,
      camera.position.z + vz * speed * dt,
    );
    resolveCollisions(target, collidersRef.current, RADIUS);

    const b = boundsRef.current;
    target.x = THREE.MathUtils.clamp(target.x, b.minX, b.maxX);
    target.z = THREE.MathUtils.clamp(target.z, b.minZ, b.maxZ);
    const t = trackRef.current;
    if (t && t.length > 1) clampToTrack(target, t, trackRadius);

    camera.position.x = target.x;
    camera.position.z = target.z;
  });

  return null;
}
