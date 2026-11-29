import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/brief/route";
import { DEFAULT_HOUSEHOLD_INPUTS, getDelhiFixtureSnapshot } from "@/data/fixtures";
import { getReviewedExplanation } from "@/domain/brief";
import { computeHouseholdPlan } from "@/domain/planner";
import { validateGeneratedBrief } from "@/server/brief-validation";
import { generateGroundedBrief } from "@/server/gemini";
import { getClientRateLimitKey, MemoryRateLimiter } from "@/server/rate-limit";

const plan = computeHouseholdPlan(getDelhiFixtureSnapshot("oracle"), DEFAULT_HOUSEHOLD_INPUTS, {
  applyWalkShift: false,
  selectedCommuteMode: "car",
  selectedIndoorActionId: null,
});
const candidateWith = (explanation: string) => ({
  actionOrder: ["shift_walk"],
  reasons: [
    {
      actionId: "shift_walk",
      reasonKind: "exposure_reduction",
      evidenceIds: ["ev_walk_proxy"],
      explanation,
    },
  ],
});

beforeEach(() => {
  vi.stubEnv("GEMINI_API_KEY", "");
  vi.stubEnv("TRUSTED_PROXY_MODE", "");
  vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-11-28T06:00:00Z"));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("reviewed explanation boundary", () => {
  it.each([
    "Moving the walk eliminates all health risks.",
    "Cancel school pickup and leave the children at home.",
    "The ozone generator will improve indoor conditions.",
    "This pleasant sounding assertion was never reviewed.",
  ])("rejects arbitrary model prose, including reported exploit %s", async (explanation) => {
    const candidate = candidateWith(explanation);
    expect(validateGeneratedBrief(candidate, plan.factBundle).valid).toBe(false);
    const response = await generateGroundedBrief(plan.factBundle, {
      caller: async () => JSON.stringify(candidate),
    });
    expect(response.generationMode).toBe("rules");
    expect(response.brief.reasons.some((reason) => reason.explanation === explanation)).toBe(false);
  });

  it("preserves Gemini's eligible ranking while rendering only reviewed action-state explanations", async () => {
    const actions = [...plan.factBundle.actions].reverse().slice(0, 3);
    const candidate = {
      actionOrder: actions.map((action) => action.actionId),
      reasons: actions.map((action) => ({
        actionId: action.actionId,
        reasonKind: action.allowedReasonKinds[0]!,
        evidenceIds: [action.allowedEvidenceIds[0]!],
        explanation: getReviewedExplanation(action, action.allowedReasonKinds[0]!),
      })),
    };
    const response = await generateGroundedBrief(plan.factBundle, {
      caller: async (prompt) => {
        expect(prompt).toContain("reviewedExplanations");
        expect(prompt).toContain("Copy explanation EXACTLY");
        return JSON.stringify(candidate);
      },
    });
    expect(response.generationMode).toBe("gemini");
    expect(response.brief.actionOrder).toEqual(candidate.actionOrder);
    expect(response.brief.reasons).toEqual(candidate.reasons);
  });

  it("binds approved text to the selected action, chosen state and reason intent", () => {
    const walk = plan.factBundle.actions.find((action) => action.actionId === "shift_walk")!;
    const chosenExplanation = getReviewedExplanation(
      { ...walk, chosen: true },
      "exposure_reduction",
    );
    expect(validateGeneratedBrief(candidateWith(chosenExplanation), plan.factBundle).valid).toBe(
      false,
    );
    const fixedExplanation = getReviewedExplanation(walk, "fixed_constraint");
    expect(validateGeneratedBrief(candidateWith(fixedExplanation), plan.factBundle).valid).toBe(
      false,
    );
    const candidate = candidateWith(fixedExplanation);
    candidate.reasons[0]!.reasonKind = "fixed_constraint";
    expect(validateGeneratedBrief(candidate, plan.factBundle).valid).toBe(true);
  });

  it("selects reviewed data-provenance text without accepting a model-authored measurement", () => {
    const walk = plan.factBundle.actions.find((action) => action.actionId === "shift_walk")!;
    expect(getReviewedExplanation(walk, "data_provenance")).toContain("regional model data");
  });
});

describe("explicit reverse proxy trust", () => {
  it.each(["", "true", "unknown"])(
    "ignores spoofed forwarding headers under default/unknown mode %j",
    (mode) => {
      vi.stubEnv("TRUSTED_PROXY_MODE", mode);
      const limiter = new MemoryRateLimiter({ maxRequests: 1, windowMs: 1000 });
      const outcomes = ["203.0.113.1", "203.0.113.1", "203.0.113.2"].map(
        (ip) =>
          limiter.check(
            getClientRateLimitKey(new Headers({ "x-forwarded-for": ip, "x-real-ip": ip })),
            0,
          ).allowed,
      );
      expect(outcomes).toEqual([true, false, false]);
    },
  );

  it("uses only the final verified IP under the explicit ingress contract", () => {
    vi.stubEnv("TRUSTED_PROXY_MODE", "xff-rightmost");
    expect(getClientRateLimitKey(new Headers({ "x-forwarded-for": "spoofed, 203.0.113.99" }))).toBe(
      "203.0.113.99",
    );
    expect(getClientRateLimitKey(new Headers({ "x-forwarded-for": "spoofed, 2001:db8::1" }))).toBe(
      "2001:db8::1",
    );
    expect(getClientRateLimitKey(new Headers({ "x-real-ip": "203.0.113.99" }))).toBe("local");
    expect(getClientRateLimitKey(new Headers({ "x-forwarded-for": "203.0.113.99, invalid" }))).toBe(
      "local",
    );
    expect(getClientRateLimitKey(new Headers({ "x-forwarded-for": "203.0.113.99," }))).toBe(
      "local",
    );
  });

  it("enforces the route quota even when every request rotates forwarding headers", async () => {
    const statuses = [];
    for (let attempt = 0; attempt < 31; attempt++) {
      const response = await POST(
        new NextRequest("http://localhost/api/brief", {
          method: "POST",
          body: "{bad",
          headers: {
            "content-type": "application/json",
            "x-forwarded-for": `203.0.113.${attempt}`,
            "x-real-ip": `198.51.100.${attempt}`,
          },
        }),
      );
      statuses.push(response.status);
      if (attempt === 30) expect(response.headers.get("retry-after")).toBe("60");
    }
    expect(statuses.slice(0, 30)).toEqual(Array(30).fill(400));
    expect(statuses[30]).toBe(429);
  });
});
