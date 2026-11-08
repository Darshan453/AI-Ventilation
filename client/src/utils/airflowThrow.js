/**
 * Analytical Airflow Throw, Jet Decay, and Exhaust Capture Calculations
 * 
 * Physics Foundations:
 * 1. Supply / Circulation Fans (Pedestal Fan):
 *    - ASHRAE Fundamentals Chapter 20 (Space Air Diffusion - Isothermal Free Jets):
 *      v0 = Q / A0
 *      v(x) = v0 * (K * d0) / x
 *      x_throw = (v0 * K * d0) / v_terminal (terminal velocity vt = 0.5 m/s)
 *      Jet expansion half-angle: alpha ≈ 11° (tan(11°) ≈ 0.1944)
 *    - Physical clipping against room boundary box [0..L, 0..H, 0..W]
 * 
 * 2. Wall Exhaust Fans:
 *    - DallaValle Suction Envelope & Inward Capture Flow:
 *      Exhaust draws air from the factory interior towards the aperture at the wall face.
 *      Converging suction envelope pointing towards the exhaust intake.
 * 
 * STRICT EVIDENCE CLASSIFICATION:
 * Explicitly badged:
 * - Supply: [Calculated: Geometric Jet Throw Cone (ASHRAE Free Jet) - Not CFD]
 * - Exhaust: [Calculated: Exhaust Inflow Capture Envelope (DallaValle Suction Model) - Not CFD]
 */

import { CFM_TO_M3S } from './engineering.js';

export const JET_SPREAD_ANGLE_DEG = 11.0; // Half-angle of expansion
export const JET_SPREAD_FACTOR = Math.tan((JET_SPREAD_ANGLE_DEG * Math.PI) / 180); // ~0.1944
export const DEFAULT_JET_COEFFICIENT_K = 5.5; // Free circular jet constant
export const TERMINAL_VELOCITY_MS = 0.5; // 0.5 m/s standard cooling threshold

/**
 * Calculates fan discharge velocity v0 in m/s from rated airflow (CFM) and diameter (m).
 */
export function calculateDischargeVelocity(cfm, diameterM) {
  if (!cfm || !diameterM || diameterM <= 0) return 0;
  const flowM3s = cfm * CFM_TO_M3S;
  const areaM2 = Math.PI * Math.pow(diameterM / 2, 2);
  return flowM3s / areaM2;
}

/**
 * Calculates theoretical free-jet throw distance (m) to terminal velocity in an unconfined room.
 */
export function calculateThrowDistance(
  cfm,
  diameterM,
  terminalVelocity = TERMINAL_VELOCITY_MS,
  K = DEFAULT_JET_COEFFICIENT_K
) {
  const v0 = calculateDischargeVelocity(cfm, diameterM);
  if (v0 <= 0 || terminalVelocity <= 0) return 0;
  return (v0 * K * diameterM) / terminalVelocity;
}

/**
 * Computes ray-box intersection distance from point [x0, y0, z0] along unit direction [dx, dy, dz]
 * inside room boundary box [0..L, 0..H, 0..W].
 */
export function calculateBoundaryIntersection(origin, direction, dimensions) {
  const { length_m: L = 24, height_m: H = 6.5, width_m: W = 14 } = dimensions || {};
  const [x0, y0, z0] = origin;
  const [dx, dy, dz] = direction;

  let minT = Infinity;

  // Intersect with X boundaries (x = 0, x = L)
  if (dx > 1e-5) minT = Math.min(minT, (L - x0) / dx);
  else if (dx < -1e-5) minT = Math.min(minT, (0 - x0) / dx);

  // Intersect with Y boundaries (y = 0 floor, y = H ceiling)
  if (dy > 1e-5) minT = Math.min(minT, (H - y0) / dy);
  else if (dy < -1e-5) minT = Math.min(minT, (0 - y0) / dy);

  // Intersect with Z boundaries (z = 0 North, z = W South)
  if (dz > 1e-5) minT = Math.min(minT, (W - z0) / dz);
  else if (dz < -1e-5) minT = Math.min(minT, (0 - z0) / dz);

  return minT < Infinity && minT > 0 ? minT : 20.0;
}

/**
 * Computes parameters for rendering a 3D visual airflow cone/envelope:
 * - Separates theoretical unconfined throw from room-boundary clipped throw.
 * - Handles circulation (forward jet) vs exhaust (inflow suction capture envelope).
 */
export function getAirflowConeGeometry(fan, dimensions = { length_m: 24, width_m: 14, height_m: 6.5 }) {
  if (!fan) return null;
  const cfm = fan.rated_airflow_cfm || 0;
  const isWallExhaust = fan.type === 'wall_exhaust';
  const diameter = fan.diameter_m || (isWallExhaust ? 1.2 : 0.8);

  const v0 = calculateDischargeVelocity(cfm, diameter);
  const theoreticalThrowM = calculateThrowDistance(cfm, diameter, TERMINAL_VELOCITY_MS);

  if (isWallExhaust) {
    // Wall Exhaust Fan: Converging suction capture envelope from inside room towards North wall aperture (Z = 0)
    // DallaValle capture distance typically extends 1.5 to 2.5 times diameter
    const captureLengthM = Math.min(dimensions.width_m * 0.35, diameter * 3.5);
    const apertureRadius = diameter / 2;
    const roomCaptureRadius = apertureRadius + captureLengthM * 0.35;

    return {
      isExhaust: true,
      dischargeVelocityMs: parseFloat(v0.toFixed(2)),
      theoreticalThrowM: parseFloat(theoreticalThrowM.toFixed(2)),
      roomBoundaryClippedM: parseFloat(captureLengthM.toFixed(2)),
      isClippedByBoundary: false,
      boundaryNote: 'Exhaust Capture Zone (converges into wall aperture)',
      initialRadius: parseFloat(apertureRadius.toFixed(3)),
      finalRadius: parseFloat(roomCaptureRadius.toFixed(3)),
      coneLengthM: parseFloat(captureLengthM.toFixed(2)),
      evidenceBadge: '[Calculated: Exhaust Inflow Capture Envelope (DallaValle Suction Model) - Not CFD]'
    };
  }

  // Pedestal Man-Cooler Fan (Forward Jet)
  // Compute unit direction vector from yaw and pitch
  const yawRad = ((fan.rotation_deg_y || 0) * Math.PI) / 180;
  const pitchRad = ((fan.tilt_deg_x || 0) * Math.PI) / 180;

  // Aim direction in Three.js right-handed coordinates (+X East, +Y Up, +Z South)
  const dirX = Math.sin(yawRad) * Math.cos(pitchRad);
  const dirY = Math.sin(-pitchRad); // negative pitch tilts downwards toward floor
  const dirZ = Math.cos(yawRad) * Math.cos(pitchRad);

  const fanPos = [fan.x_m || 10.5, (fan.y_m || 0) + 1.6, fan.z_m || 9.5]; // head height ~1.6m
  const boundaryDist = calculateBoundaryIntersection(fanPos, [dirX, dirY, dirZ], dimensions);

  const isClipped = theoreticalThrowM > boundaryDist;
  const effectiveLength = Math.min(theoreticalThrowM, boundaryDist);

  const initialRadius = diameter / 2;
  const finalRadius = initialRadius + effectiveLength * JET_SPREAD_FACTOR;

  return {
    isExhaust: false,
    dischargeVelocityMs: parseFloat(v0.toFixed(2)),
    theoreticalThrowM: parseFloat(theoreticalThrowM.toFixed(2)),
    roomBoundaryClippedM: parseFloat(effectiveLength.toFixed(2)),
    isClippedByBoundary: isClipped,
    boundaryNote: isClipped
      ? `Clipped by room boundary at ${effectiveLength.toFixed(1)}m`
      : `Unobstructed reach to 0.5 m/s at ${effectiveLength.toFixed(1)}m`,
    initialRadius: parseFloat(initialRadius.toFixed(3)),
    finalRadius: parseFloat(finalRadius.toFixed(3)),
    coneLengthM: parseFloat(effectiveLength.toFixed(2)),
    evidenceBadge: '[Calculated: Geometric Jet Throw Cone (ASHRAE Free Jet) - Not CFD]'
  };
}
