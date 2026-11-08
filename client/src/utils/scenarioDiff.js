/**
 * Scenario Comparison and Engineering Delta Calculations
 * 
 * Strict Evidence Boundaries:
 * - Compares physical fan positions, angles, electrical power (kW), and shift energy (kWh).
 * - Compares analytical airflow reach (m²) and worker station coverage.
 * - STRICTLY NO unbacked temperature delta claims (no CFD or thermal simulation is invented).
 * - Badged explicitly: [Calculated: Geometric Jet Throw & Rated Motor Power Diff - Not CFD]
 */

import { calculateDischargeVelocity, calculateThrowDistance, getAirflowConeGeometry, JET_SPREAD_FACTOR, TERMINAL_VELOCITY_MS } from './airflowThrow.js';
import { CFM_TO_M3S } from './engineering.js';

export const SHIFT_HOURS = 8; // Standard industrial work shift duration

/**
 * Calculates total electrical power draw in kW for a list of fans based on their operating status.
 * @param {Array} fans - List of fan objects
 * @returns {number} Active electrical load in kW
 */
export function calculateActivePowerKw(fans = []) {
  return fans.reduce((total, fan) => {
    if (fan.status === 'running') {
      return total + (fan.rated_power_kw || 0);
    }
    return total;
  }, 0);
}

/**
 * Calculates shift energy consumption in kWh (8-hour shift).
 * @param {number} powerKw
 * @returns {number} Energy in kWh
 */
export function calculateShiftEnergyKwh(powerKw) {
  return powerKw * SHIFT_HOURS;
}

/**
 * Checks whether a given 2D/3D point [px, pz] is covered by a fan's directional airflow cone on the floor.
 * 
 * @param {[number, number]} point - [x, z] coordinates of the target (e.g. worker station)
 * @param {Object} fan - Fan object
 * @param {Object} [dimensions] - Optional factory dimensions { length_m, width_m, height_m } for room-clipping
 * @returns {boolean} True if point is within throw distance and inside cone angle
 */
export function isPointInFanAirflow(point, fan, dimensions) {
  if (!fan || fan.status !== 'running') return false;

  const [px, pz] = point;
  const fx = fan.x_m;
  const fz = fan.z_m;

  const dx = px - fx;
  const dz = pz - fz;
  const dist = Math.sqrt(dx * dx + dz * dz);

  // Maximum throw distance to 0.5 m/s
  let maxThrow = calculateThrowDistance(fan.rated_airflow_cfm, fan.diameter_m, TERMINAL_VELOCITY_MS);

  if (dimensions) {
    const geom = getAirflowConeGeometry(fan, dimensions);
    if (geom && geom.coneLengthM) {
      maxThrow = Math.min(maxThrow, geom.coneLengthM);
    }
  }

  if (dist > maxThrow || dist < 0.2) return false;

  // Fan heading vector derived from yaw angle (rotation_deg_y)
  // In our right-handed coordinate system: +X East, +Z South.
  // rotation_deg_y = 0 means pointing South (+Z).
  // Standard Cartesian angle: yawRad = rotation_deg_y * (PI / 180)
  const yawRad = ((fan.rotation_deg_y || 0) * Math.PI) / 180;
  // Direction vector pointing along fan aim:
  const aimX = Math.sin(yawRad);
  const aimZ = Math.cos(yawRad);

  // Normalize target vector
  const normX = dx / dist;
  const normZ = dz / dist;

  // Dot product between aim direction and target vector
  const dot = aimX * normX + aimZ * normZ;
  // Angular spread half-angle: ~18° cone envelope
  const cosSpread = Math.cos((18 * Math.PI) / 180);

  return dot >= cosSpread;
}

/**
 * Compares an Approved Baseline against a Proposed Scenario.
 * Computes electrical power delta, energy delta, airflow reach, and worker station coverage.
 * 
 * @param {Object} baseline - Baseline factory data
 * @param {Object} scenario - Proposed scenario factory data
 * @returns {Object} Comprehensive engineering diff
 */
export function computeScenarioDiff(baseline, scenario) {
  if (!baseline || !scenario) {
    return null;
  }

  const dimensions = baseline.dimensions_m || scenario.dimensions_m || { length_m: 24, width_m: 14, height_m: 6.5 };
  const baseFans = baseline.fans || [];
  const scenFans = scenario.fans || [];
  const workerStations = scenario.worker_stations || baseline.worker_stations || [];

  // 1. Electrical Power & Energy
  const basePowerKw = calculateActivePowerKw(baseFans);
  const scenPowerKw = calculateActivePowerKw(scenFans);
  const deltaPowerKw = scenPowerKw - basePowerKw;

  const baseEnergyKwh = calculateShiftEnergyKwh(basePowerKw);
  const scenEnergyKwh = calculateShiftEnergyKwh(scenPowerKw);
  const deltaEnergyKwh = scenEnergyKwh - baseEnergyKwh;

  // 2. Individual Fan Diffs
  const fanDiffs = scenFans.map((scenFan) => {
    const baseFan = baseFans.find((f) => f.id === scenFan.id);
    if (!baseFan) {
      return {
        id: scenFan.id,
        name: scenFan.name,
        type: 'added',
        posDelta: [scenFan.x_m, scenFan.y_m, scenFan.z_m],
        yawDelta: scenFan.rotation_deg_y,
        pitchDelta: scenFan.tilt_deg_x,
        statusChange: `Added (Status: ${scenFan.status})`
      };
    }

    const dx = scenFan.x_m - baseFan.x_m;
    const dy = scenFan.y_m - baseFan.y_m;
    const dz = scenFan.z_m - baseFan.z_m;
    const distMoved = Math.sqrt(dx * dx + dy * dy + dz * dz);

    const dYaw = scenFan.rotation_deg_y - baseFan.rotation_deg_y;
    const dPitch = scenFan.tilt_deg_x - baseFan.tilt_deg_x;

    const isMoved = distMoved > 0.05;
    const isRotated = Math.abs(dYaw) > 0.5 || Math.abs(dPitch) > 0.5;
    const isStatusChanged = scenFan.status !== baseFan.status;

    return {
      id: scenFan.id,
      name: scenFan.name,
      type: isMoved || isRotated || isStatusChanged ? 'modified' : 'unchanged',
      basePos: [baseFan.x_m, baseFan.y_m, baseFan.z_m],
      scenPos: [scenFan.x_m, scenFan.y_m, scenFan.z_m],
      distMovedM: parseFloat(distMoved.toFixed(2)),
      yawDeltaDeg: parseFloat(dYaw.toFixed(1)),
      pitchDeltaDeg: parseFloat(dPitch.toFixed(1)),
      baseStatus: baseFan.status,
      scenStatus: scenFan.status,
      isMoved,
      isRotated,
      isStatusChanged
    };
  });

  // 3. Worker Station Coverage Check
  const workstationCoverage = workerStations.map((ws) => {
    const pt = [ws.x_m, ws.z_m];
    const coveredInBaseline = baseFans.some((fan) => isPointInFanAirflow(pt, fan, dimensions));
    const coveredInScenario = scenFans.some((fan) => isPointInFanAirflow(pt, fan, dimensions));

    return {
      id: ws.id,
      name: ws.name,
      occupancy: ws.shift_occupancy,
      coords: `(${ws.x_m}m, ${ws.z_m}m)`,
      baselineCovered: coveredInBaseline,
      scenarioCovered: coveredInScenario,
      improved: !coveredInBaseline && coveredInScenario,
      lost: coveredInBaseline && !coveredInScenario
    };
  });

  return {
    basePowerKw: parseFloat(basePowerKw.toFixed(2)),
    scenPowerKw: parseFloat(scenPowerKw.toFixed(2)),
    deltaPowerKw: parseFloat(deltaPowerKw.toFixed(2)),

    baseEnergyKwh: parseFloat(baseEnergyKwh.toFixed(2)),
    scenEnergyKwh: parseFloat(scenEnergyKwh.toFixed(2)),
    deltaEnergyKwh: parseFloat(deltaEnergyKwh.toFixed(2)),

    fanDiffs,
    workstationCoverage,
    evidenceBadge: '[Calculated: Fan Geometry & Rated Motor Power Diff - Not CFD]'
  };
}
