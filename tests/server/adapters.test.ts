import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET as getHealth } from "@/app/api/health/route";
import { GET as getAir } from "@/app/api/air/route";
import { POST as postBrief } from "@/app/api/brief/route";
import { DEFAULT_HOUSEHOLD_INPUTS, getDelhiFixtureSnapshot } from "@/data/fixtures";
import { computeHouseholdPlan } from "@/domain/planner";
import {
  fetchCityForecast,
  resetForecastCacheForTests,
  seedForecastCacheForTests,
} from "@/server/forecast";
import {
  generateGroundedBrief,
  resetBriefCacheForTests,
  validateGeneratedBrief,
} from "@/server/gemini";
import { MemoryRateLimiter } from "@/server/rate-limit";

beforeEach(() => {
  vi.stubEnv("GEMINI_API_KEY", "");
  vi.stubEnv("TRUSTED_PROXY_MODE", "");
  vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-11-28T06:00:00Z"));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("Forecast server adapter", () => {
  beforeEach(() => {
    resetForecastCacheForTests();
    resetBriefCacheForTests();
  });

  it("normalizes Open-Meteo payload preserving zero and null as unknown", async () => {
    const nowMs = Date.parse("2026-11-28T06:00:00Z");
    const mockFetch = async () =>
      new Response(
        JSON.stringify({
          hourly: {
            time: [Math.floor(nowMs / 1000), Math.floor(nowMs / 1000) + 3600],
            pm2_5: [0, null],
            us_aqi: [12, null],
          },
        }),
        { status: 200 },
      );

    const snap = await fetchCityForecast("delhi", {
      fetcher: mockFetch,
      nowMs,
      bypassFreshCache: true,
    });

    expect(snap.mode).toBe("fresh");
    expect(snap.hourly[0]?.pm25).toBe(0);
    expect(snap.hourly[1]?.pm25).toBeNull();
    expect(snap.hourly[1]?.usAqi).toBeNull();
  });

  it("falls back to stale snapshot on 429 or timeout when valid cache <3h old exists", async () => {
    const fetchedAt = Date.parse("2026-11-28T06:00:00Z");
    const later = fetchedAt + 30 * 60_000;
    const validSnap = {
      ...getDelhiFixtureSnapshot("oracle"),
      mode: "fresh" as const,
      fetchedAtMs: fetchedAt,
      validFromMs: fetchedAt,
      validToMs: fetchedAt + 6 * 3600_000,
    };
    seedForecastCacheForTests("delhi", validSnap, fetchedAt);

    const rateLimited = await fetchCityForecast("delhi", {
      fetcher: async () => new Response("Too Many Requests", { status: 429 }),
      nowMs: later,
      bypassFreshCache: true,
    });
    expect(rateLimited.mode).toBe("stale");

    const timedOut = await fetchCityForecast("delhi", {
      fetcher: async () => {
        const err = new Error("Aborted");
        err.name = "AbortError";
        throw err;
      },
      nowMs: later,
      bypassFreshCache: true,
    });
    expect(timedOut.mode).toBe("stale");
  });

  it("returns unavailable when upstream fails or returns malformed arrays without stale cache", async () => {
    const nowMs = Date.parse("2026-11-28T06:00:00Z");
    const malformed = await fetchCityForecast("noida", {
      fetcher: async () =>
        new Response(
          JSON.stringify({
            hourly: { time: [1, 2], pm2_5: [10], us_aqi: [20, 30] },
          }),
          { status: 200 },
        ),
      nowMs,
      bypassFreshCache: true,
    });

    expect(malformed.mode).toBe("unavailable");
    expect(malformed.hourly).toHaveLength(0);
  });
});

describe("Gemini grounding validation and fallback", () => {
  const oraclePlan = computeHouseholdPlan(
    getDelhiFixtureSnapshot("oracle"),
    DEFAULT_HOUSEHOLD_INPUTS,
    { applyWalkShift: true, selectedCommuteMode: "bus", selectedIndoorActionId: null },
  );

  it("accepts valid schema-compliant Gemini output scoped to allowed evidenceIds", async () => {
    const res = await generateGroundedBrief(oraclePlan.factBundle, {
      apiKey: "test-key-not-used",
      caller: async () =>
        JSON.stringify({
          actionOrder: ["shift_walk", "use_vented_exhaust", "switch_commute_bus"],
          reasons: [
            {
              actionId: "shift_walk",
              evidenceIds: ["ev_walk_proxy", "ev_pickup_fixed"],
              reasonKind: "exposure_reduction",
              explanation:
                "You applied the lower-particulate walk window while keeping school pickup fixed.",
            },
            {
              actionId: "use_vented_exhaust",
              evidenceIds: ["ev_indoor_exhaust"],
              reasonKind: "vented_exhaust",
              explanation:
                "Because outdoor-vented kitchen exhaust is available, running it during cooking removes particles at the source.",
            },
            {
              actionId: "switch_commute_bus",
              evidenceIds: ["ev_commute_co2"],
              reasonKind: "commute_emissions",
              explanation:
                "Your selected intracity bus trip is compared with the car baseline using direct operating emissions per traveler.",
            },
          ],
        }),
    });

    expect(res.generationMode).toBe("gemini");
    expect(res.brief.actionOrder).toEqual([
      "shift_walk",
      "use_vented_exhaust",
      "switch_commute_bus",
    ]);
  });

  it("rejects unknown IDs, cross-scoped evidence, numeric claims, and medical guarantees", () => {
    const badAction = validateGeneratedBrief(
      {
        actionOrder: ["invented_action"],
        reasons: [
          {
            actionId: "invented_action",
            evidenceIds: ["ev_walk_proxy"],
            reasonKind: "exposure_reduction",
            explanation: "This should fail validation.",
          },
        ],
      },
      oraclePlan.factBundle,
    );
    expect(badAction.valid).toBe(false);

    const mismatchedScope = validateGeneratedBrief(
      {
        actionOrder: ["shift_walk"],
        reasons: [
          {
            actionId: "shift_walk",
            evidenceIds: ["ev_commute_co2"],
            reasonKind: "exposure_reduction",
            explanation: "Cross-scoped evidence must fail validation.",
          },
        ],
      },
      oraclePlan.factBundle,
    );
    expect(mismatchedScope.valid).toBe(false);

    const numericFabrication = validateGeneratedBrief(
      {
        actionOrder: ["shift_walk"],
        reasons: [
          {
            actionId: "shift_walk",
            evidenceIds: ["ev_walk_proxy"],
            reasonKind: "exposure_reduction",
            explanation: "Shifting to 12:00 drops PM2.5 to 32.",
          },
        ],
      },
      oraclePlan.factBundle,
    );
    expect(numericFabrication.valid).toBe(false);

    const medicalClaim = validateGeneratedBrief(
      {
        actionOrder: ["shift_walk"],
        reasons: [
          {
            actionId: "shift_walk",
            evidenceIds: ["ev_walk_proxy"],
            reasonKind: "exposure_reduction",
            explanation: "Afternoon air is safe to breathe with zero health risk.",
          },
        ],
      },
      oraclePlan.factBundle,
    );
    expect(medicalClaim.valid).toBe(false);
  });

  it("falls back to grounded rules-based brief when key is missing or model times out", async () => {
    const missingKey = await generateGroundedBrief(oraclePlan.factBundle, { apiKey: "" });
    expect(missingKey.generationMode).toBe("rules");
    expect(missingKey.brief.actionOrder.length).toBeGreaterThan(0);

    vi.useFakeTimers();
    const pendingTimeout = generateGroundedBrief(oraclePlan.factBundle, {
      apiKey: "fake-key",
      timeoutMs: 25,
      caller: async () =>
        new Promise<string>((resolve) => {
          setTimeout(() => resolve("{}"), 200);
        }),
    });
    await vi.advanceTimersByTimeAsync(25);
    const timeoutRes = await pendingTimeout;
    expect(timeoutRes.generationMode).toBe("rules");
    expect(timeoutRes.fallbackReason).toContain("timed out");
  });
});

describe("API Route handlers", () => {
  it("GET /api/health returns 200 readiness and GET /api/air rejects unknown city", async () => {
    const healthRes = await getHealth();
    expect(healthRes.status).toBe(200);
    const healthBody = (await healthRes.json()) as { ok: boolean };
    expect(healthBody.ok).toBe(true);

    const badAirReq = new NextRequest("http://localhost:3000/api/air?city=mars");
    const badAirRes = await getAir(badAirReq);
    expect(badAirRes.status).toBe(400);
  });

  it("POST /api/brief returns oracle fixture plan and flags invalidated walk shift on high_aqi", async () => {
    const req = new NextRequest("http://localhost:3000/api/brief", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "fixture",
        fixtureVariant: "high_aqi",
        draftRevision: 2,
        inputs: DEFAULT_HOUSEHOLD_INPUTS,
        selection: {
          applyWalkShift: true,
          selectedCommuteMode: "bus",
          selectedIndoorActionId: null,
        },
      }),
    });

    const res = await postBrief(req);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      status: string;
      planChangedFromDraft: boolean;
      briefResult: { generationMode: string; brief: { actionOrder: string[] } };
    };
    expect(body.status).toBe("plan_changed");
    expect(body.planChangedFromDraft).toBe(true);
    expect(body.briefResult.generationMode).toBe("rules");
    expect(body.briefResult.brief.actionOrder[0]).toBe("indoor_postpone_walk");
  });

  it("rejects malformed JSON (400), oversized payloads (413), and enforces rate limits with expired sweep", async () => {
    const malformedReq = new NextRequest("http://localhost:3000/api/brief", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{bad json",
    });
    const malformedRes = await postBrief(malformedReq);
    expect(malformedRes.status).toBe(400);

    const oversizedReq = new NextRequest("http://localhost:3000/api/brief", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "x".repeat(17_000),
    });
    const oversizedRes = await postBrief(oversizedReq);
    expect(oversizedRes.status).toBe(413);

    const limiter = new MemoryRateLimiter({ maxRequests: 2, windowMs: 1_000, maxKeys: 2 });
    expect(limiter.check("ip-1", 100).allowed).toBe(true);
    expect(limiter.check("ip-1", 200).allowed).toBe(true);
    const blocked = limiter.check("ip-1", 300);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(1);

    // Insert second key and advance past ip-1 expiry -> expired bucket pruned cleanly
    expect(limiter.check("ip-2", 900).allowed).toBe(true);
    expect(limiter.check("ip-3", 1_500).allowed).toBe(true);
    limiter.clear();
  });

  it("serves fresh cached forecast on repeat lookup, expires stale cache past 3h, and validates every Gemini edge failure", async () => {
    const nowMs = Date.now();
    const validSnap = {
      ...getDelhiFixtureSnapshot("oracle"),
      mode: "fresh" as const,
      fetchedAtMs: nowMs,
      validFromMs: nowMs,
      validToMs: nowMs + 6 * 3600_000,
    };
    seedForecastCacheForTests("delhi", validSnap, nowMs);

    // Within 15-min TTL -> returns fresh from cache cleanly without network
    const cachedHit = await fetchCityForecast("delhi", { nowMs: nowMs + 60_000 });
    expect(cachedHit.mode).toBe("fresh");

    // GET /api/air hits fresh cache cleanly and returns 200
    const airRes = await getAir(new NextRequest("http://localhost:3000/api/air?city=delhi"));
    expect(airRes.status).toBe(200);

    // Past 3-hour stale max age on upstream failure -> returns unavailable
    const expiredFail = await fetchCityForecast("delhi", {
      nowMs: nowMs + 4 * 3600_000,
      bypassFreshCache: true,
      fetcher: async () => new Response("err", { status: 502 }),
    });
    expect(expiredFail.mode).toBe("unavailable");

    const cautionPlan = computeHouseholdPlan(
      getDelhiFixtureSnapshot("high_aqi"),
      DEFAULT_HOUSEHOLD_INPUTS,
      { applyWalkShift: false, selectedCommuteMode: "bus", selectedIndoorActionId: null },
    );

    // Caution action must remain first
    expect(
      validateGeneratedBrief(
        {
          actionOrder: ["switch_commute_bus", "indoor_postpone_walk"],
          reasons: [
            {
              actionId: "switch_commute_bus",
              evidenceIds: ["ev_commute_co2"],
              reasonKind: "commute_emissions",
              explanation: "Bus lowers emissions per traveler.",
            },
            {
              actionId: "indoor_postpone_walk",
              evidenceIds: ["ev_walk_caution"],
              reasonKind: "caution_threshold",
              explanation: "Stay indoors under elevated pollution.",
            },
          ],
        },
        cautionPlan.factBundle,
      ).valid,
    ).toBe(false);

    // Schema/count/duplicate/reasonKind rejection branches
    const oraclePlan = computeHouseholdPlan(
      getDelhiFixtureSnapshot("oracle"),
      DEFAULT_HOUSEHOLD_INPUTS,
      { applyWalkShift: true, selectedCommuteMode: "bus", selectedIndoorActionId: null },
    );

    expect(validateGeneratedBrief({ bad: true }, oraclePlan.factBundle).valid).toBe(false);
    expect(
      validateGeneratedBrief(
        {
          actionOrder: ["shift_walk", "shift_walk"],
          reasons: [
            {
              actionId: "shift_walk",
              evidenceIds: ["ev_walk_proxy"],
              reasonKind: "exposure_reduction",
              explanation: "Duplicate action order test.",
            },
            {
              actionId: "shift_walk",
              evidenceIds: ["ev_walk_proxy"],
              reasonKind: "exposure_reduction",
              explanation: "Duplicate reason test.",
            },
          ],
        },
        oraclePlan.factBundle,
      ).valid,
    ).toBe(false);

    expect(
      validateGeneratedBrief(
        {
          actionOrder: ["shift_walk", "use_vented_exhaust"],
          reasons: [
            {
              actionId: "shift_walk",
              evidenceIds: ["ev_walk_proxy"],
              reasonKind: "exposure_reduction",
              explanation: "Count mismatch validation check.",
            },
          ],
        },
        oraclePlan.factBundle,
      ).valid,
    ).toBe(false);

    expect(
      validateGeneratedBrief(
        {
          actionOrder: ["shift_walk"],
          reasons: [
            {
              actionId: "shift_walk",
              evidenceIds: ["ev_walk_proxy", "ev_walk_proxy"],
              reasonKind: "exposure_reduction",
              explanation: "Duplicate evidence array rejection check.",
            },
          ],
        },
        oraclePlan.factBundle,
      ).valid,
    ).toBe(false);

    // Non-JSON / oversized / runtime exception fallbacks
    const nonJson = await generateGroundedBrief(oraclePlan.factBundle, {
      apiKey: "fake",
      caller: async () => "not-json",
    });
    expect(nonJson.generationMode).toBe("rules");

    const emptyOut = await generateGroundedBrief(oraclePlan.factBundle, {
      apiKey: "fake",
      caller: async () => "",
    });
    expect(emptyOut.generationMode).toBe("rules");

    const crashedOut = await generateGroundedBrief(oraclePlan.factBundle, {
      apiKey: "fake",
      caller: async () => {
        throw new Error("Upstream socket hang up");
      },
    });
    expect(crashedOut.generationMode).toBe("rules");
  });
});
