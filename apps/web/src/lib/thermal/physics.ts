// Weather, psychrometrics and heat-stress estimates used by the pilot simulation.
// Everything here is a standard engineering approximation; see the notes inline.

const P_ATM = 101325;

/** Outdoor dry-bulb at a clock hour: min ~05:00, max ~15:00, smooth piecewise cosine. */
export function outdoorTemp(hour: number, tMin: number, tMax: number): number {
  const h = ((hour % 24) + 24) % 24;
  const amp = tMax - tMin;
  if (h >= 5 && h <= 15) {
    // rising: 05 -> 15
    return tMin + amp * 0.5 * (1 - Math.cos((Math.PI * (h - 5)) / 10));
  }
  // falling: 15 -> 29 (05 next day)
  const s = h > 15 ? h - 15 : h + 9;
  return tMin + amp * 0.5 * (1 + Math.cos((Math.PI * s) / 14));
}

/** Convective roof heat gain into the top air layer, W/m² (sun-driven, zero at night). */
export function roofGain(hour: number, peak: number): number {
  const h = ((hour % 24) + 24) % 24;
  const s = Math.sin((Math.PI * (h - 6.5)) / 12.5);
  return s > 0 ? peak * s : 0;
}

type Climate = { tMin: number; roofPeakWm2: number; hourly?: { T: number[]; SW?: number[] } };
const lerp24 = (a: number[], hour: number) => {
  const h = ((hour % 24) + 24) % 24, i = Math.floor(h), f = h - i;
  return a[i] * (1 - f) + a[(i + 1) % 24] * f;
};
/** Outdoor dry-bulb: real hourly weather when the zone has it, else the design-day curve. */
export function outdoorAt(c: Climate, hour: number, tMax: number): number {
  return c.hourly ? lerp24(c.hourly.T, hour) : outdoorTemp(hour, c.tMin, tMax);
}
/** Roof gain: scaled by measured global horizontal irradiance when available (900 W/m² ≙ peak). */
export function roofAt(c: Climate, hour: number): number {
  return c.hourly?.SW ? (c.roofPeakWm2 * Math.max(0, lerp24(c.hourly.SW, hour))) / 900 : roofGain(hour, c.roofPeakWm2);
}

/** Saturation vapour pressure, Pa (Magnus–Alduchov). */
export function psat(T: number): number {
  return 610.94 * Math.exp((17.625 * T) / (T + 243.04));
}

/** Relative humidity, % from dry-bulb and humidity ratio (g/kg). */
export function rhFromW(T: number, wGkg: number): number {
  const w = wGkg / 1000;
  const pv = (w * P_ATM) / (0.622 + w);
  return Math.min(100, (100 * pv) / psat(T));
}

/** Psychrometric wet-bulb, °C — Stull (2011) empirical fit, valid 5–99% RH, −20..50 °C. */
export function wetBulb(T: number, RH: number): number {
  return (
    T * Math.atan(0.151977 * Math.sqrt(RH + 8.313659)) +
    Math.atan(T + RH) -
    Math.atan(RH - 1.676331) +
    0.00391838 * Math.pow(RH, 1.5) * Math.atan(0.023101 * RH) -
    4.686035
  );
}

/**
 * Globe-temperature rise above air for a 150 mm black globe, K.
 * irradiance: absorbed radiant flux density on the globe's projected area, W/m².
 * Heat balance: 0.95·E·πr² = (h_r + h_c)·ΔT·4πr²  ->  ΔT = 0.95·E / (4·(h_r + h_c)).
 * h_c for a 0.15 m sphere ≈ 6.3·v^0.6 / D^0.4; h_r ≈ 6 W/m²K near room temperature.
 */
export function globeRise(irradiance: number, airSpeed: number): number {
  const v = Math.max(0.1, airSpeed);
  const hc = (6.3 * Math.pow(v, 0.6)) / Math.pow(0.15, 0.4);
  return (0.95 * irradiance) / (4 * (6 + hc));
}

/**
 * Indoor WBGT estimate = 0.7·Tnwb + 0.3·Tg (ISO 7243, no solar load).
 * Natural wet-bulb ≈ psychrometric wet-bulb + a small radiant/low-wind term.
 * This is an ESTIMATE for screening; a WBGT meter is the reference on site.
 */
export function wbgtEstimate(T: number, RH: number, tg: number, airSpeed: number): number {
  const twb = wetBulb(T, RH);
  const still = airSpeed < 1 ? 1 - airSpeed : 0;
  const tnwb = twb + 0.1 * (tg - T) * still;
  return 0.7 * tnwb + 0.3 * tg;
}

/** ACGIH-style WBGT action limits (acclimatised, 75–100% work), °C. */
export const WBGT_LIMIT = { moderate: 28, heavy: 26 } as const;
