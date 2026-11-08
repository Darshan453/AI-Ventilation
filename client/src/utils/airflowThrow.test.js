import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  calculateDischargeVelocity,
  calculateThrowDistance,
  calculateBoundaryIntersection,
  getAirflowConeGeometry,
  TERMINAL_VELOCITY_MS
} from './airflowThrow.js';

describe('Analytical Airflow Throw & Jet Decay Calculations', () => {
  test('Calculates discharge velocity v0 correctly for Pedestal Fan (4800 CFM, 0.8m dia)', () => {
    const v0 = calculateDischargeVelocity(4800, 0.8);
    assert.ok(v0 > 4.45 && v0 < 4.55, `v0 was ${v0}, expected ~4.51 m/s`);
  });

  test('Calculates discharge velocity v0 correctly for Wall Exhaust Fan (8500 CFM, 1.2m dia)', () => {
    const v0 = calculateDischargeVelocity(8500, 1.2);
    assert.ok(v0 > 3.50 && v0 < 3.60, `v0 was ${v0}, expected ~3.55 m/s`);
  });

  test('Calculates analytical throw distance to terminal velocity 0.5 m/s', () => {
    const throwDist = calculateThrowDistance(4800, 0.8, TERMINAL_VELOCITY_MS);
    assert.ok(throwDist > 38.0 && throwDist < 42.0, `Throw was ${throwDist}, expected ~39.7 m`);
  });

  test('Calculates ray-box intersection with room boundaries', () => {
    const dimensions = { length_m: 24, height_m: 6.5, width_m: 14 };
    // Origin at (10, 1.6, 9), pointing South (+Z direction: [0, 0, 1])
    // South wall is at z = 14. Distance to wall: 14 - 9 = 5m
    const dist = calculateBoundaryIntersection([10, 1.6, 9], [0, 0, 1], dimensions);
    assert.equal(dist, 5.0);
  });

  test('Produces separate theoretical and boundary-clipped throw for circulation fan', () => {
    const fan = {
      id: 'fan_pedestal_02',
      type: 'pedestal_man_cooler',
      x_m: 10.5,
      y_m: 0.0,
      z_m: 9.5,
      rotation_deg_y: 45.0,
      tilt_deg_x: -10.0,
      rated_airflow_cfm: 4800,
      diameter_m: 0.8
    };

    const cone = getAirflowConeGeometry(fan, { length_m: 24, height_m: 6.5, width_m: 14 });
    assert.ok(cone);
    assert.equal(cone.isExhaust, false);
    assert.equal(cone.evidenceBadge, '[Calculated: Geometric Jet Throw Cone (ASHRAE Free Jet) - Not CFD]');
    assert.ok(cone.theoreticalThrowM > 38.0, 'Theoretical throw should be ~39.7m');
    assert.ok(cone.roomBoundaryClippedM < 24.0, 'Boundary-clipped throw must be within room');
    assert.ok(cone.isClippedByBoundary, 'Should be flagged as clipped by room envelope');
  });

  test('Produces inward capture envelope for wall exhaust fan', () => {
    const fan = {
      id: 'fan_exhaust_01',
      type: 'wall_exhaust',
      x_m: 18.0,
      y_m: 4.8,
      z_m: 0.1,
      rotation_deg_y: 0.0,
      tilt_deg_x: 0.0,
      rated_airflow_cfm: 8500,
      diameter_m: 1.2
    };

    const cone = getAirflowConeGeometry(fan, { length_m: 24, height_m: 6.5, width_m: 14 });
    assert.ok(cone);
    assert.equal(cone.isExhaust, true);
    assert.equal(cone.evidenceBadge, '[Calculated: Exhaust Inflow Capture Envelope (DallaValle Suction Model) - Not CFD]');
    assert.ok(cone.coneLengthM > 0);
  });
});
