/**
 * Engineering constants and unit conversions for client-side calculations.
 * Strict adherence to project specifications:
 * 1 CFM = 0.00047194745 m³/s
 */
export const CFM_TO_M3S = 0.00047194745;
export const M3S_TO_CFM = 1 / CFM_TO_M3S;

/**
 * Converts CFM (ft³/min) to m³/s.
 * @param {number} cfm - Volumetric airflow rate in CFM
 * @returns {number} Airflow rate in m³/s
 */
export function cfmToM3s(cfm) {
  if (typeof cfm !== 'number' || isNaN(cfm)) return 0;
  return cfm * CFM_TO_M3S;
}

/**
 * Converts m³/s to CFM.
 * @param {number} m3s - Volumetric airflow rate in m³/s
 * @returns {number} Airflow rate in CFM
 */
export function m3sToCfm(m3s) {
  if (typeof m3s !== 'number' || isNaN(m3s)) return 0;
  return m3s * M3S_TO_CFM;
}

/**
 * Coordinate system definition
 */
export const COORDINATE_CONVENTION = {
  system: 'Right-handed Cartesian',
  origin: 'North-West floor corner at ground level (0, 0, 0)',
  axes: {
    X: '+X = East (Length axis, 0 to 24m)',
    Y: '+Y = Up (Elevation / Height axis, 0 to 6.5m)',
    Z: '+Z = South (Width axis, 0 to 14m)',
  },
  units: 'meters',
};

