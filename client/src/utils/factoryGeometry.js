/**
 * Procedural Factory Geometry Calculations
 * 
 * Generates exact physical 3D geometry from dimensioned JSON specifications:
 * - Walls with actual physical gaps/openings for louvers, exhaust dampers, and doors.
 * - Structural columns and roof trusses.
 * - Epoxy/concrete floor footprint with 1-meter grid alignment.
 */

import { getOpeningBounds } from './coordinateTransforms.js';

export const WALL_THICKNESS = 0.2; // 200mm industrial precast/clad wall

/**
 * Generates solid rectangular wall segments that leave physical openings for doors and louvers.
 * 
 * @param {'north' | 'south' | 'east' | 'west'} wallId - Wall identifier
 * @param {Object} dimensions - Factory dimensions { length_m, width_m, height_m }
 * @param {Array} openings - Array of opening objects from JSON
 * @param {boolean} isCutaway - Whether this wall should be truncated in cutaway mode
 * @returns {Array<Object>} Array of solid block geometries { position: [x,y,z], size: [dx,dy,dz], id: string }
 */
export function generateWallSegments(wallId, dimensions, openings = [], isCutaway = false) {
  const { length_m: L = 24, width_m: W = 14, height_m: H = 6.5 } = dimensions || {};
  const T = WALL_THICKNESS;

  const isNorthSouth = wallId === 'north' || wallId === 'south';
  const wallSpan = isNorthSouth ? L : W;
  const wallHeight = isCutaway ? Math.min(H, 1.0) : H;

  // Filter openings that belong to this wall
  const wallOpenings = openings
    .filter((op) => op.wall === wallId)
    .map((op) => getOpeningBounds(op, dimensions))
    .filter(Boolean)
    // Sort openings by horizontal start coordinate
    .sort((a, b) => a.uMin - b.uMin);

  // If in cutaway mode with reduced height, render a clean low knee-wall
  if (isCutaway) {
    const segments = [];
    if (isNorthSouth) {
      const zPos = wallId === 'north' ? 0 : W;
      segments.push({
        id: `${wallId}_wall_knee`,
        position: [L / 2, wallHeight / 2, zPos],
        size: [L, wallHeight, T],
        wallId
      });
    } else {
      const xPos = wallId === 'west' ? 0 : L;
      segments.push({
        id: `${wallId}_wall_knee`,
        position: [xPos, wallHeight / 2, W / 2],
        size: [T, wallHeight, W],
        wallId
      });
    }
    return segments;
  }

  // Full height wall with physical opening gaps
  const segments = [];
  let currentU = 0;

  wallOpenings.forEach((op, index) => {
    const { uMin, uMax, yMin, yMax } = op;

    // 1. Solid segment before this opening
    if (uMin > currentU + 0.01) {
      const segWidth = uMin - currentU;
      const uCenter = currentU + segWidth / 2;
      segments.push(createSegmentDef(wallId, currentU, uMin, 0, H, uCenter, H / 2, segWidth, H, T, L, W, `${wallId}_seg_pre_${index}`));
    }

    // 2. Sill segment (below opening) if yMin > 0 (e.g. elevated louvers)
    if (yMin > 0.01) {
      const segWidth = uMax - uMin;
      const uCenter = (uMin + uMax) / 2;
      const segHeight = yMin;
      const yCenter = yMin / 2;
      segments.push(createSegmentDef(wallId, uMin, uMax, 0, yMin, uCenter, yCenter, segWidth, segHeight, T, L, W, `${wallId}_sill_${index}`));
    }

    // 3. Physical Gap: The space [uMin..uMax] × [yMin..yMax] is intentionally left EMPTY!

    // 4. Lintel segment (above opening) if yMax < H
    if (yMax < H - 0.01) {
      const segWidth = uMax - uMin;
      const uCenter = (uMin + uMax) / 2;
      const segHeight = H - yMax;
      const yCenter = yMax + segHeight / 2;
      segments.push(createSegmentDef(wallId, uMin, uMax, yMax, H, uCenter, yCenter, segWidth, segHeight, T, L, W, `${wallId}_lintel_${index}`));
    }

    currentU = Math.max(currentU, uMax);
  });

  // 5. Solid segment after the last opening to the end of the wall
  if (currentU < wallSpan - 0.01) {
    const segWidth = wallSpan - currentU;
    const uCenter = currentU + segWidth / 2;
    segments.push(createSegmentDef(wallId, currentU, wallSpan, 0, H, uCenter, H / 2, segWidth, H, T, L, W, `${wallId}_seg_post_end`));
  }

  return segments;
}

/**
 * Helper to build 3D position and size for a wall segment based on its wall orientation
 */
function createSegmentDef(wallId, uMin, uMax, yMin, yMax, uCenter, yCenter, segWidth, segHeight, T, L, W, id) {
  if (wallId === 'north') {
    return {
      id,
      wallId,
      position: [uCenter, yCenter, 0],
      size: [segWidth, segHeight, T],
      uRange: [uMin, uMax],
      yRange: [yMin, yMax]
    };
  } else if (wallId === 'south') {
    return {
      id,
      wallId,
      position: [uCenter, yCenter, W],
      size: [segWidth, segHeight, T],
      uRange: [uMin, uMax],
      yRange: [yMin, yMax]
    };
  } else if (wallId === 'west') {
    return {
      id,
      wallId,
      position: [0, yCenter, uCenter],
      size: [T, segHeight, segWidth],
      uRange: [uMin, uMax],
      yRange: [yMin, yMax]
    };
  } else { // east
    return {
      id,
      wallId,
      position: [L, yCenter, uCenter],
      size: [T, segHeight, segWidth],
      uRange: [uMin, uMax],
      yRange: [yMin, yMax]
    };
  }
}

/**
 * Generates structural columns along perimeter at regular spacing
 * 
 * @param {Object} dimensions - { length_m, width_m, height_m }
 * @param {number} spacing - Column interval in metres (default: 6m)
 * @returns {Array<Object>} Column definitions
 */
export function generateStructuralColumns(dimensions, spacing = 6.0) {
  const { length_m: L = 24, width_m: W = 14, height_m: H = 6.5 } = dimensions || {};
  const columns = [];
  const colSize = 0.35; // 350mm structural square column

  // North wall columns (Z = 0)
  for (let x = 0; x <= L; x += spacing) {
    columns.push({
      id: `col_north_${x}`,
      position: [x, H / 2, 0],
      size: [colSize, H, colSize]
    });
  }

  // South wall columns (Z = W)
  for (let x = 0; x <= L; x += spacing) {
    columns.push({
      id: `col_south_${x}`,
      position: [x, H / 2, W],
      size: [colSize, H, colSize]
    });
  }

  return columns;
}

/**
 * Generates structural roof trusses spanning Z axis across clear height Y = H
 * 
 * @param {Object} dimensions - { length_m, width_m, height_m }
 * @param {number} spacing - Truss interval in metres (default: 6m)
 * @returns {Array<Object>} Truss beam definitions
 */
export function generateRoofTrusses(dimensions, spacing = 6.0) {
  const { length_m: L = 24, width_m: W = 14, height_m: H = 6.5 } = dimensions || {};
  const trusses = [];
  const beamThickness = 0.25;

  for (let x = 0; x <= L; x += spacing) {
    trusses.push({
      id: `truss_${x}`,
      position: [x, H - beamThickness / 2, W / 2],
      size: [beamThickness, beamThickness, W]
    });
  }

  return trusses;
}

