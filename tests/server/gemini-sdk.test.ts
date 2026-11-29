import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { DEFAULT_HOUSEHOLD_INPUTS, getDelhiFixtureSnapshot } from "@/data/fixtures";
import { computeHouseholdPlan } from "@/domain/planner";
import { resetForecastCacheForTests, seedForecastCacheForTests } from "@/server/forecast";
import { generateGroundedBrief, resetBriefCacheForTests } from "@/server/gemini";
import { POST as postBrief } from "@/app/api/brief/route";

const generateContentMock = vi.fn();

vi.mock("@google/genai", () => {
  return {
    Type: { OBJECT: "OBJECT", ARRAY: "ARRAY", STRING: "STRING" },
    GoogleGenAI: class MockGoogleGenAI {
      models = {
        generateContent: generateContentMock,
      };
    },
  };
});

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

describe("Gemini SDK adapter caching, deduplication, and /api/brief live guardrails", () => {
  beforeEach(() => {
    resetBriefCacheForTests();
    resetForecastCacheForTests();
    generateContentMock.mockReset();
  });

  it("deduplicates concurrent in-flight Gemini SDK calls and caches validated responses", async () => {
    const plan = computeHouseholdPlan(getDelhiFixtureSnapshot("oracle"), DEFAULT_HOUSEHOLD_INPUTS, {
      applyWalkShift: true,
      selectedCommuteMode: "bus",
      selectedIndoorActionId: null,
    });

    const validPayload = JSON.stringify({
      actionOrder: ["shift_walk", "switch_commute_bus"],
      reasons: [
        {
          actionId: "shift_walk",
          evidenceIds: ["ev_walk_proxy"],
          reasonKind: "exposure_reduction",
          explanation:
            "You applied the lower-particulate walk window while keeping school pickup fixed.",
        },
        {
          actionId: "switch_commute_bus",
          evidenceIds: ["ev_commute_co2"],
          reasonKind: "commute_emissions",
          explanation:
            "Your selected intracity bus trip is compared with the car baseline using direct operating emissions per traveler.",
        },
      ],
    });

    vi.useFakeTimers();
    generateContentMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          setTimeout(() => resolve({ text: validPayload }), 15);
        }),
    );

    // Given two concurrent requests for the same FactBundle
    const pending = Promise.all([
      generateGroundedBrief(plan.factBundle, { apiKey: "mock-key-1" }),
      generateGroundedBrief(plan.factBundle, { apiKey: "mock-key-1" }),
    ]);

    await vi.advanceTimersByTimeAsync(15);
    const [first, second] = await pending;
    expect(first.generationMode).toBe("gemini");
    expect(second.generationMode).toBe("gemini");
    expect(generateContentMock).toHaveBeenCalledTimes(1);

    // Repeat call hits SHA-256 briefCache without calling SDK again
    const third = await generateGroundedBrief(plan.factBundle, { apiKey: "mock-key-1" });
    expect(third.generationMode).toBe("gemini");
    expect(generateContentMock).toHaveBeenCalledTimes(1);
  });

  it("flags live forecastVersion changes, oversized Content-Length, and rate limits on POST /api/brief", async () => {
    const nowMs = Date.now();
    const liveSnap = {
      ...getDelhiFixtureSnapshot("oracle"),
      mode: "fresh" as const,
      version: "cams-delhi-new",
      fetchedAtMs: nowMs,
      validFromMs: nowMs,
      validToMs: nowMs + 6 * 3600_000,
    };
    seedForecastCacheForTests("delhi", liveSnap, nowMs);

    const versionChangedReq = new NextRequest("http://localhost:3000/api/brief", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-forwarded-for": "198.51.100.10",
      },
      body: JSON.stringify({
        mode: "live",
        draftRevision: 3,
        forecastVersion: "cams-delhi-old",
        inputs: DEFAULT_HOUSEHOLD_INPUTS,
        selection: {
          applyWalkShift: false,
          selectedCommuteMode: "bus",
          selectedIndoorActionId: null,
        },
      }),
    });

    const changedRes = await postBrief(versionChangedReq);
    expect(changedRes.status).toBe(200);
    const changedBody = (await changedRes.json()) as {
      status: string;
      planChangedFromDraft: boolean;
      planChangeNotice: string;
    };
    expect(changedBody.status).toBe("plan_changed");
    expect(changedBody.planChangedFromDraft).toBe(true);
    expect(changedBody.planChangeNotice).toContain("Live forecast updated");

    // Declared Content-Length > 16 KB triggers early 413 rejection
    const declaredBigReq = new NextRequest("http://localhost:3000/api/brief", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Content-Length": "20000",
        "x-forwarded-for": "198.51.100.11",
      },
      body: "{}",
    });
    expect((await postBrief(declaredBigReq)).status).toBe(413);

    // Exhaust 30 req/min rate limit on a dedicated client IP -> 429
    let lastStatus = 200;
    for (let i = 0; i < 31; i++) {
      const req = new NextRequest("http://localhost:3000/api/brief", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "198.51.100.77",
        },
        body: "{bad",
      });
      lastStatus = (await postBrief(req)).status;
    }
    expect(lastStatus).toBe(429);
  });
});
