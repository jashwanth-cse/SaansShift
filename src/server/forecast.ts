/** Normalize regional model data and maintain bounded fresh/stale city snapshots. */
import { ipv4HttpsGet } from "@/server/forecast-transport";
export { MAX_UPSTREAM_BYTES } from "@/server/forecast-transport";
import { z } from "zod";
import { CITIES } from "@/data/cities";
import { HOUR_MS } from "@/domain/constants";
import type { CityId, ForecastSnapshot, HourlyPoint } from "@/domain/types";

/** Upstream Open-Meteo Air Quality endpoint (CAMS Global ~45 km model). */
export const OPEN_METEO_AIR_URL = "https://air-quality-api.open-meteo.com/v1/air-quality";
/** Maximum upstream request timeout for live forecast fetches (ms). */
export const FORECAST_TIMEOUT_MS = 4_000;
/** Duration a live normalized forecast snapshot stays fresh (ms). */
export const FRESH_TTL_MS = 15 * 60_000;
/** Maximum age for stale-snapshot fallback when upstream calls fail (ms). */
export const STALE_MAX_AGE_MS = 3 * HOUR_MS;
const MAX_DATE_MS = 8_640_000_000_000_000;

const OpenMeteoPayloadSchema = z.object({
  // Older stored payloads may omit metadata; explicitly supplied units must match.
  hourly_units: z
    .object({
      time: z.literal("unixtime"),
      pm2_5: z.enum(["μg/m³", "µg/m³"]),
      us_aqi: z.literal("USAQI"),
    })
    .optional(),
  hourly: z.object({
    time: z.array(z.number().finite()).min(1).max(240),
    pm2_5: z.array(z.number().finite().nullable()).min(1).max(240),
    us_aqi: z.array(z.number().finite().nullable()).min(1).max(240),
  }),
});

interface CacheEntry {
  snapshot: ForecastSnapshot;
  fetchedAtMs: number;
}

const forecastCache = new Map<CityId, CacheEntry>();
const inFlightRequests = new Map<CityId, Promise<ForecastSnapshot>>();

export type Fetcher = (input: string | URL, init?: RequestInit) => Promise<Response>;

export interface ForecastOptions {
  fetcher?: Fetcher;
  nowMs?: number;
  timeoutMs?: number;
  bypassFreshCache?: boolean;
}

/** Clear cached snapshots and pending deduplication state for isolated tests. */
export function resetForecastCacheForTests(): void {
  forecastCache.clear();
  inFlightRequests.clear();
}

/** Seed an explicit snapshot for deterministic cache-boundary tests. */
export function seedForecastCacheForTests(
  cityId: CityId,
  snapshot: ForecastSnapshot,
  fetchedAtMs: number,
): void {
  forecastCache.set(cityId, { snapshot, fetchedAtMs });
}

/** Build an allowlisted city request with explicit CAMS Global and Unix time parameters. */
export function buildOpenMeteoUrl(cityId: CityId): string {
  const city = CITIES[cityId];
  const params = new URLSearchParams({
    latitude: String(city.latitude),
    longitude: String(city.longitude),
    domains: "cams_global",
    hourly: "pm2_5,us_aqi",
    timeformat: "unixtime",
    forecast_days: "2",
  });
  return `${OPEN_METEO_AIR_URL}?${params.toString()}`;
}

/** Validate provider units and hourly intervals, preserving unknown and zero readings. */
export function normalizeOpenMeteoPayload(
  cityId: CityId,
  rawJson: unknown,
  fetchedAtMs: number,
): ForecastSnapshot {
  const parsed = OpenMeteoPayloadSchema.safeParse(rawJson);
  if (!parsed.success) {
    throw new Error("Malformed Open-Meteo hourly payload");
  }

  const { time, pm2_5, us_aqi } = parsed.data.hourly;
  if (time.length !== pm2_5.length || time.length !== us_aqi.length) {
    throw new Error("Mismatched Open-Meteo hourly array lengths");
  }

  const hourly: HourlyPoint[] = [];
  for (let i = 0; i < time.length; i++) {
    const timeSec = time[i]!;
    const rawPm25 = pm2_5[i];
    const rawAqi = us_aqi[i];

    const timeMs = timeSec * 1000;
    if (!Number.isSafeInteger(timeMs) || timeMs <= 0 || timeMs > MAX_DATE_MS - HOUR_MS) {
      throw new Error("Invalid Open-Meteo timestamp");
    }

    hourly.push({
      timeMs,
      pm25:
        typeof rawPm25 === "number" && Number.isFinite(rawPm25) && rawPm25 >= 0 ? rawPm25 : null,
      usAqi: typeof rawAqi === "number" && Number.isFinite(rawAqi) && rawAqi >= 0 ? rawAqi : null,
    });
  }

  hourly.sort((a, b) => a.timeMs - b.timeMs);
  for (let index = 1; index < hourly.length; index++) {
    if (hourly[index]!.timeMs - hourly[index - 1]!.timeMs < HOUR_MS) {
      throw new Error("Overlapping Open-Meteo hourly timestamps");
    }
  }

  const city = CITIES[cityId];
  const validFromMs = hourly[0]!.timeMs;
  const validToMs = hourly[hourly.length - 1]!.timeMs + HOUR_MS;

  return {
    mode: "fresh",
    cityId,
    cityLabel: city.label,
    provider: "Open-Meteo (CAMS Global)",
    resolution: "CAMS ENSEMBLE (~45 km global model grid)",
    fetchedAtMs,
    validFromMs,
    validToMs,
    referenceNowMs: fetchedAtMs,
    version: `cams-${cityId}-${fetchedAtMs}`,
    hourly,
  };
}

function buildUnavailableSnapshot(cityId: CityId, nowMs: number, reason: string): ForecastSnapshot {
  const city = CITIES[cityId];
  return {
    mode: "unavailable",
    cityId,
    cityLabel: city.label,
    provider: "Open-Meteo (CAMS Global)",
    resolution: "CAMS ENSEMBLE (~45 km global model grid)",
    fetchedAtMs: null,
    validFromMs: null,
    validToMs: null,
    referenceNowMs: nowMs,
    version: `unavailable-${cityId}-${nowMs}`,
    reason,
    hourly: [],
  };
}

function getStaleFallbackIfValid(
  cityId: CityId,
  nowMs: number,
  reason: string,
): ForecastSnapshot | null {
  const cached = forecastCache.get(cityId);
  if (!cached) return null;
  const ageMs = nowMs - cached.fetchedAtMs;
  if (
    ageMs >= 0 &&
    ageMs <= STALE_MAX_AGE_MS &&
    cached.snapshot.validToMs !== null &&
    cached.snapshot.validToMs > nowMs
  ) {
    return {
      ...cached.snapshot,
      mode: "stale",
      referenceNowMs: nowMs,
      reason,
    };
  }
  return null;
}

/** Get fresh data, usable stale data, or an explicit unavailable snapshot with bounded latency. */
export async function fetchCityForecast(
  cityId: CityId,
  options: ForecastOptions = {},
): Promise<ForecastSnapshot> {
  const nowMs = options.nowMs ?? Date.now();
  const fetcher = options.fetcher ?? ipv4HttpsGet;
  const timeoutMs = options.timeoutMs ?? FORECAST_TIMEOUT_MS;

  if (!options.bypassFreshCache) {
    const cached = forecastCache.get(cityId);
    if (
      cached &&
      nowMs >= cached.fetchedAtMs &&
      nowMs - cached.fetchedAtMs < FRESH_TTL_MS &&
      cached.snapshot.validToMs !== null &&
      cached.snapshot.validToMs > nowMs
    ) {
      return {
        ...cached.snapshot,
        mode: "fresh",
        referenceNowMs: nowMs,
      };
    }
  }

  if (!options.fetcher && !options.bypassFreshCache) {
    const existingFlight = inFlightRequests.get(cityId);
    if (existingFlight) {
      return existingFlight;
    }
  }

  const runFetch = async (): Promise<ForecastSnapshot> => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const url = buildOpenMeteoUrl(cityId);
      const response = await fetcher(url, {
        method: "GET",
        headers: { Accept: "application/json" },
        cache: "no-store",
        signal: controller.signal,
      });

      if (!response.ok) {
        const msg = `Live forecast provider returned HTTP ${response.status}.`;
        return (
          getStaleFallbackIfValid(cityId, nowMs, `${msg} Showing cached stale forecast.`) ??
          buildUnavailableSnapshot(cityId, nowMs, msg)
        );
      }

      const rawJson: unknown = await response.json();
      const normalized = normalizeOpenMeteoPayload(cityId, rawJson, nowMs);
      forecastCache.set(cityId, { snapshot: normalized, fetchedAtMs: nowMs });
      return normalized;
    } catch (error) {
      const isAbort =
        error instanceof Error &&
        (error.name === "AbortError" || error.message.toLowerCase().includes("abort"));
      const msg = isAbort
        ? `Live forecast request timed out after ${timeoutMs} ms.`
        : "Live forecast could not be loaded cleanly.";
      return (
        getStaleFallbackIfValid(cityId, nowMs, `${msg} Showing cached stale forecast.`) ??
        buildUnavailableSnapshot(cityId, nowMs, msg)
      );
    } finally {
      clearTimeout(timeoutId);
    }
  };

  if (!options.fetcher && !options.bypassFreshCache) {
    const promise = runFetch().finally(() => {
      inFlightRequests.delete(cityId);
    });
    inFlightRequests.set(cityId, promise);
    return promise;
  }

  return runFetch();
}
