import { test, describe } from 'node:test';
import assert from 'node:assert';
import fs from 'fs';
import { validatePilotZone, SCHEMA_PATH, DATA_PATH } from './validate-pilot-zone.js';

const schema = JSON.parse(fs.readFileSync(SCHEMA_PATH, 'utf-8'));
const validData = JSON.parse(fs.readFileSync(DATA_PATH, 'utf-8'));

describe('Pilot Zone Two-Layer Validator Suite (Positive & Negative Cases)', () => {
  // 1. Positive Test
  test('Valid baseline sample-pilot-zone.json passes all checks', () => {
    const result = validatePilotZone(validData, schema);
    assert.strictEqual(result.valid, true, `Validation should pass, but failed with: ${result.errors.join('; ')}`);
    assert.strictEqual(result.errors.length, 0);
    assert(result.checks.length >= 26, 'Should perform at least 26 checks');
  });

  // 2. Negative Test: Wrong Room Volume
  test('Rejects when room volume does not match L × W × H', () => {
    const brokenData = JSON.parse(JSON.stringify(validData));
    brokenData.dimensions.volume_m3 = 1500.0; // Expected: 24 * 14 * 6.5 = 2184 m³

    const result = validatePilotZone(brokenData, schema);
    assert.strictEqual(result.valid, false, 'Should fail volume consistency check');
    assert(
      result.errors.some((e) => e.includes('Volumetric Consistency')),
      `Expected volumetric error, got: ${result.errors.join('; ')}`
    );
  });

  // 3. Negative Test: Fan Placed Outside Room Bounds
  test('Rejects when fan is placed outside physical zone envelope', () => {
    const brokenData = JSON.parse(JSON.stringify(validData));
    brokenData.fans[0].x_m = 35.0; // Room length is 24m!

    const result = validatePilotZone(brokenData, schema);
    assert.strictEqual(result.valid, false, 'Should fail spatial bounds check');
    assert(
      result.errors.some((e) => e.includes('Fan Spatial Bounds')),
      `Expected bounds error, got: ${result.errors.join('; ')}`
    );
  });

  // 4. Negative Test: Duplicate Sensor ID
  test('Rejects when duplicate sensor IDs exist', () => {
    const brokenData = JSON.parse(JSON.stringify(validData));
    brokenData.sensors[1].id = brokenData.sensors[0].id; // Duplicate 'sensor_th_01'

    const result = validatePilotZone(brokenData, schema);
    assert.strictEqual(result.valid, false, 'Should fail sensor uniqueness check');
    assert(
      result.errors.some((e) => e.includes('Sensor ID Uniqueness')),
      `Expected uniqueness error, got: ${result.errors.join('; ')}`
    );
  });

  // 5. Negative Test: Left-Handed Coordinate System (+Z labeled North)
  test('Rejects left-handed coordinate systems where +Z is labeled North', () => {
    const brokenData = JSON.parse(JSON.stringify(validData));
    brokenData.coordinate_system.axes.z = 'Zone Width along North axis'; // Left-handed mistake!

    const result = validatePilotZone(brokenData, schema);
    assert.strictEqual(result.valid, false, 'Should fail handedness check');
    assert(
      result.errors.some((e) => e.includes('Coordinate Handedness')),
      `Expected handedness error, got: ${result.errors.join('; ')}`
    );
  });

  // 6. Negative Test: Missing or Zero Sensible Heat on Machine
  test('Rejects equipment missing sensible heat dissipation in kW', () => {
    const brokenData = JSON.parse(JSON.stringify(validData));
    brokenData.equipment[0].sensible_heat_emission_kw = 0; // Invalid heat power

    const result = validatePilotZone(brokenData, schema);
    assert.strictEqual(result.valid, false, 'Should fail thermodynamics check');
    assert(
      result.errors.some((e) => e.includes('Equipment Thermodynamics')),
      `Expected thermodynamics error, got: ${result.errors.join('; ')}`
    );
  });

  // 7. Negative Test: Invalid Evidence Type
  test('Rejects unapproved evidence classification', () => {
    const brokenData = JSON.parse(JSON.stringify(validData));
    brokenData.evidence_type = 'Unverified AI Guess'; // Not in allowed list

    const result = validatePilotZone(brokenData, schema);
    assert.strictEqual(result.valid, false, 'Should fail evidence type check');
    assert(
      result.errors.some((e) => e.includes('Evidence Classification')),
      `Expected evidence classification error, got: ${result.errors.join('; ')}`
    );
  });

  // 8. Negative Test: Fan Missing CFM Flow Rating
  test('Rejects fan with missing or negative CFM flow rate', () => {
    const brokenData = JSON.parse(JSON.stringify(validData));
    brokenData.fans[0].rated_airflow_cfm = -100;

    const result = validatePilotZone(brokenData, schema);
    assert.strictEqual(result.valid, false, 'Should fail CFM check');
    assert(
      result.errors.some((e) => e.includes('Fan Rated CFM Present')),
      `Expected CFM error, got: ${result.errors.join('; ')}`
    );
  });
});
