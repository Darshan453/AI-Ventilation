import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateActivePowerKw,
  calculateShiftEnergyKwh,
  isPointInFanAirflow,
  computeScenarioDiff,
  SHIFT_HOURS
} from './scenarioDiff.js';

describe('Scenario Diff & Engineering Delta Calculations', () => {
  const sampleFans = [
    {
      id: 'fan-1',
      name: 'Pedestal Fan A',
      status: 'running',
      rated_power_kw: 0.35,
      rated_airflow_cfm: 4800,
      diameter_m: 0.8,
      x_m: 8.0,
      y_m: 1.6,
      z_m: 4.5,
      rotation_deg_y: 45,
      tilt_deg_x: -10
    },
    {
      id: 'fan-2',
      name: 'Wall Exhaust Fan 1',
      status: 'running',
      rated_power_kw: 1.5,
      rated_airflow_cfm: 8500,
      diameter_m: 1.2,
      x_m: 18.0,
      y_m: 4.5,
      z_m: 0.0,
      rotation_deg_y: 0,
      tilt_deg_x: 0
    },
    {
      id: 'fan-3',
      name: 'Spare Pedestal Fan',
      status: 'off',
      rated_power_kw: 0.35,
      rated_airflow_cfm: 4800,
      diameter_m: 0.8,
      x_m: 4.0,
      y_m: 1.6,
      z_m: 10.0,
      rotation_deg_y: 0,
      tilt_deg_x: 0
    }
  ];

  it('Calculates active power in kW accurately from running fans only', () => {
    const power = calculateActivePowerKw(sampleFans);
    // fan-1 (0.35) + fan-2 (1.5) = 1.85 kW. fan-3 is off.
    assert.strictEqual(power, 1.85);
  });

  it('Calculates 8-hour shift energy consumption in kWh', () => {
    const power = 1.85;
    const energy = calculateShiftEnergyKwh(power);
    assert.strictEqual(energy, 1.85 * SHIFT_HOURS);
    assert.strictEqual(energy, 14.8);
  });

  it('Detects whether a workstation point is inside the fan airflow cone', () => {
    // Fan is at [8.0, 4.5], pointing towards yaw = 0 (+Z South)
    const fanSouth = {
      ...sampleFans[0],
      rotation_deg_y: 0, // Points +Z (South)
      x_m: 8.0,
      z_m: 4.5
    };

    // Point directly in front of the fan (South, +Z) at 3 meters distance
    const pointInFront = [8.0, 7.5];
    assert.strictEqual(isPointInFanAirflow(pointInFront, fanSouth), true);

    // Point far away (> 45m) beyond theoretical throw reach (~39.6m)
    const pointBeyondTheoretical = [8.0, 50.0];
    assert.strictEqual(isPointInFanAirflow(pointBeyondTheoretical, fanSouth), false);

    // Point outside room boundary when dimensions are passed (South wall at z=14m)
    const roomDims = { length_m: 24, width_m: 14, height_m: 6.5 };
    const pointOutsideRoom = [8.0, 20.0];
    assert.strictEqual(isPointInFanAirflow(pointOutsideRoom, fanSouth, roomDims), false);

    // Point behind the fan (North, -Z)
    const pointBehind = [8.0, 2.0];
    assert.strictEqual(isPointInFanAirflow(pointBehind, fanSouth), false);

    // Turned off fan covers nothing
    const turnedOffFan = { ...fanSouth, status: 'off' };
    assert.strictEqual(isPointInFanAirflow(pointInFront, turnedOffFan), false);
  });

  it('Computes comprehensive delta between baseline and proposed scenario', () => {
    const baseline = {
      fans: sampleFans,
      worker_stations: [
        { id: 'ws-1', name: 'Assembly Bench 1', x_m: 8.0, z_m: 7.5, shift_occupancy: 'continuous' },
        { id: 'ws-2', name: 'Packing Table', x_m: 2.0, z_m: 10.0, shift_occupancy: 'intermittent' }
      ]
    };

    // Proposed scenario: Turn off wall fan, move pedestal fan
    const scenario = {
      fans: [
        {
          ...sampleFans[0],
          x_m: 8.5, // Moved by 0.5m
          rotation_deg_y: 30 // Rotated by -15 deg
        },
        {
          ...sampleFans[1],
          status: 'off' // Turned off
        },
        sampleFans[2]
      ],
      worker_stations: baseline.worker_stations
    };

    const diff = computeScenarioDiff(baseline, scenario);

    assert.ok(diff);
    // Baseline power: 1.85 kW. Scenario power: 0.35 kW (since wall fan turned off)
    assert.strictEqual(diff.basePowerKw, 1.85);
    assert.strictEqual(diff.scenPowerKw, 0.35);
    assert.strictEqual(diff.deltaPowerKw, -1.5);

    // Energy: 14.8 kWh vs 2.8 kWh -> delta -12.0 kWh
    assert.strictEqual(diff.deltaEnergyKwh, -12.0);

    // Fan diff check
    const fan1Diff = diff.fanDiffs.find((f) => f.id === 'fan-1');
    assert.strictEqual(fan1Diff.type, 'modified');
    assert.strictEqual(fan1Diff.isMoved, true);
    assert.strictEqual(fan1Diff.distMovedM, 0.5);

    const fan2Diff = diff.fanDiffs.find((f) => f.id === 'fan-2');
    assert.strictEqual(fan2Diff.type, 'modified');
    assert.strictEqual(fan2Diff.isStatusChanged, true);
    assert.strictEqual(fan2Diff.scenStatus, 'off');

    // Strict evidence badge check
    assert.strictEqual(diff.evidenceBadge, '[Calculated: Fan Geometry & Rated Motor Power Diff - Not CFD]');
  });
});
