import { describe, expect, it } from "vitest";
import { DEFAULT_HOUSEHOLD_INPUTS, getDelhiFixtureSnapshot } from "@/data/fixtures";
import {
  BriefResponseSchema,
  ForecastSnapshotSchema,
  PersistedDraftSchema,
} from "@/hooks/planner-contracts";
import {
  computeDerivedPlanView,
  defaultDayOffsetForLiveNow,
  resolveActiveSnapshot,
} from "@/hooks/planner-state";
import { buildRulesBrief } from "@/domain/brief";
import { computeHouseholdPlan } from "@/domain/planner";

const validDraft = {
  version: 1,
  mode: "fixture",
  fixtureVariant: "oracle",
  cityId: "delhi",
  dayOffset: 0,
  inputs: DEFAULT_HOUSEHOLD_INPUTS,
  selection: {
    applyWalkShift: false,
    selectedCommuteMode: "car",
    selectedIndoorActionId: null,
  },
};

describe("persisted planner drafts", () => {
  it("restores valid fixture and live drafts without changing input values", () => {
    expect(PersistedDraftSchema.parse(validDraft)).toEqual(validDraft);
    const liveDraft = {
      ...validDraft,
      mode: "live",
      cityId: "chennai",
      dayOffset: 1,
      inputs: { ...DEFAULT_HOUSEHOLD_INPUTS, cityId: "chennai" },
    };
    expect(PersistedDraftSchema.parse(liveDraft)).toEqual(liveDraft);
  });

  it.each([
    null,
    [],
    {},
    { ...validDraft, version: 2 },
    { ...validDraft, dayOffset: 999 },
    { ...validDraft, fixtureVariant: "unknown" },
    { ...validDraft, cityId: "chennai" },
    {
      ...validDraft,
      cityId: "chennai",
      inputs: { ...DEFAULT_HOUSEHOLD_INPUTS, cityId: "chennai" },
    },
    { ...validDraft, inputs: { ...DEFAULT_HOUSEHOLD_INPUTS, availableModes: null } },
    { ...validDraft, inputs: { ...DEFAULT_HOUSEHOLD_INPUTS, availableModes: ["spaceship"] } },
    { ...validDraft, inputs: { ...DEFAULT_HOUSEHOLD_INPUTS, oneWayKm: Infinity } },
    { ...validDraft, inputs: { ...DEFAULT_HOUSEHOLD_INPUTS, oneWayKm: 201 } },
    { ...validDraft, inputs: { ...DEFAULT_HOUSEHOLD_INPUTS, carPassengers: 0 } },
    { ...validDraft, inputs: { ...DEFAULT_HOUSEHOLD_INPUTS, hasVentedExhaust: "false" } },
    { ...validDraft, inputs: { ...DEFAULT_HOUSEHOLD_INPUTS, walkWindowEndMin: 1 } },
    { ...validDraft, selection: { ...validDraft.selection, selectedCommuteMode: "boat" } },
    { ...validDraft, unexpected: true },
  ])("rejects malformed or incompatible storage value %# without throwing", (draft) => {
    expect(PersistedDraftSchema.safeParse(draft).success).toBe(false);
  });
});

describe("browser forecast boundary", () => {
  it("preserves zero and missing readings as distinct values", () => {
    const snapshot = getDelhiFixtureSnapshot();
    const parsed = ForecastSnapshotSchema.parse({
      ...snapshot,
      hourly: [
        { timeMs: snapshot.referenceNowMs, pm25: 0, usAqi: 0 },
        { timeMs: snapshot.referenceNowMs + 3_600_000, pm25: null, usAqi: null },
      ],
    });
    expect(parsed.hourly.map((point) => point.pm25)).toEqual([0, null]);
  });

  it("accepts explicitly unavailable snapshots without fabricating readings", () => {
    const snapshot = {
      ...getDelhiFixtureSnapshot(),
      mode: "unavailable",
      fetchedAtMs: null,
      validFromMs: null,
      validToMs: null,
      hourly: [],
    };
    expect(ForecastSnapshotSchema.parse(snapshot).hourly).toEqual([]);
  });

  it.each([
    { hourly: null },
    { hourly: Array(169).fill({ timeMs: 1, pm25: 1, usAqi: 1 }) },
    { hourly: [{ timeMs: 1, pm25: -1, usAqi: 1 }] },
    { hourly: [{ timeMs: 1, pm25: Infinity, usAqi: 1 }] },
    { hourly: [{ timeMs: 1, pm25: "64", usAqi: 1 }] },
    { referenceNowMs: NaN },
    { referenceNowMs: 8_640_000_000_000_001 },
    { cityId: "unknown" },
    { mode: "demo-but-live" },
    { version: "" },
  ])("rejects invalid response fields %# before calculation", (patch) => {
    expect(
      ForecastSnapshotSchema.safeParse({ ...getDelhiFixtureSnapshot(), ...patch }).success,
    ).toBe(false);
  });
});

describe("browser explanation response boundary", () => {
  const plan = computeHouseholdPlan(getDelhiFixtureSnapshot(), DEFAULT_HOUSEHOLD_INPUTS, {
    applyWalkShift: false,
    selectedCommuteMode: "car",
    selectedIndoorActionId: null,
  });
  const response = {
    status: "ok",
    draftRevision: 1,
    planChangedFromDraft: false,
    planChangeNotice: null,
    plan,
    briefResult: { generationMode: "rules", brief: buildRulesBrief(plan.factBundle) },
  };

  it("accepts the real rules response and a structurally valid Gemini response", () => {
    expect(BriefResponseSchema.safeParse(response).success).toBe(true);
    expect(
      BriefResponseSchema.safeParse({
        ...response,
        briefResult: { ...response.briefResult, generationMode: "gemini", modelId: "test-model" },
      }).success,
    ).toBe(true);
    expect(
      BriefResponseSchema.safeParse({
        ...response,
        status: "plan_changed",
        planChangedFromDraft: true,
      }).success,
    ).toBe(true);
  });

  it.each([
    null,
    {},
    { ...response, status: "plan_changed" },
    { ...response, draftRevision: "1" },
    { ...response, plan: {} },
    { ...response, plan: { ...plan, hourly: null } },
    { ...response, plan: { ...plan, snapshot: { ...plan.snapshot, hourlyCount: 0 } } },
    {
      ...response,
      plan: { ...plan, selection: { ...plan.selection, selectedCommuteMode: "rocket" } },
    },
    {
      ...response,
      briefResult: { generationMode: "unverified", brief: response.briefResult.brief },
    },
    {
      ...response,
      briefResult: { generationMode: "rules", brief: { actionOrder: [], reasons: [] } },
    },
    {
      ...response,
      briefResult: {
        generationMode: "rules",
        brief: { ...response.briefResult.brief, reasons: null },
      },
    },
    {
      ...response,
      briefResult: {
        generationMode: "rules",
        brief: {
          ...response.briefResult.brief,
          reasons: [
            {
              actionId: "unknown",
              evidenceIds: [],
              reasonKind: "fake",
              explanation: "Unsupported action",
            },
          ],
        },
      },
    },
  ])("rejects malformed explanation envelope %# before React consumes it", (candidate) => {
    expect(BriefResponseSchema.safeParse(candidate).success).toBe(false);
  });
});

describe("pure planner controller state helpers", () => {
  it("selects dayOffset 1 in live mode only once today's walk window has passed", () => {
    const beforeWindowEnd = Date.parse("2026-11-27T14:59:00+05:30");
    const atWindowEnd = Date.parse("2026-11-27T15:00:00+05:30");
    expect(defaultDayOffsetForLiveNow(beforeWindowEnd, 15 * 60)).toBe(0);
    expect(defaultDayOffsetForLiveNow(atWindowEnd, 15 * 60)).toBe(1);
  });

  it("keeps loading state explicit when transitioning to live mode without matching city data", () => {
    const delhiLive = {
      ...getDelhiFixtureSnapshot(),
      mode: "fresh" as const,
      cityId: "delhi" as const,
    };
    const loadingChen = resolveActiveSnapshot("live", "oracle", delhiLive, "chennai", true);
    expect(loadingChen.mode).toBe("unavailable");
    expect(loadingChen.reason).toBe("Loading live forecast…");

    const loadedDelhi = resolveActiveSnapshot("live", "oracle", delhiLive, "delhi", false);
    expect(loadedDelhi.mode).toBe("fresh");
  });

  it("derives formatted walk ranges and pickup separation safely", () => {
    const plan = computeHouseholdPlan(getDelhiFixtureSnapshot(), DEFAULT_HOUSEHOLD_INPUTS, {
      applyWalkShift: false,
      selectedCommuteMode: "car",
      selectedIndoorActionId: null,
    });
    const derived = computeDerivedPlanView(plan, DEFAULT_HOUSEHOLD_INPUTS, 0, true, true);
    expect(derived.hasEligibleWalkShift).toBe(true);
    expect(derived.effectivePreviewingWalk).toBe(true);
    expect(derived.effectivePreviewingCommute).toBe(true);
    expect(derived.pickupSupportedByPlan).toBe(true);
    expect(derived.baselineWalkRange).toBe("8:00–8:30 AM");
    expect(derived.candidateWalkRange).toBe("12:00–12:30 PM");
  });
});
