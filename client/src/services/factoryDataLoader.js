/**
 * Factory Data Loading and Ingestion Service
 * 
 * Provides a clean abstraction for loading, validating, and normalizing
 * engineering factory JSON models.
 * 
 * Keeps the root JSON schema as the single source of truth.
 * Allows switching or uploading new factory JSONs dynamically without hardcoded values.
 */

import defaultZoneData from '../data/sample-pilot-zone.json';
import { CFM_TO_M3S } from '../utils/engineering.js';

/**
 * Validates and normalizes factory zone engineering data
 * 
 * @param {Object} rawData - Parsed JSON object
 * @returns {{ valid: boolean, errors: string[], data: Object | null }}
 */
export function validateAndNormalizeFactoryData(rawData) {
  const errors = [];

  if (!rawData || typeof rawData !== 'object') {
    return { valid: false, errors: ['Invalid JSON: payload must be a non-null object'], data: null };
  }

  // 1. Mandatory metadata
  if (!rawData.zone_id) errors.push('Missing required field: zone_id');
  if (!rawData.name) errors.push('Missing required field: name');

  // 2. Physical dimensions
  const dims = rawData.dimensions;
  if (!dims || typeof dims !== 'object') {
    errors.push('Missing required object: dimensions');
  } else {
    if (typeof dims.length_m !== 'number' || dims.length_m <= 0) errors.push('dimensions.length_m must be a positive number');
    if (typeof dims.width_m !== 'number' || dims.width_m <= 0) errors.push('dimensions.width_m must be a positive number');
    if (typeof dims.height_m !== 'number' || dims.height_m <= 0) errors.push('dimensions.height_m must be a positive number');
    if (typeof dims.volume_m3 !== 'number' || dims.volume_m3 <= 0) errors.push('dimensions.volume_m3 must be a positive number');
  }

  // 3. Coordinate System
  const coord = rawData.coordinate_system;
  if (!coord || typeof coord !== 'object') {
    errors.push('Missing required object: coordinate_system');
  }

  if (errors.length > 0) {
    return { valid: false, errors, data: null };
  }

  // Normalize and enrich arrays with derived engineering metrics
  const normalized = {
    ...rawData,
    evidence_type: rawData.evidence_type || 'Illustrative/demo',
    dimensions: {
      length_m: dims.length_m,
      width_m: dims.width_m,
      height_m: dims.height_m,
      volume_m3: dims.volume_m3,
      floor_area_m2: dims.length_m * dims.width_m,
    },
    openings: (rawData.openings || []).map((op) => ({
      ...op,
      discharge_coefficient: op.discharge_coefficient ?? 0.6,
      effective_area_m2: op.effective_area_m2 ?? (op.width_m * op.height_m * 0.7),
    })),
    equipment: (rawData.equipment || []).map((eq) => ({
      ...eq,
      sensible_heat_emission_kw: eq.sensible_heat_emission_kw ?? 0,
      surface_temperature_c: eq.surface_temperature_c ?? 25,
    })),
    fans: (rawData.fans || []).map((fan) => {
      const cfm = fan.rated_airflow_cfm ?? 0;
      return {
        ...fan,
        rated_airflow_m3s: cfm * CFM_TO_M3S,
        rated_power_kw: fan.rated_power_kw ?? 0,
        status: fan.status ?? 'idle',
      };
    }),
    sensors: (rawData.sensors || []).map((s) => ({
      ...s,
      status: s.status ?? 'online',
    })),
    worker_stations: (rawData.worker_stations || []).map((ws) => ({
      ...ws,
      shift_occupancy: ws.shift_occupancy ?? 'continuous',
    })),
  };

  return { valid: true, errors: [], data: normalized };
}

/**
 * Loads the default baseline factory zone
 * @returns {Object} Normalized factory data
 */
export function loadDefaultFactory() {
  const result = validateAndNormalizeFactoryData(defaultZoneData);
  if (!result.valid) {
    throw new Error(`Failed to load default factory data: ${result.errors.join(', ')}`);
  }
  return result.data;
}

/**
 * Loads and validates a factory model from an uploaded JSON string or object
 * @param {string | Object} jsonInput
 * @returns {{ success: boolean, data: Object | null, errors: string[] }}
 */
export function loadFactoryFromJSON(jsonInput) {
  try {
    const raw = typeof jsonInput === 'string' ? JSON.parse(jsonInput) : jsonInput;
    const { valid, errors, data } = validateAndNormalizeFactoryData(raw);
    if (!valid) {
      return { success: false, data: null, errors };
    }
    return { success: true, data, errors: [] };
  } catch (err) {
    return { success: false, data: null, errors: [`JSON Parse Error: ${err.message}`] };
  }
}

