/** Time unit conversion constants (milliseconds and minutes). */
export const MINUTE_MS = 60_000;
export const HOUR_MS = 3_600_000;
export const DAY_MS = 86_400_000;
export const MINUTES_PER_DAY = 1_440;

/** Exposure candidate scanning and improvement filter thresholds. */
export const CANDIDATE_STEP_MIN = 30;
export const MIN_REL_IMPROVEMENT = 0.15;
export const MIN_TWA_IMPROVEMENT_UG_M3 = 5;

/** Conservative modeled US AQI caution thresholds (distinct from CPCB NAQI). */
export const US_AQI_GENERAL_CAUTION = 101;
export const US_AQI_EXTRA_CAUTION = 50;

/** Household numeric input validation bounds shared between UI and API schemas. */
export const INPUT_LIMITS = {
  distanceKm: { min: 0.5, max: 200, step: 0.5 },
  carPassengers: { min: 1, max: 6, step: 1 },
  walkDurationMin: { min: 15, max: 180, step: 15 },
} as const;
