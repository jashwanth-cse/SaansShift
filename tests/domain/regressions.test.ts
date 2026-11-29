import { describe, expect, it } from "vitest";
import { DEFAULT_HOUSEHOLD_INPUTS, getDelhiFixtureSnapshot } from "@/data/fixtures";
import { HOUR_MS, MINUTE_MS } from "@/domain/constants";
import { computeCommuteComparison } from "@/domain/commute";
import { buildExposureComparison, computeIntervalProxy } from "@/domain/exposure";
import { buildRulesBrief, computeHouseholdPlan } from "@/domain/planner";
import type { HourlyPoint } from "@/domain/types";

const NO_CHANGES = {
  applyWalkShift: false,
  selectedCommuteMode: "car",
  selectedIndoorActionId: null,
} as const;
const START_MS = Date.parse("2026-11-27T02:30:00Z");

function forecastWithReadings(
  baselinePm: number,
  candidatePm: number,
  candidateAqi: number | null,
) {
  const snapshot = getDelhiFixtureSnapshot();
  return {
    ...snapshot,
    hourly: snapshot.hourly.map((point, hour) => ({
      ...point,
      pm25: hour >= 12 && hour <= 15 ? candidatePm : baselinePm,
      usAqi: hour >= 12 && hour <= 15 ? candidateAqi : 50,
    })),
  };
}

describe("continuous hourly evidence", () => {
  it("rejects overlapping intervals that conceal an uncovered trailing half-hour", () => {
    const hourly: HourlyPoint[] = [
      { timeMs: START_MS, pm25: 10, usAqi: 20 },
      { timeMs: START_MS + 30 * MINUTE_MS, pm25: 20, usAqi: 20 },
    ];
    expect(computeIntervalProxy(hourly, START_MS, START_MS + 2 * HOUR_MS)).toMatchObject({
      complete: false,
      proxyUgHm3: null,
    });
  });

  it("does not add conflicting overlapping readings even when their union covers the interval", () => {
    const hourly: HourlyPoint[] = [
      { timeMs: START_MS, pm25: 10, usAqi: 20 },
      { timeMs: START_MS + 30 * MINUTE_MS, pm25: 20, usAqi: 20 },
    ];
    expect(computeIntervalProxy(hourly, START_MS, START_MS + HOUR_MS).complete).toBe(false);
  });

  it("sorts unordered samples without mutating input and integrates each minute once", () => {
    const hourly: HourlyPoint[] = [
      { timeMs: START_MS + HOUR_MS, pm25: 40, usAqi: 50 },
      { timeMs: START_MS, pm25: 100, usAqi: 80 },
    ];
    const original = structuredClone(hourly);
    const result = computeIntervalProxy(
      hourly,
      START_MS + 30 * MINUTE_MS,
      START_MS + 90 * MINUTE_MS,
    );
    expect(result).toMatchObject({ complete: true, proxyUgHm3: 70, twaUgM3: 70, maxUsAqi: 80 });
    expect(hourly).toEqual(original);
  });

  it.each([NaN, Infinity, -1, null])("keeps invalid PM %s unknown", (pm25) => {
    expect(
      computeIntervalProxy([{ timeMs: START_MS, pm25, usAqi: 20 }], START_MS, START_MS + HOUR_MS)
        .complete,
    ).toBe(false);
  });

  it.each([NaN, Infinity, -1, null])(
    "keeps invalid AQI %s unknown without losing PM coverage",
    (usAqi) => {
      expect(
        computeIntervalProxy([{ timeMs: START_MS, pm25: 10, usAqi }], START_MS, START_MS + HOUR_MS),
      ).toMatchObject({ complete: true, proxyUgHm3: 10, hasMissingAqi: true, maxUsAqi: null });
    },
  );

  it("rejects a missing leading or internal hour and nonfinite interval bounds", () => {
    const point = { timeMs: START_MS + HOUR_MS, pm25: 10, usAqi: 20 };
    expect(computeIntervalProxy([point], START_MS, START_MS + 2 * HOUR_MS).complete).toBe(false);
    expect(computeIntervalProxy([point], NaN, START_MS + 2 * HOUR_MS).complete).toBe(false);
    expect(computeIntervalProxy([point], START_MS, Infinity).complete).toBe(false);
  });
});

describe("caution and comparison boundary rules", () => {
  it.each([
    ["general", 100, true],
    ["general", 101, false],
    ["extra_caution", 50, true],
    ["extra_caution", 51, false],
    ["general", null, false],
  ] as const)(
    "%s profile with candidate AQI %s has apply eligibility %s",
    (preference, aqi, eligible) => {
      const comparison = buildExposureComparison(
        forecastWithReadings(100, 50, aqi),
        { ...DEFAULT_HOUSEHOLD_INPUTS, preference },
        0,
        true,
      );
      expect(comparison.candidate?.eligibleToApply).toBe(eligible);
      expect(comparison.applied).toBe(eligible);
    },
  );

  it.each([
    [100, 85, true],
    [100, 85.01, false],
    [20, 15, true],
    [20, 15.01, false],
    [0, 0, false],
  ] as const)(
    "baseline %s and candidate %s enforce both improvement filters (%s)",
    (baseline, candidate, eligible) => {
      const comparison = buildExposureComparison(
        forecastWithReadings(baseline, candidate, 40),
        DEFAULT_HOUSEHOLD_INPUTS,
        0,
        true,
      );
      expect(comparison.applied).toBe(eligible);
      if (baseline === 0) expect(comparison.percentLower).toBeNull();
    },
  );

  it.each([
    ["general", null],
    ["extra_caution", 70],
  ] as const)(
    "retains %s baseline caution at AQI %s when no useful shift exists",
    (preference, baselineAqi) => {
      const snapshot = forecastWithReadings(100, 99, 30);
      snapshot.hourly = snapshot.hourly.map((point, hour) =>
        hour === 8 ? { ...point, usAqi: baselineAqi } : point,
      );
      const comparison = buildExposureComparison(
        snapshot,
        { ...DEFAULT_HOUSEHOLD_INPUTS, preference },
        0,
        true,
      );
      expect(comparison.status).toBe("no_candidate");
      expect(comparison.applied).toBe(false);
      expect(comparison.cautionPrimaryIndoor).toBe(true);
    },
  );
});

describe("grounded household narratives", () => {
  it("does not promise lower bus emissions when a longer bus trip increases them", () => {
    const inputs = { ...DEFAULT_HOUSEHOLD_INPUTS, carPassengers: 4, busOneWayKm: 20 };
    const plan = computeHouseholdPlan(getDelhiFixtureSnapshot(), inputs, {
      ...NO_CHANGES,
      selectedCommuteMode: "bus",
    });
    expect(plan.commute.deltaKgCo2).toBeLessThan(0);
    const reason = buildRulesBrief(plan.factBundle).reasons.find(
      (entry) => entry.actionId === "switch_commute_bus",
    );
    expect(reason?.explanation).toContain("compared");
    expect(reason?.explanation).not.toMatch(/reduces|lower|solo/);
  });

  it("describes the chosen walk duration and distinguishes incomplete AQI from elevated AQI", () => {
    const inputs = { ...DEFAULT_HOUSEHOLD_INPUTS, walkDurationMin: 60 };
    const plan = computeHouseholdPlan(getDelhiFixtureSnapshot(), inputs, NO_CHANGES);
    expect(plan.communityNote).toContain("60-min walk from 08:00–09:00 IST");
    expect(plan.communityNote).not.toContain("30-min");
    expect(plan.communityNote).toContain(
      "Review before sharing; this note includes the selected routine and estimates.",
    );
    const missingAqiPlan = computeHouseholdPlan(
      forecastWithReadings(100, 50, null),
      inputs,
      NO_CHANGES,
    );
    expect(missingAqiPlan.communityNote).toContain("US AQI is incomplete");
  });

  it("does not assume that a customized eligible walk occurs in the afternoon", () => {
    const snapshot = getDelhiFixtureSnapshot();
    snapshot.hourly = snapshot.hourly.map((point, hour) =>
      hour === 10 ? { ...point, pm25: 40, usAqi: 30 } : point,
    );
    const inputs = { ...DEFAULT_HOUSEHOLD_INPUTS, walkWindowStartMin: 600, walkWindowEndMin: 660 };
    const plan = computeHouseholdPlan(snapshot, inputs, { ...NO_CHANGES, applyWalkShift: true });
    expect(plan.exposure.applied).toBe(true);
    expect(
      buildRulesBrief(plan.factBundle).reasons.find((reason) => reason.actionId === "shift_walk")
        ?.explanation,
    ).not.toContain("afternoon");
  });

  it("leaves snapshots, inputs, selections and fixed pickup unchanged across independent decisions", () => {
    const snapshot = getDelhiFixtureSnapshot();
    const inputs = structuredClone(DEFAULT_HOUSEHOLD_INPUTS);
    const original = structuredClone({ snapshot, inputs, selection: NO_CHANGES });
    const baseline = computeHouseholdPlan(snapshot, inputs, NO_CHANGES);
    const changed = computeHouseholdPlan(snapshot, inputs, {
      ...NO_CHANGES,
      applyWalkShift: true,
      selectedCommuteMode: "bus",
    });
    expect({ snapshot, inputs, selection: NO_CHANGES }).toEqual(original);
    expect(changed.proposedTimeline.find((event) => event.id === "pickup")).toEqual(
      baseline.baselineTimeline.find((event) => event.id === "pickup"),
    );
    expect(changed.exposure.effectiveProxy).toBe(32);
    expect(changed.commute.selectedEstimate.roundTripKgCo2).toBeCloseTo(0.242576);
  });

  it("falls back to car for an unavailable commute mode and leaves no alternate recommendation", () => {
    const comparison = computeCommuteComparison(
      { ...DEFAULT_HOUSEHOLD_INPUTS, availableModes: ["car"] },
      "bus",
    );
    expect(comparison.selectedMode).toBe("car");
    expect(comparison.recommendedEstimate).toBeNull();
    expect(comparison.deltaKgCo2).toBe(0);
  });

  it("retains negative deltaKgCo2 when a high-occupancy carpool emits less than a long bus detour", () => {
    const comparison = computeCommuteComparison(
      {
        ...DEFAULT_HOUSEHOLD_INPUTS,
        oneWayKm: 8,
        carPassengers: 6,
        busOneWayKm: 50,
        availableModes: ["bus"],
      },
      "bus",
    );
    expect(comparison.selectedMode).toBe("bus");
    expect(comparison.deltaKgCo2).not.toBeNull();
    expect(comparison.deltaKgCo2!).toBeLessThan(0);
  });
});
