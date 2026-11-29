import { describe, expect, it } from "vitest";
import { buildForecastRows } from "@/components/planner/forecast-view";
import { DEFAULT_HOUSEHOLD_INPUTS, getDelhiFixtureSnapshot } from "@/data/fixtures";
import { DAY_MS, HOUR_MS } from "@/domain/constants";
import { computeHouseholdPlan } from "@/domain/planner";

const selection = {
  applyWalkShift: false,
  selectedCommuteMode: "car" as const,
  selectedIndoorActionId: null,
};

describe("forecast chart timestamp selection", () => {
  it("preserves the fixture's current and candidate rows", () => {
    const plan = computeHouseholdPlan(
      getDelhiFixtureSnapshot(),
      DEFAULT_HOUSEHOLD_INPUTS,
      selection,
    );
    const rows = buildForecastRows(plan, 0);
    expect(rows.find((row) => row.isBaseline)?.label).toBe("8a");
    expect(rows.find((row) => row.isCandidate)?.label).toBe("12p");
    expect(rows).toHaveLength(15);
  });

  it("keeps half-hour provider timestamps and highlights actual overlapping intervals", () => {
    const fixture = getDelhiFixtureSnapshot();
    const snapshot = {
      ...fixture,
      hourly: fixture.hourly.map((point) => ({ ...point, timeMs: point.timeMs - HOUR_MS / 2 })),
    };
    const plan = computeHouseholdPlan(snapshot, DEFAULT_HOUSEHOLD_INPUTS, selection);
    const baseline = buildForecastRows(plan, 0).filter((row) => row.isBaseline);
    expect(baseline.map((row) => row.label)).toEqual(["7:30a"]);
    expect(baseline[0]?.timeMs).toBe(plan.hourly[8]!.timeMs);
  });

  it("shows tomorrow's readings when planning tomorrow instead of the first 24 entries", () => {
    const fixture = getDelhiFixtureSnapshot();
    const snapshot = {
      ...fixture,
      hourly: [
        ...fixture.hourly,
        ...fixture.hourly.map((point) => ({ ...point, timeMs: point.timeMs + DAY_MS, pm25: 42 })),
      ],
    };
    const plan = computeHouseholdPlan(snapshot, DEFAULT_HOUSEHOLD_INPUTS, selection, 1);
    const rows = buildForecastRows(plan, 1);
    expect(rows).toHaveLength(15);
    expect(rows.every((row) => row.pm25 === 42)).toBe(true);
    expect(rows.filter((row) => row.isBaseline)).toHaveLength(1);
  });

  it("does not reuse yesterday's chart when the selected day has no readings", () => {
    const plan = computeHouseholdPlan(
      getDelhiFixtureSnapshot(),
      DEFAULT_HOUSEHOLD_INPUTS,
      selection,
      1,
    );
    expect(buildForecastRows(plan, 1)).toEqual([]);
  });
});
