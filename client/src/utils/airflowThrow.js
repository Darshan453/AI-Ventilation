/**
 * Analytical Airflow Throw and Jet Decay Calculations
 * 
 * Based on ASHRAE Fundamentals Chapter 20 (Space Air Diffusion - Isothermal Free Jets):
 * - Outlet discharge velocity: v0 = Q / A0
 * - Centerline velocity decay: v(x) = v0 * (K * d0) / x
 * - Terminal throw distance: x_throw = (v0 * K * d0) / v_terminal
 * - Jet expansion half-angle: alpha ≈ 11° (cone spread rate tan(11°) ≈ 0.194)
 * 
 * STRICT EVIDENCE CLASSIFICATION:
 * Badged explicitly as [Calculated: Geometric Jet Throw Cone (ASHRAE Free Jet) - Not CFD]
 */

import { CFM_TO_M3S } from './engineering.js';

export const JET_SPREAD_ANGLE_DEG = 11.0; // Half-angle of expansion
export const JET_SPREAD_FACTOR = Math.tan((JET_SPREAD_ANGLE_DEG * Math.PI) / 180); // ~0.1944
export const DEFAULT_JET_COEFFICIENT_K = 5.5; // Free circular jet constant
export const TERMINAL_VELOCITY_MS = 0.5; // 0.5 m/s standard cooling air movement threshold

/**
 * Calculates fan discharge velocity v0 in m/s from rated airflow and diameter.
 * 
 * @param {number} cfm - Volumetric airflow rate in CFM
 * @param {number} diameterM - Fan blade diameter in metres
 * @returns {number} Discharge velocity in m/s
 */
export function calculateDischargeVelocity(cfm, diameterM) {
  if (!cfm || !diameterM || diameterM <= 0) return 0;
  const flowM3s = cfm * CFM_TO_M3S;
  const areaM2 = Math.PI * Math.pow(diameterM / 2, 2);
  return flowM3s / areaM2;
}

/**
 * Calculates analytical throw distance (metres) to a given terminal velocity.
 * 
 * @param {number} cfm - Volumetric airflow rate in CFM
 * @param {number} diameterM - Fan diameter in metres
 * @param {number} terminalVelocity - Target terminal velocity (default: 0.5 m/s)
 * @param {number} K - Jet throw coefficient (default: 5.5)
 * @returns {number} Throw distance in metres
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
 * Computes parameters for rendering a 3D visual airflow cone.
 * Clamps maximum visual throw to prevent uncontained projection beyond room boundaries.
 * 
 * @param {Object} fan - Fan object from JSON
 * @param {Object} dimensions - Zone dimensions { length_m, width_m, height_m }
 * @returns {Object} Cone geometry parameters
 */
export function getAirflowConeGeometry(fan, dimensions = { length_m: 24, width_m: 14, height_m: 6.5 }) {
  if (!fan) return null;
  const cfm = fan.rated_airflow_cfm || 0;
  const isWallExhaust = fan.type === 'wall_exhaust';
  const diameter = fan.diameter_m || (isWallExhaust ? 1.2 : 0.8);

  const v0 = calculateDischargeVelocity(cfm, diameter);
  const rawThrow = calculateThrowDistance(cfm, diameter, TERMINAL_VELOCITY_MS);

  // For visual clarity in a 24m room, clamp throw distance between 3m and 14m
  const visualThrowLength = Math.min(Math.max(rawThrow * 0.35, 3.0), 14.0);

  const initialRadius = diameter / 2;
  const finalRadius = initialRadius + visualThrowLength * JET_SPREAD_FACTOR;

  return {
    dischargeVelocityMs: parseFloat(v0.toFixed(2)),
    calculatedThrowDistanceM: parseFloat(rawThrow.toFixed(2)),
    visualThrowLength: parseFloat(visualThrowLength.toFixed(2)),
    initialRadius: parseFloat(initialRadius.toFixed(3)),
    finalRadius: parseFloat(finalRadius.toFixed(3)),
    evidenceBadge: '[Calculated: Geometric Jet Throw Cone (ASHRAE Free Jet) - Not CFD]'
  };
}

