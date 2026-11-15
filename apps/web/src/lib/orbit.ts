/** Dollhouse orbit for the paused camera: drag turns, wheel zooms. Shared
 *  through a module so the 3D root can read it per frame without React state. */
export const orbit = { yaw: 0.62, elev: 0.95, zoom: 1 };

export function orbitBy(dx: number, dy: number) {
  orbit.yaw -= dx * 0.006;
  orbit.elev = Math.min(1.42, Math.max(0.14, orbit.elev + dy * 0.005));
}

export function orbitZoom(factor: number) {
  orbit.zoom = Math.min(2.6, Math.max(0.42, orbit.zoom * factor));
}
