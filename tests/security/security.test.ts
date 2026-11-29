import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET as getAir } from "@/app/api/air/route";
import { POST as postBrief } from "@/app/api/brief/route";
import { DEFAULT_HOUSEHOLD_INPUTS, getDelhiFixtureSnapshot } from "@/data/fixtures";
import { computeHouseholdPlan } from "@/domain/planner";
import { fetchCityForecast, resetForecastCacheForTests } from "@/server/forecast";
import { generateGroundedBrief, validateGeneratedBrief } from "@/server/gemini";
import { getClientRateLimitKey } from "@/server/rate-limit";

const VALID_BODY = {
  mode: "fixture" as const,
  fixtureVariant: "oracle" as const,
  draftRevision: 1,
  inputs: DEFAULT_HOUSEHOLD_INPUTS,
  selection: {
    applyWalkShift: false,
    selectedCommuteMode: "car" as const,
    selectedIndoorActionId: null,
  },
};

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

describe("End-to-end API & transport security", () => {
  it("blocks SSRF and path traversal attempts via city query allowlist on GET /api/air", async () => {
    for (const malicious of [
      "http://169.254.169.254/latest/meta-data",
      "../../etc/passwd",
      "delhi&latitude=0",
      "<script>alert(1)</script>",
    ]) {
      const req = new NextRequest(
        `http://localhost:3000/api/air?city=${encodeURIComponent(malicious)}`,
      );
      const res = await getAir(req);
      expect(res.status).toBe(400);
    }
  });

  it("blocks cross-site CSRF and non-JSON form submissions on POST /api/brief", async () => {
    const crossSiteReq = new NextRequest("http://localhost:3000/api/brief", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Sec-Fetch-Site": "cross-site",
      },
      body: JSON.stringify(VALID_BODY),
    });
    expect((await postBrief(crossSiteReq)).status).toBe(403);

    const formCsrfReq = new NextRequest("http://localhost:3000/api/brief", {
      method: "POST",
      headers: {
        "Content-Type": "text/plain",
      },
      body: JSON.stringify(VALID_BODY),
    });
    expect((await postBrief(formCsrfReq)).status).toBe(415);
  });

  it("rejects unexpected strict-schema keys and invalid time windows on POST /api/brief", async () => {
    const extraKeyReq = new NextRequest("http://localhost:3000/api/brief", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...VALID_BODY,
        injectedAdminFlag: true,
      }),
    });
    expect((await postBrief(extraKeyReq)).status).toBe(400);

    const badWindowReq = new NextRequest("http://localhost:3000/api/brief", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...VALID_BODY,
        inputs: {
          ...DEFAULT_HOUSEHOLD_INPUTS,
          walkWindowStartMin: 900,
          walkWindowEndMin: 600,
        },
      }),
    });
    expect((await postBrief(badWindowReq)).status).toBe(400);
  });

  it("rejects multi-byte oversized payloads (> 16 KB) with HTTP 413", async () => {
    const multiByteBody = JSON.stringify({
      ...VALID_BODY,
      forecastVersion: "अ".repeat(6_000), // 18 KB in UTF-8
    });
    const req = new NextRequest("http://localhost:3000/api/brief", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: multiByteBody,
    });
    expect((await postBrief(req)).status).toBe(413);
  });

  it("uses the verified final XFF address only under the explicitly trusted ingress contract", () => {
    vi.stubEnv("TRUSTED_PROXY_MODE", "xff-rightmost");
    const spoofedHeaders = new Headers({
      "x-forwarded-for": "1.2.3.4-spoofed, 203.0.113.99",
    });
    expect(getClientRateLimitKey(spoofedHeaders)).toBe("203.0.113.99");

    const dirtyHeaders = new Headers({
      "x-forwarded-for": `${"a".repeat(100)}<script>`,
    });
    const sanitized = getClientRateLimitKey(dirtyHeaders);
    expect(sanitized.length).toBeLessThanOrEqual(64);
    expect(sanitized).not.toContain("<");
  });

  it("fails closed when Gemini output attempts XSS, URL injection, or medical guarantees", async () => {
    const plan = computeHouseholdPlan(getDelhiFixtureSnapshot("oracle"), DEFAULT_HOUSEHOLD_INPUTS, {
      applyWalkShift: true,
      selectedCommuteMode: "bus",
      selectedIndoorActionId: null,
    });

    for (const hostileText of [
      "<script>alert(1)</script> Move walk today.",
      "Visit https://phishing.example.com for air safety updates.",
      "Afternoon outdoor air is guaranteed safe to breathe with zero risk.",
    ]) {
      const check = validateGeneratedBrief(
        {
          actionOrder: ["shift_walk"],
          reasons: [
            {
              actionId: "shift_walk",
              evidenceIds: ["ev_walk_proxy"],
              reasonKind: "exposure_reduction",
              explanation: hostileText,
            },
          ],
        },
        plan.factBundle,
      );
      expect(check.valid).toBe(false);
    }

    const fallback = await generateGroundedBrief(plan.factBundle, {
      apiKey: "fake-key",
      caller: async () =>
        JSON.stringify({
          actionOrder: ["shift_walk"],
          reasons: [
            {
              actionId: "shift_walk",
              evidenceIds: ["ev_walk_proxy"],
              reasonKind: "exposure_reduction",
              explanation: "javascript:alert(1) harmful payload",
            },
          ],
        }),
    });
    expect(fallback.generationMode).toBe("rules");
    expect(fallback.fallbackReason).toContain("grounding check");
  });

  it("handles upstream forecast failure without leaking raw stack traces", async () => {
    resetForecastCacheForTests();
    const res = await fetchCityForecast("delhi", {
      bypassFreshCache: true,
      fetcher: async () => {
        throw new Error("ECONNREFUSED secret-internal-host:8443");
      },
    });
    expect(res.mode).toBe("unavailable");
    expect(res.reason).not.toContain("secret-internal-host");
  });
});
