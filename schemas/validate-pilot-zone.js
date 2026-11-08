/**
 * Pilot Zone Two-Layer Engineering & Physical Consistency Validator
 * 
 * Layer 1: Schema Structural Validation
 * Layer 2: Engineering Physical Consistency Validation
 *          - Handedness & Three.js compatibility (+X East, +Y Up, +Z South)
 *          - Single source of truth for flow rate (CFM -> m³/s computed)
 *          - Room volume consistency (V = L × W × H)
 *          - Spatial bounding envelopes inside physical zone
 *          - Separation of sensible heat power (kW) vs. surface temperature (°C)
 *          - Sensor uniqueness & coordinate validity
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const SCHEMA_PATH = path.join(__dirname, 'pilot-zone.schema.json');
export const DATA_PATH = path.join(__dirname, '..', 'data', 'sample-pilot-zone.json');

// CFM to m³/s conversion factor: 1 CFM = 0.00047194745 m³/s
export const CFM_TO_M3S = 0.00047194745;

export const VALID_EVIDENCE_TYPES = [
  'Measured',
  'Calculated',
  'Simulated/predicted',
  'Illustrative/demo',
  'AI explanation'
];

/**
 * Computes volumetric airflow in m³/s from manufacturer CFM rating
 */
export function computeAirflowM3s(cfm) {
  if (typeof cfm !== 'number' || cfm <= 0) return 0;
  return parseFloat((cfm * CFM_TO_M3S).toFixed(3));
}

/**
 * Validates a pilot zone data object against schema and physical engineering laws
 */
export function validatePilotZone(data, schema) {
  const errors = [];
  const warnings = [];
  const checks = [];

  function recordCheck(name, passed, detail) {
    checks.push({ name, passed, detail });
    if (!passed) errors.push(`[FAILED] ${name}: ${detail}`);
  }

  // ==========================================
  // LAYER 1: SCHEMA STRUCTURAL VALIDATION
  // ==========================================
  if (!data || typeof data !== 'object') {
    return { valid: false, checks: [], errors: ['Data root must be an object'], warnings: [] };
  }

  const requiredTopFields = schema?.required || [
    'zone_id', 'name', 'version', 'evidence_type', 'dimensions',
    'coordinate_system', 'openings', 'equipment', 'fans', 'sensors', 'worker_stations'
  ];

  const missingFields = requiredTopFields.filter((f) => !(f in data));
  recordCheck(
    'Schema: Top-Level Required Fields',
    missingFields.length === 0,
    missingFields.length === 0 ? 'All required fields present' : `Missing: ${missingFields.join(', ')}`
  );

  // Evidence classification
  const validEvidence = VALID_EVIDENCE_TYPES.includes(data.evidence_type);
  recordCheck(
    'Evidence Classification',
    validEvidence,
    `Value: "${data.evidence_type}". Allowed: ${VALID_EVIDENCE_TYPES.join(', ')}`
  );

  // ==========================================
  // LAYER 2: ENGINEERING & PHYSICAL VALIDATION
  // ==========================================

  const coord = data.coordinate_system || {};
  const dims = data.dimensions || {};

  // 1. Handedness & Three.js Coordinate Compatibility Check
  // In a right-handed Cartesian coordinate system:
  // Thumb = +X (East), Index = +Y (Up), Middle = +Z (South)
  // (+X East × +Y Up = +Z South).
  const isRightHanded = coord.handedness === 'right-handed';
  const originDesc = (coord.origin || '').toLowerCase();
  const originIsNW = originDesc.includes('north-west') && originDesc.includes('floor');
  
  const axes = coord.axes || {};
  const xDesc = (axes.x || '').toLowerCase();
  const yDesc = (axes.y || '').toLowerCase();
  const zDesc = (axes.z || '').toLowerCase();

  const isXEast = xDesc.includes('east');
  const isYUp = yDesc.includes('elevation') || yDesc.includes('height') || yDesc.includes('up');
  const isZSouth = zDesc.includes('south');
  const isZIncorrectlyNorth = zDesc.includes('north');

  recordCheck(
    'Coordinate Handedness (Right-Handed Three.js Alignment)',
    isRightHanded && isXEast && isYUp && isZSouth && !isZIncorrectlyNorth,
    isZIncorrectlyNorth
      ? 'REJECTED: +Z is labeled North. In a right-handed system with +X East and +Y Up, +Z MUST be South (+X × +Y = +Z South).'
      : `Right-handed Cartesian verified: +X East, +Y Up, +Z South`
  );

  recordCheck(
    'Coordinate Origin (North-West Floor Corner)',
    originIsNW,
    `Origin: "${coord.origin}" (Ensures X increases Eastwards, Z increases Southwards)`
  );

  recordCheck('Units System', coord.units === 'meters', `Units: "${coord.units}"`);

  // 2. Volumetric Consistency: V = L × W × H
  if (dims.length_m && dims.width_m && dims.height_m && dims.volume_m3) {
    const expectedVol = dims.length_m * dims.width_m * dims.height_m;
    const volDiff = Math.abs(dims.volume_m3 - expectedVol);
    const volPctErr = (volDiff / expectedVol) * 100;
    recordCheck(
      'Volumetric Consistency (V = L × W × H)',
      volPctErr < 0.1,
      `Given: ${dims.volume_m3} m³, Calculated: ${expectedVol.toFixed(2)} m³ (Δ = ${volPctErr.toFixed(3)}%)`
    );
  } else {
    recordCheck('Volumetric Consistency', false, 'Missing dimensional parameters');
  }

  // 3. Fan Airflow - Single Source of Truth
  (data.fans || []).forEach((fan) => {
    const hasCfm = typeof fan.rated_airflow_cfm === 'number' && fan.rated_airflow_cfm > 0;
    recordCheck(
      `Fan Rated CFM Present (${fan.name || fan.id})`,
      hasCfm,
      hasCfm ? `${fan.rated_airflow_cfm} CFM (Computed: ${computeAirflowM3s(fan.rated_airflow_cfm)} m³/s)` : 'Missing valid CFM rating'
    );

    // Redundant duplicate value check: Warn or flag if m³/s is stored separately
    if ('rated_airflow_m3s' in fan) {
      warnings.push(`Fan ${fan.id}: rated_airflow_m3s is deprecated; airflow should be derived from CFM at load time.`);
    }

    // Orientation bounds
    const yawOk = typeof fan.rotation_deg_y === 'number' && fan.rotation_deg_y >= 0 && fan.rotation_deg_y <= 360;
    const pitchOk = typeof fan.tilt_deg_x === 'number' && fan.tilt_deg_x >= -90 && fan.tilt_deg_x <= 90;
    recordCheck(
      `Fan Orientation Range (${fan.name || fan.id})`,
      yawOk && pitchOk,
      `Yaw: ${fan.rotation_deg_y}° [0..360°], Pitch: ${fan.tilt_deg_x}° [-90..+90°]`
    );

    // Spatial bounds
    const inBounds =
      fan.x_m >= 0 && fan.x_m <= dims.length_m &&
      fan.y_m >= 0 && fan.y_m <= dims.height_m &&
      fan.z_m >= 0 && fan.z_m <= dims.width_m;
    recordCheck(
      `Fan Spatial Bounds (${fan.name || fan.id})`,
      inBounds,
      `Position (${fan.x_m}m, ${fan.y_m}m, ${fan.z_m}m) within [0..${dims.length_m}, 0..${dims.height_m}, 0..${dims.width_m}]`
    );
  });

  // 4. Equipment Thermodynamics: Sensible Heat vs Surface Temperature
  (data.equipment || []).forEach((eq) => {
    const hasHeatKw = typeof eq.sensible_heat_emission_kw === 'number' && eq.sensible_heat_emission_kw > 0;
    const hasSurfaceTemp = typeof eq.surface_temperature_c === 'number' && eq.surface_temperature_c >= 15 && eq.surface_temperature_c <= 1500;
    recordCheck(
      `Equipment Thermodynamics (${eq.name || eq.id})`,
      hasHeatKw && hasSurfaceTemp,
      `Sensible Heat: ${eq.sensible_heat_emission_kw} kW vs Surface Temp: ${eq.surface_temperature_c} °C`
    );

    const inBounds =
      eq.x_m >= 0 && (eq.x_m + eq.length_m) <= dims.length_m + 0.1 &&
      eq.y_m >= 0 && (eq.y_m + eq.height_m) <= dims.height_m + 0.1 &&
      eq.z_m >= 0 && (eq.z_m + eq.width_m) <= dims.width_m + 0.1;
    recordCheck(
      `Equipment Spatial Bounds (${eq.name || eq.id})`,
      inBounds,
      `Envelope fits strictly inside room volume`
    );
  });

  // 5. Sensor Identity & Unique Placement
  const sensorIds = new Set();
  (data.sensors || []).forEach((sensor) => {
    const isUnique = !sensorIds.has(sensor.id);
    sensorIds.add(sensor.id);
    recordCheck(`Sensor ID Uniqueness (${sensor.id})`, isUnique, `ID: ${sensor.id}`);

    const inBounds =
      sensor.x_m >= 0 && sensor.x_m <= dims.length_m &&
      sensor.y_m >= 0 && sensor.y_m <= dims.height_m &&
      sensor.z_m >= 0 && sensor.z_m <= dims.width_m;
    recordCheck(
      `Sensor Coordinates In Bounds (${sensor.name || sensor.id})`,
      inBounds,
      `Position: (${sensor.x_m}m, ${sensor.y_m}m, ${sensor.z_m}m)`
    );

    const hasThreshold = sensor.target_thresholds && typeof sensor.target_thresholds.max_temp_c === 'number';
    recordCheck(
      `Sensor Threshold Configured (${sensor.name || sensor.id})`,
      hasThreshold,
      `Max Temp Threshold: ${sensor.target_thresholds?.max_temp_c}°C`
    );
  });

  // 6. Openings Check (North Z=0, South Z=W, West X=0, East X=L)
  (data.openings || []).forEach((op) => {
    let onWall = false;
    if (op.wall === 'north') onWall = Math.abs(op.z_m - 0.0) < 0.1;
    else if (op.wall === 'south') onWall = Math.abs(op.z_m - dims.width_m) < 0.1;
    else if (op.wall === 'west') onWall = Math.abs(op.x_m - 0.0) < 0.1;
    else if (op.wall === 'east') onWall = Math.abs(op.x_m - dims.length_m) < 0.1;

    recordCheck(
      `Opening Wall Alignment (${op.name || op.id})`,
      onWall,
      `Wall: ${op.wall}, Coords: (${op.x_m}m, ${op.y_m}m, ${op.z_m}m)`
    );
  });

  return {
    valid: errors.length === 0,
    checks,
    errors,
    warnings
  };
}

// Direct CLI Execution
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  console.log('='.repeat(70));
  console.log('PILOT ZONE TWO-LAYER ENGINEERING & PHYSICAL CONSISTENCY VALIDATOR');
  console.log('='.repeat(70));

  const schema = JSON.parse(fs.readFileSync(SCHEMA_PATH, 'utf-8'));
  const data = JSON.parse(fs.readFileSync(DATA_PATH, 'utf-8'));

  const result = validatePilotZone(data, schema);

  result.checks.forEach((c) => {
    const symbol = c.passed ? '✓ PASS' : '✗ FAIL';
    console.log(`[${symbol}] ${c.name}`);
    console.log(`       └─ ${c.detail}`);
  });

  if (result.warnings.length > 0) {
    console.log('-'.repeat(70));
    console.log('WARNINGS:');
    result.warnings.forEach((w) => console.log(`  ⚠ ${w}`));
  }

  console.log('='.repeat(70));
  if (result.valid) {
    console.log(`SUCCESS: All ${result.checks.length} engineering and schema checks PASSED.`);
    console.log('Right-handed Three.js alignment verified (+X East, +Y Up, +Z South).');
    process.exit(0);
  } else {
    console.error(`FAILED: Found ${result.errors.length} validation errors.`);
    result.errors.forEach((err) => console.error(err));
    process.exit(1);
  }
}