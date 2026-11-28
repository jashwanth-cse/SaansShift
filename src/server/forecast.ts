import https from "node:https";
import { z } from "zod";
import { CITIES } from "@/data/cities";
import type { CityId, ForecastSnapshot, HourlyPoint } from "@/domain/types";

export const OPEN_METEO_AIR_URL = "https://air-quality-api.open-meteo.com/v1/air-quality";
export const FORECAST_TIMEOUT_MS = 4_000;
export const FRESH_TTL_MS = 15 * 60_000; // 15 minutes
export const STALE_MAX_AGE_MS = 3 * 3600_000; // 3 hours
export const MAX_UPSTREAM_BYTES = 512 * 1024; // 512 KB cap for upstream JSON

const OpenMeteoPayloadSchema = z.object({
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

export function resetForecastCacheForTests(): void {
  forecastCache.clear();
  inFlightRequests.clear();
}

export function seedForecastCacheForTests(
  cityId: CityId,
  snapshot: ForecastSnapshot,
  fetchedAtMs: number,
): void {
  forecastCache.set(cityId, { snapshot, fetchedAtMs });
}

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
    if (!Number.isFinite(timeMs) || timeMs <= 0) {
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

  const city = CITIES[cityId];
  const validFromMs = hourly[0]!.timeMs;
  const validToMs = hourly[hourly.length - 1]!.timeMs + 3600_000;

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

function ipv4HttpsGet(input: string | URL, init?: RequestInit): Promise<Response> {
  return new Promise((resolve, reject) => {
    const urlStr = typeof input === "string" ? input : input.toString();
    const signal = init?.signal;
    if (signal?.aborted) {
      const err = new Error("The operation was aborted");
      err.name = "AbortError";
      reject(err);
      return;
    }

    const req = https.get(
      urlStr,
      {
        family: 4,
        headers: { Accept: "application/json" },
      },
      (res) => {
        const declaredLength = Number(res.headers["content-length"] ?? "0");
        if (Number.isFinite(declaredLength) && declaredLength > MAX_UPSTREAM_BYTES) {
          req.destroy(new Error("Upstream forecast payload exceeded byte limit"));
          return;
        }
        const chunks: Buffer[] = [];
        let totalBytes = 0;
        let overflowed = false;
        res.on("data", (chunk: Buffer) => {
          totalBytes += chunk.length;
          if (totalBytes > MAX_UPSTREAM_BYTES) {
            overflowed = true;
            req.destroy(new Error("Upstream forecast payload exceeded byte limit"));
            return;
          }
          chunks.push(chunk);
        });
        res.on("end", () => {
          if (overflowed) return;
          const body = Buffer.concat(chunks).toString("utf8");
          resolve(
            new Response(body, {
              status: res.statusCode ?? 500,
              headers: { "Content-Type": "application/json" },
            }),
          );
        });
      },
    );

    const onAbort = () => {
      req.destroy();
      const err = new Error("The operation was aborted");
      err.name = "AbortError";
      reject(err);
    };

    if (signal) {
      signal.addEventListener("abort", onAbort, { once: true });
    }

    req.on("error", (err) => {
      if (signal) signal.removeEventListener("abort", onAbort);
      reject(err);
    });

    req.on("close", () => {
      if (signal) signal.removeEventListener("abort", onAbort);
    });
  });
}

export async function fetchCityForecast(
  cityId: CityId,
  options: ForecastOptions = {},
): Promise<ForecastSnapshot> {
  const nowMs = options.nowMs ?? Date.now();
  const fetcher = options.fetcher ?? ipv4HttpsGet;
  const timeoutMs = options.timeoutMs ?? FORECAST_TIMEOUT_MS;

  if (!options.bypassFreshCache) {
    const cached = forecastCache.get(cityId);
    if (cached && nowMs - cached.fetchedAtMs < FRESH_TTL_MS) {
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
