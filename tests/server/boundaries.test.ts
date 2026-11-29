import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/brief/route";
import { DEFAULT_HOUSEHOLD_INPUTS, getDelhiFixtureSnapshot } from "@/data/fixtures";
import { computeHouseholdPlan } from "@/domain/planner";
import { HouseholdInputsSchema, SelectionSchema } from "@/domain/validation";
import { isSafeBriefExplanation, validateGeneratedBrief } from "@/server/brief-validation";
import {
  fetchCityForecast,
  normalizeOpenMeteoPayload,
  resetForecastCacheForTests,
  seedForecastCacheForTests,
} from "@/server/forecast";
import { MemoryRateLimiter, getClientRateLimitKey } from "@/server/rate-limit";
import { readRequestJson } from "@/server/request-body";

const NOW = Date.parse("2026-11-28T06:00:00Z");
const payload = () => ({
  hourly: { time: [NOW / 1000, NOW / 1000 + 3600], pm2_5: [0, 80], us_aqi: [0, 90] },
});
const selection = {
  applyWalkShift: false,
  selectedCommuteMode: "car" as const,
  selectedIndoorActionId: null,
};
const facts = computeHouseholdPlan(
  getDelhiFixtureSnapshot("oracle"),
  DEFAULT_HOUSEHOLD_INPUTS,
  selection,
).factBundle;
const brief = () => ({
  actionOrder: ["shift_walk"],
  reasons: [
    {
      actionId: "shift_walk",
      evidenceIds: ["ev_walk_proxy"],
      reasonKind: "exposure_reduction",
      explanation:
        "An eligible walk window lowers the modeled particulate-time proxy without moving school pickup.",
    },
  ],
});

beforeEach(() => {
  resetForecastCacheForTests();
  vi.stubEnv("GEMINI_API_KEY", "");
  vi.stubEnv("TRUSTED_PROXY_MODE", "");
});
afterEach(() => vi.unstubAllEnvs());

describe("bounded request decoding", () => {
  it("cancels chunked bodies as soon as the byte budget is exceeded", async () => {
    const cancel = vi.fn();
    const pull = vi.fn((controller: ReadableStreamDefaultController<Uint8Array>) => {
      controller.enqueue(new Uint8Array(8192));
    });
    const body = new ReadableStream({ pull, cancel }, { highWaterMark: 0 });
    const request = new Request("http://localhost/api/brief", {
      method: "POST",
      body,
      duplex: "half",
    } as RequestInit);
    await expect(readRequestJson(request, 16384)).rejects.toMatchObject({ status: 413 });
    expect(cancel).toHaveBeenCalledOnce();
    expect(pull).toHaveBeenCalledTimes(3);
  });

  it("accepts exact byte boundaries and reconstructs split UTF-8 characters", async () => {
    const bytes = new TextEncoder().encode('"अ"');
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(bytes.slice(0, 2));
        controller.enqueue(bytes.slice(2));
        controller.close();
      },
    });
    const request = new Request("http://localhost", {
      method: "POST",
      body,
      duplex: "half",
    } as RequestInit);
    await expect(readRequestJson(request, bytes.length)).resolves.toBe("अ");
  });

  it("maps broken streams and malformed JSON to non-sensitive client errors", async () => {
    const body = new ReadableStream({
      start(controller) {
        controller.error(new Error("secret socket"));
      },
    });
    const request = new Request("http://localhost", {
      method: "POST",
      body,
      duplex: "half",
    } as RequestInit);
    await expect(readRequestJson(request, 16)).rejects.toMatchObject({
      status: 400,
      message: "Invalid request body",
    });
    await expect(readRequestJson(new Request("http://localhost"), 16)).rejects.toMatchObject({
      status: 400,
      message: "Malformed JSON",
    });
    await expect(
      readRequestJson(
        new Request("http://localhost", {
          method: "POST",
          headers: { "content-length": "17" },
          body: "{}",
        }),
        16,
      ),
    ).rejects.toMatchObject({ status: 413 });
  });

  it.each(["application/json-invalid", "text/application/json", "text/plain", ""])(
    "rejects unsupported MIME type %j before invoking providers",
    async (contentType) => {
      const response = await POST(
        new NextRequest("http://localhost/api/brief", {
          method: "POST",
          headers: contentType ? { "content-type": contentType } : {},
        }),
      );
      expect(response.status).toBe(415);
    },
  );
});

describe("provider metadata and cache boundaries", () => {
  it.each(["μg/m³", "µg/m³"])(
    "accepts equivalent microgram symbol %s with correct provider metadata",
    (pmUnit) => {
      const snapshot = normalizeOpenMeteoPayload(
        "delhi",
        {
          ...payload(),
          hourly_units: { time: "unixtime", pm2_5: pmUnit, us_aqi: "USAQI" },
        },
        NOW,
      );
      expect(snapshot.hourly[0]).toEqual({ timeMs: NOW, pm25: 0, usAqi: 0 });
    },
  );

  it.each([
    { time: "iso8601", pm2_5: "μg/m³", us_aqi: "USAQI" },
    { time: "unixtime", pm2_5: "mg/m³", us_aqi: "USAQI" },
    { time: "unixtime", pm2_5: "μg/m³", us_aqi: "CPCB" },
  ])("rejects incompatible supplied units %j", (hourly_units) => {
    expect(() => normalizeOpenMeteoPayload("delhi", { ...payload(), hourly_units }, NOW)).toThrow(
      "Malformed",
    );
  });

  it.each([0, -1, 1e20, Number.MAX_VALUE])("rejects unrepresentable timestamp %s", (timestamp) => {
    const raw = payload();
    raw.hourly.time[0] = timestamp;
    expect(() => normalizeOpenMeteoPayload("delhi", raw, NOW)).toThrow("timestamp");
  });

  it.each([0, 1800])("rejects hourly intervals that overlap by offset %s", (offset) => {
    const raw = payload();
    raw.hourly.time[1] = NOW / 1000 + offset;
    expect(() => normalizeOpenMeteoPayload("delhi", raw, NOW)).toThrow("Overlapping");
  });

  it("preserves gaps as unknown and converts negative provider concentrations to null", () => {
    const raw = payload();
    raw.hourly.time[1] = NOW / 1000 + 7200;
    raw.hourly.pm2_5[1] = -1;
    raw.hourly.us_aqi[1] = -1;
    const normalized = normalizeOpenMeteoPayload("delhi", raw, NOW);
    expect(normalized.hourly).toHaveLength(2);
    expect(normalized.hourly[1]).toEqual({ timeMs: NOW + 7200000, pm25: null, usAqi: null });
  });

  it.each(["expired", "future", "missing"])("does not relabel %s cache as fresh", async (kind) => {
    const snapshot = normalizeOpenMeteoPayload("delhi", payload(), NOW);
    snapshot.validToMs =
      kind === "expired" ? NOW - 1 : kind === "missing" ? null : snapshot.validToMs;
    seedForecastCacheForTests("delhi", snapshot, kind === "future" ? NOW + 60000 : NOW);
    const fetcher = vi.fn(async () => new Response("failure", { status: 502 }));
    const result = await fetchCityForecast("delhi", { nowMs: NOW, fetcher });
    expect(fetcher).toHaveBeenCalledOnce();
    expect(result.mode).toBe("unavailable");
  });
});

describe("strict generated response boundary", () => {
  it.each([
    "The walk reduces pollution by １００ percent.",
    "The walk reduces pollution by ١٠٠ percent.",
    "The walk reduces pollution by sixty percent.",
    "This walk is completely safe and prevents asthma.",
    "Move your school pickup to the afternoon.",
    "A completely sa\u200bfe outdoor walk is recommended.",
    "short",
    "x".repeat(241),
  ])("rejects unsupported narrative: %s", (explanation) => {
    expect(isSafeBriefExplanation(explanation)).toBe(false);
  });

  it.each(["PM2.5", "PM₂.₅", "CO2", "CO₂"])(
    "retains chemical notation %s in grounded prose",
    (chemical) => {
      expect(
        isSafeBriefExplanation(`This option lowers modeled ${chemical} while preserving pickup.`),
      ).toBe(true);
    },
  );

  it("rejects extra fields at both schema levels", () => {
    expect(validateGeneratedBrief({ ...brief(), advice: "invented" }, facts).valid).toBe(false);
    const candidate = brief();
    expect(
      validateGeneratedBrief(
        { ...candidate, reasons: [{ ...candidate.reasons[0], advice: "invented" }] },
        facts,
      ).valid,
    ).toBe(false);
  });

  it.each(["ineligible", "outside-order", "duplicate", "reason-kind"])(
    "rejects %s action/evidence relationships",
    (kind) => {
      const candidate = brief();
      if (kind === "ineligible") candidate.actionOrder = ["indoor_postpone_walk"];
      if (kind === "outside-order") candidate.reasons[0]!.actionId = "use_vented_exhaust";
      if (kind === "duplicate") {
        candidate.actionOrder.push("use_vented_exhaust");
        candidate.reasons.push({ ...candidate.reasons[0]! });
      }
      if (kind === "reason-kind") candidate.reasons[0]!.reasonKind = "vented_exhaust";
      expect(validateGeneratedBrief(candidate, facts).valid).toBe(false);
    },
  );
});

describe("bounded quota and shared input contracts", () => {
  it("never forgets a blocked identity when the active-key capacity is full", () => {
    const limiter = new MemoryRateLimiter({ maxRequests: 1, windowMs: 1000, maxKeys: 2 });
    expect(limiter.check("a", 0).allowed).toBe(true);
    expect(limiter.check("a", 1).allowed).toBe(false);
    expect(limiter.check("b", 2).allowed).toBe(true);
    expect(limiter.check("c", 3).allowed).toBe(false);
    expect(limiter.check("a", 4).allowed).toBe(false);
    expect(limiter.check("c", 1000).allowed).toBe(true);
  });

  it.each([0, -1, NaN, Infinity, 1.5])("rejects invalid limiter configuration %s", (value) => {
    expect(() => new MemoryRateLimiter({ maxRequests: value, windowMs: 1000 })).toThrow(RangeError);
  });

  it("uses the proxy's final identity with bounded fallbacks", () => {
    expect(getClientRateLimitKey(new Headers())).toBe("local");
    expect(getClientRateLimitKey(new Headers({ "x-real-ip": "203.0.113.7" }))).toBe("local");
    expect(
      getClientRateLimitKey(new Headers({ "x-forwarded-for": " , ", "x-real-ip": "<>" })),
    ).toBe("local");
  });

  it.each([
    null,
    {},
    { ...DEFAULT_HOUSEHOLD_INPUTS, oneWayKm: Infinity },
    { ...DEFAULT_HOUSEHOLD_INPUTS, extra: true },
  ])("rejects invalid persisted household state %j", (value) => {
    expect(HouseholdInputsSchema.safeParse(value).success).toBe(false);
  });

  it("rejects unsupported action selections and accepts the default public contract", () => {
    expect(
      SelectionSchema.safeParse({ ...selection, selectedIndoorActionId: "shift_walk" }).success,
    ).toBe(false);
    expect(SelectionSchema.safeParse(selection).success).toBe(true);
    expect(HouseholdInputsSchema.safeParse(DEFAULT_HOUSEHOLD_INPUTS).success).toBe(true);
  });
});
