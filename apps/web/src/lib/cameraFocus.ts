/** Where the paused camera should look. The 3D root reads this per frame, so a
 *  proposal can pull the view in without waiting on a React update. */
export const cameraFocus: { point: { x: number; z: number } | null } = { point: null };

export function setCameraFocus(point: { x: number; z: number } | null) {
  cameraFocus.point = point;
}
