import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  calculateDischargeVelocity,
  calculateThrowDistance,
  getAirflowConeGeometry,
  TERMINAL_VELOCITY_MS
} from './airflowThrow.js';

describe('Analytical Airflow Throw & Jet Decay Calculations', () => {
  test('Calculates discharge velocity v0 correctly for Pedestal Fan (4800 CFM, 0.8m dia)', () => {
    // 4800 CFM = 2.2653 m³/s
    // Area = pi * 0.4² = 0.50265 m²
    // v0 = 2.2653 / 0.50265 ≈ 4.507 m/s
    const v0 = calculateDischargeVelocity(4800, 0.8);
    assert.ok(v0 > 4.45 && v0 < 4.55, `v0 was ${v0}, expected ~4.51 m/s`);
  });

  test('Calculates discharge velocity v0 correctly for Wall Exhaust Fan (8500 CFM, 1.2m dia)', () => {
    // 8500 CFM = 4.0115 m³/s
    // Area = pi * 0.6² = 1.13097 m²
    // v0 = 4.0115 / 1.13097 ≈ 3.547 m/s
    const v0 = calculateDischargeVelocity(8500, 1.2);
    assert.ok(v0 > 3.50 && v0 < 3.60, `v0 was ${v0}, expected ~3.55 m/s`);
  });

  test('Calculates analytical throw distance x_throw to terminal velocity 0.5 m/s', () => {
    // x_throw = (v0 * K * d0) / 0.5
    // With K = 5.5, d0 = 0.8, v0 ≈ 4.507:
    // x_throw ≈ (4.507 * 5.5 * 0.8) / 0.5 = 39.66 m
    const throwDist = calculateThrowDistance(4800, 0.8, TERMINAL_VELOCITY_MS);
    assert.ok(throwDist > 38.0 && throwDist < 42.0, `Throw was ${throwDist}, expected ~39.7 m`);
  });

  test('Produces clamped visual cone parameters with strict evidence badge', () => {
    const fan = {
      id: 'fan_pedestal_02',
      type: 'pedestal_man_cooler',
      rated_airflow_cfm: 4800,
      diameter_m: 0.8
    };

    const cone = getAirflowConeGeometry(fan);
    assert.ok(cone);
    assert.equal(cone.evidenceBadge, '[Calculated: Geometric Jet Throw Cone (ASHRAE Free Jet) - Not CFD]');
    assert.ok(cone.visualThrowLength <= 14.0 && cone.visualThrowLength >= 3.0);
    assert.ok(cone.finalRadius > cone.initialRadius);
  });
});

