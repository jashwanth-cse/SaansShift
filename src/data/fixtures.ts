import type {
  FixtureVariant,
  ForecastSnapshot,
  HouseholdInputs,
  HourlyPoint,
} from "@/domain/types";

/** Frozen weekday Delhi winter scenario timestamp: Friday 27 Nov 2026 at 07:00 IST. */
export const DELHI_FIXTURE_NOW_MS = Date.parse("2026-11-27T07:00:00+05:30");
/** Midnight IST start epoch matching the frozen Delhi benchmark scenario. */
export const DELHI_FIXTURE_DAY_START_MS = Date.parse("2026-11-27T00:00:00+05:30");

/** Baseline household routine configuration used for initial Demo mode and Reset plan. */
export const DEFAULT_HOUSEHOLD_INPUTS: HouseholdInputs = {
  cityId: "delhi",
  preference: "general",
  walkStartMin: 8 * 60, // 08:00 IST
  walkDurationMin: 30, // 08:00-08:30 IST
  walkWindowStartMin: 12 * 60, // 12:00 IST
  walkWindowEndMin: 15 * 60, // 15:00 IST
  pickupStartMin: 13 * 60 + 30, // 13:30 IST
  pickupDurationMin: 30, // 13:30-14:00 IST (fixed)
  oneWayKm: 8,
  busOneWayKm: null, // defaults to oneWayKm (8 km) with assumption labeled
  carPassengers: 1,
  availableModes: ["car", "bus"],
  hasVentedExhaust: true,
  hasAirCleaner: false,
  usesIncenseOrSmoke: false,
};

function buildHourlyWindow(
  pm25ByIstHour: Record<number, number | null>,
  usAqiByIstHour: Record<number, number | null>,
): HourlyPoint[] {
  const points: HourlyPoint[] = [];
  for (let hour = 0; hour < 24; hour++) {
    const timeMs = DELHI_FIXTURE_DAY_START_MS + hour * 3600_000;
    points.push({
      timeMs,
      pm25: hour in pm25ByIstHour ? pm25ByIstHour[hour]! : 140,
      usAqi: hour in usAqiByIstHour ? usAqiByIstHour[hour]! : 185,
    });
  }
  return points;
}

const ORACLE_PM25: Record<number, number> = {
  7: 172,
  8: 160, // 08:00-08:30 -> 160 * 0.5 = 80 ug*h/m3
  9: 145,
  10: 120,
  11: 98,
  12: 64, // 12:00-12:30 -> 64 * 0.5 = 32 ug*h/m3 (60% lower)
  13: 82,
  14: 90,
  15: 105,
  16: 125,
  17: 148,
  18: 168,
};

const ORACLE_US_AQI: Record<number, number> = {
  7: 215,
  8: 205,
  9: 185,
  10: 160,
  11: 125,
  12: 85, // <101 for general caution, >50 for extra caution
  13: 110,
  14: 118,
  15: 135,
  16: 160,
  17: 190,
  18: 210,
};

const HIGH_AQI_PM25: Record<number, number> = {
  7: 185,
  8: 170,
  9: 155,
  10: 142,
  11: 135,
  12: 112,
  13: 118,
  14: 120,
  15: 130,
};

const HIGH_AQI_US_AQI: Record<number, number> = {
  7: 230,
  8: 215,
  9: 198,
  10: 182,
  11: 170,
  12: 145, // >=101 -> caution rule keeps indoor/postpone primary
  13: 152,
  14: 155,
  15: 165,
};

const MISSING_HOUR_PM25: Record<number, number | null> = {
  ...ORACLE_PM25,
  12: null, // missing midday data -> cannot assume 0; unknown/unavailable window
  13: null,
  14: null,
};

/** Build one of the deterministic 24-hour synthetic Delhi winter benchmark scenarios. */
export function getDelhiFixtureSnapshot(variant: FixtureVariant = "oracle"): ForecastSnapshot {
  let hourly: HourlyPoint[];
  let reason: string;

  if (variant === "high_aqi") {
    hourly = buildHourlyWindow(HIGH_AQI_PM25, HIGH_AQI_US_AQI);
    reason =
      "Synthetic Delhi winter scenario with sustained elevated US AQI (>=101) across midday windows.";
  } else if (variant === "missing_hour") {
    hourly = buildHourlyWindow(MISSING_HOUR_PM25, ORACLE_US_AQI);
    reason = "Synthetic Delhi winter scenario with missing midday hourly PM2.5 readings.";
  } else {
    hourly = buildHourlyWindow(ORACLE_PM25, ORACLE_US_AQI);
    reason = "Labeled synthetic Delhi winter weekday scenario frozen at 07:00 IST.";
  }

  return {
    mode: "fixture",
    cityId: "delhi",
    cityLabel: "Delhi (Demo scenario)",
    provider: "Synthetic Delhi winter fixture",
    resolution: "Synthetic hourly series (non-live)",
    fetchedAtMs: DELHI_FIXTURE_NOW_MS,
    validFromMs: hourly[0]!.timeMs,
    validToMs: hourly[hourly.length - 1]!.timeMs + 3600_000,
    referenceNowMs: DELHI_FIXTURE_NOW_MS,
    version: `fixture-delhi-${variant}-v1`,
    fixtureVariant: variant,
    reason,
    hourly,
  };
}
