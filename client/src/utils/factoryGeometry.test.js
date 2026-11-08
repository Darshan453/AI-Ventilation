import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  getEquipmentCenter,
  getOpeningBounds,
  getFanTransform,
  getSensorPosition,
  getWorkstationPosition,
  isEnvelopeInBounds
} from './coordinateTransforms.js';

import {
  generateWallSegments,
  generateStructuralColumns,
  generateRoofTrusses,
  WALL_THICKNESS
} from './factoryGeometry.js';

describe('Factory Coordinate Transforms & Spatial Helpers', () => {
  const dimensions = { length_m: 24.0, width_m: 14.0, height_m: 6.5, volume_m3: 2184.0 };

  test('Computes equipment center accurately from corner anchor', () => {
    // Heat Treatment Tempering Furnace: corner (16.5, 0, 3.5), size: 4.2 x 2.8 (H) x 3.0 (W)
    const furnace = {
      id: 'machine_furnace_01',
      x_m: 16.5,
      y_m: 0.0,
      z_m: 3.5,
      length_m: 4.2,
      height_m: 2.8,
      width_m: 3.0
    };

    const center = getEquipmentCenter(furnace);
    assert.deepEqual(center, [16.5 + 2.1, 0 + 1.4, 3.5 + 1.5]);
    assert.equal(center[0], 18.6);
    assert.equal(center[1], 1.4);
    assert.equal(center[2], 5.0);
  });

  test('Computes opening bounds and confirms physical alignment on walls', () => {
    // North exhaust damper: (18.0, 4.8, 0.0), width 2.5, height 1.5
    const northOp = {
      wall: 'north',
      x_m: 18.0,
      y_m: 4.8,
      z_m: 0.0,
      width_m: 2.5,
      height_m: 1.5
    };
    const bounds = getOpeningBounds(northOp, dimensions);
    assert.equal(bounds.wall, 'north');
    assert.equal(bounds.uMin, 18.0 - 1.25);
    assert.equal(bounds.uMax, 18.0 + 1.25);
    assert.equal(bounds.yMin, 4.8 - 0.75);
    assert.equal(bounds.yMax, 4.8 + 0.75);
    assert.deepEqual(bounds.center, [18.0, 4.8, 0.0]);

    // West personnel door: (0.0, 0.0, 7.0), width 1.2, height 2.2
    const westDoor = {
      wall: 'west',
      x_m: 0.0,
      y_m: 0.0,
      z_m: 7.0,
      width_m: 1.2,
      height_m: 2.2
    };
    const doorBounds = getOpeningBounds(westDoor, dimensions);
    assert.equal(doorBounds.wall, 'west');
    assert.equal(doorBounds.uMin, 7.0 - 0.6);
    assert.equal(doorBounds.uMax, 7.0 + 0.6);
    assert.equal(doorBounds.yMin, 0.0);
    assert.equal(doorBounds.yMax, 2.2);
    assert.deepEqual(doorBounds.center, [0.0, 1.1, 7.0]);
  });

  test('Computes fan orientation transforms in radians', () => {
    const fan = {
      x_m: 10.5,
      y_m: 0.0,
      z_m: 9.5,
      rotation_deg_y: 45.0,
      tilt_deg_x: -10.0,
      rated_airflow_cfm: 4800
    };
    const transform = getFanTransform(fan);
    assert.deepEqual(transform.position, [10.5, 0.0, 9.5]);
    assert.ok(Math.abs(transform.rotation[1] - (45 * Math.PI / 180)) < 1e-6);
    assert.ok(Math.abs(transform.rotation[0] - (-10 * Math.PI / 180)) < 1e-6);
    assert.ok(transform.airflowM3s > 2.26 && transform.airflowM3s < 2.27);
  });

  test('Validates envelope containment for equipment', () => {
    assert.ok(isEnvelopeInBounds([0, 0, 0], [24, 6.5, 14], dimensions));
    assert.ok(isEnvelopeInBounds([16.5, 0, 3.5], [20.7, 2.8, 6.5], dimensions));
    assert.equal(isEnvelopeInBounds([25, 0, 0], [27, 2, 2], dimensions), false);
  });
});

describe('Factory Geometry & Physical Opening Segmentation', () => {
  const dimensions = { length_m: 24.0, width_m: 14.0, height_m: 6.5 };

  test('Generates wall segments leaving an exact physical gap for north exhaust louver', () => {
    const northOp = {
      id: 'exhaust_louver_north',
      wall: 'north',
      x_m: 18.0,
      y_m: 4.8,
      z_m: 0.0,
      width_m: 2.5,
      height_m: 1.5
    };

    const segments = generateWallSegments('north', dimensions, [northOp], false);
    // Should generate: pre-segment, sill, lintel, post-segment (total 4 blocks)
    assert.equal(segments.length, 4);

    const pre = segments.find(s => s.id.includes('pre'));
    const sill = segments.find(s => s.id.includes('sill'));
    const lintel = segments.find(s => s.id.includes('lintel'));
    const post = segments.find(s => s.id.includes('post'));

    assert.ok(pre, 'Pre segment must exist');
    assert.ok(sill, 'Sill segment must exist');
    assert.ok(lintel, 'Lintel segment must exist');
    assert.ok(post, 'Post segment must exist');

    // Check pre segment covers 0 to 16.75
    assert.equal(pre.uRange[0], 0);
    assert.equal(pre.uRange[1], 16.75);
    assert.equal(pre.size[1], 6.5); // full height

    // Check sill segment covers [16.75, 19.25] from y=0 to y=4.05
    assert.equal(sill.uRange[0], 16.75);
    assert.equal(sill.uRange[1], 19.25);
    assert.equal(sill.yRange[0], 0);
    assert.equal(sill.yRange[1], 4.05);

    // Check lintel segment covers [16.75, 19.25] from y=5.55 to y=6.5
    assert.equal(lintel.uRange[0], 16.75);
    assert.equal(lintel.uRange[1], 19.25);
    assert.equal(lintel.yRange[0], 5.55);
    assert.equal(lintel.yRange[1], 6.5);

    // Check post segment covers 19.25 to 24.0
    assert.equal(post.uRange[0], 19.25);
    assert.equal(post.uRange[1], 24.0);
    assert.equal(post.size[1], 6.5); // full height

    // Physical verification: Sum of segment areas must equal (Total Wall Area - Opening Area)
    const totalWallArea = 24.0 * 6.5; // 156 m²
    const openingArea = 2.5 * 1.5;    // 3.75 m²
    const expectedSolidArea = totalWallArea - openingArea; // 152.25 m²

    let computedSolidArea = 0;
    segments.forEach(s => {
      computedSolidArea += (s.uRange[1] - s.uRange[0]) * (s.yRange[1] - s.yRange[0]);
    });

    assert.ok(Math.abs(computedSolidArea - expectedSolidArea) < 1e-6,
      `Solid area ${computedSolidArea} must equal expected ${expectedSolidArea}`);
  });

  test('Generates west wall with floor-mounted door (no sill segment)', () => {
    const westDoor = {
      id: 'personnel_door_west',
      wall: 'west',
      x_m: 0.0,
      y_m: 0.0,
      z_m: 7.0,
      width_m: 1.2,
      height_m: 2.2
    };

    const segments = generateWallSegments('west', dimensions, [westDoor], false);
    // Door touches floor, so only pre, lintel, post (3 segments, no sill)
    assert.equal(segments.length, 3);

    const sill = segments.find(s => s.id.includes('sill'));
    assert.equal(sill, undefined, 'Floor door must not have a sill segment');

    const totalWallArea = 14.0 * 6.5; // 91 m²
    const doorArea = 1.2 * 2.2;       // 2.64 m²
    const expectedSolidArea = totalWallArea - doorArea; // 88.36 m²

    let computedSolidArea = 0;
    segments.forEach(s => {
      computedSolidArea += (s.uRange[1] - s.uRange[0]) * (s.yRange[1] - s.yRange[0]);
    });

    assert.ok(Math.abs(computedSolidArea - expectedSolidArea) < 1e-6,
      `Solid area ${computedSolidArea} must equal expected ${expectedSolidArea}`);
  });

  test('Generates perimeter columns and roof trusses', () => {
    const columns = generateStructuralColumns(dimensions, 6.0);
    // At x = 0, 6, 12, 18, 24 for both north and south walls -> 5 * 2 = 10 columns
    assert.equal(columns.length, 10);

    const trusses = generateRoofTrusses(dimensions, 6.0);
    // At x = 0, 6, 12, 18, 24 -> 5 trusses
    assert.equal(trusses.length, 5);
  });
});

