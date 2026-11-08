/**
 * Coordinate Transforms and Spatial Helper Functions
 * 
 * Strict Project Coordinate Conventions:
 * - System: Right-handed Cartesian
 * - Origin: North-West floor corner at ground level (X=0, Y=0, Z=0)
 * - +X axis: East / Length (0 to length_m)
 * - +Y axis: Up / Vertical Height (0 to height_m)
 * - +Z axis: South / Width (0 to width_m)
 * - Units: Metres
 */

import { CFM_TO_M3S } from './engineering.js';

/**
 * Computes the 3D center coordinates for an equipment object.
 * In engineering schemas, (x_m, y_m, z_m) represents the minimum bounding corner
 * [X_min, Y_min, Z_min] on the floor plane.
 * 
 * @param {Object} equip - Equipment object from JSON
 * @returns {[number, number, number]} [centerX, centerY, centerZ] in metres
 */
export function getEquipmentCenter(equip) {
  if (!equip) return [0, 0, 0];
  const x = equip.x_m ?? 0;
  const y = equip.y_m ?? 0;
  const z = equip.z_m ?? 0;
  const length = equip.length_m ?? 1;
  const height = equip.height_m ?? 1;
  const width = equip.width_m ?? 1;

  return [
    x + length / 2,
    y + height / 2,
    z + width / 2
  ];
}

/**
 * Computes the 3D center and bounding box for a wall opening.
 * In the project schema:
 * - North wall (Z = 0): x_m is horizontal center, y_m is vertical center (or bottom if y_m=0)
 * - South wall (Z = width_m): x_m is horizontal center, y_m is vertical center
 * - West wall (X = 0): z_m is horizontal center, y_m is vertical center (or bottom if y_m=0)
 * - East wall (X = length_m): z_m is horizontal center, y_m is vertical center
 * 
 * @param {Object} opening - Opening object from JSON
 * @param {Object} dimensions - Zone dimensions { length_m, width_m, height_m }
 * @returns {Object} Center coordinates and bounding ranges
 */
export function getOpeningBounds(opening, dimensions) {
  if (!opening) return null;
  const wall = opening.wall;
  const width = opening.width_m ?? 1.0;
  const height = opening.height_m ?? 1.0;
  const y = opening.y_m ?? 0;

  // Determine vertical range: if y_m is 0, opening sits on floor (e.g. personnel door [0..height])
  let yMin, yMax, yCenter;
  if (y === 0) {
    yMin = 0;
    yMax = height;
    yCenter = height / 2;
  } else {
    yMin = Math.max(0, y - height / 2);
    yMax = Math.min(dimensions?.height_m ?? 6.5, y + height / 2);
    yCenter = (yMin + yMax) / 2;
  }

  let uMin, uMax, uCenter;
  if (wall === 'north' || wall === 'south') {
    const x = opening.x_m ?? 0;
    uMin = Math.max(0, x - width / 2);
    uMax = Math.min(dimensions?.length_m ?? 24, x + width / 2);
    uCenter = (uMin + uMax) / 2;

    return {
      wall,
      uMin,
      uMax,
      uCenter,
      yMin,
      yMax,
      yCenter,
      center: [uCenter, yCenter, wall === 'north' ? 0 : (dimensions?.width_m ?? 14)],
      size: [width, height],
      isNorthSouth: true
    };
  } else {
    // east or west wall
    const z = opening.z_m ?? 0;
    uMin = Math.max(0, z - width / 2);
    uMax = Math.min(dimensions?.width_m ?? 14, z + width / 2);
    uCenter = (uMin + uMax) / 2;

    return {
      wall,
      uMin,
      uMax,
      uCenter,
      yMin,
      yMax,
      yCenter,
      center: [wall === 'west' ? 0 : (dimensions?.length_m ?? 24), yCenter, uCenter],
      size: [width, height],
      isNorthSouth: false
    };
  }
}

/**
 * Computes fan position and Euler rotation in radians.
 * Schema definition:
 * - rotation_deg_y: Yaw angle around Y axis (degrees)
 * - tilt_deg_x: Pitch angle (degrees)
 * 
 * @param {Object} fan - Fan object from JSON
 * @returns {Object} { position: [x, y, z], rotation: [pitchRad, yawRad, 0], airflowM3s }
 */
export function getFanTransform(fan) {
  if (!fan) return { position: [0, 0, 0], rotation: [0, 0, 0], airflowM3s: 0 };
  const x = fan.x_m ?? 0;
  const y = fan.y_m ?? 0;
  const z = fan.z_m ?? 0;

  const yawRad = ((fan.rotation_deg_y ?? 0) * Math.PI) / 180;
  const pitchRad = ((fan.tilt_deg_x ?? 0) * Math.PI) / 180;

  const airflowM3s = typeof fan.rated_airflow_cfm === 'number'
    ? fan.rated_airflow_cfm * CFM_TO_M3S
    : 0;

  return {
    position: [x, y, z],
    rotation: [pitchRad, yawRad, 0],
    airflowM3s
  };
}

/**
 * Returns exact 3D sensing position for a sensor node.
 * 
 * @param {Object} sensor - Sensor object from JSON
 * @returns {[number, number, number]} [x, y, z] in metres
 */
export function getSensorPosition(sensor) {
  if (!sensor) return [0, 0, 0];
  return [sensor.x_m ?? 0, sensor.y_m ?? 0, sensor.z_m ?? 0];
}

/**
 * Returns ground floor position for a worker station.
 * 
 * @param {Object} station - Workstation object from JSON
 * @returns {[number, number, number]} [x, y, z] in metres
 */
export function getWorkstationPosition(station) {
  if (!station) return [0, 0, 0];
  return [station.x_m ?? 0, station.y_m ?? 0, station.z_m ?? 0];
}

/**
 * Validates that an object's bounding envelope is strictly within the room dimensions.
 * 
 * @param {[number, number, number]} minPoint - [xMin, yMin, zMin]
 * @param {[number, number, number]} maxPoint - [xMax, yMax, zMax]
 * @param {Object} dimensions - { length_m, height_m, width_m }
 * @returns {boolean} True if strictly within bounds with 0.1m tolerance
 */
export function isEnvelopeInBounds(minPoint, maxPoint, dimensions) {
  if (!dimensions) return false;
  const tolerance = 0.1;
  return (
    minPoint[0] >= -tolerance && maxPoint[0] <= dimensions.length_m + tolerance &&
    minPoint[1] >= -tolerance && maxPoint[1] <= dimensions.height_m + tolerance &&
    minPoint[2] >= -tolerance && maxPoint[2] <= dimensions.width_m + tolerance
  );
}

