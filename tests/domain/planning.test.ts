import { describe, expect, it } from "vitest";
import { DEFAULT_HOUSEHOLD_INPUTS, getDelhiFixtureSnapshot } from "@/data/fixtures";
import { SOURCES } from "@/data/sources";
import { computeCommuteComparison } from "@/domain/commute";
import { buildExposureComparison, computeIntervalProxy } from "@/domain/exposure";
import {
  buildRulesBrief,
  computeHouseholdPlan,
  formatProxyIntOrDec,
  formatRounded,
} from "@/domain/planner";
import {
  formatMinAs12h,
  formatMinAsIst,
  formatMinRange12h,
  formatMinutesAsClock,
  formatUtcAsIstClock,
  formatUtcAsIstTimestamp,
} from "@/domain/time";
import type { ForecastSnapshot, HourlyPoint } from "@/domain/types";

describe("Delhi fixture oracle and core math", () => {
  it("computes 80 -> 32 ug*h/m3 (60% lower) and keeps school pickup fixed", () => {
    const snapshot = getDelhiFixtureSnapshot("oracle");
    const previewPlan = computeHouseholdPlan(snapshot, DEFAULT_HOUSEHOLD_INPUTS, {
      applyWalkShift: false,
      selectedCommuteMode: "car",
      selectedIndoorActionId: null,
    });

    expect(previewPlan.exposure.status).toBe("comparable");
    expect(previewPlan.exposure.baselineProxy).toBe(80);
    expect(previewPlan.exposure.candidate?.proxyUgHm3).toBe(32);
    expect(previewPlan.exposure.candidate?.startMin).toBe(12 * 60);
    expect(previewPlan.exposure.percentLower).toBe(60);
    expect(previewPlan.exposure.applied).toBe(false);
    expect(previewPlan.exposure.effectiveProxy).toBe(80);

    const appliedPlan = computeHouseholdPlan(snapshot, DEFAULT_HOUSEHOLD_INPUTS, {
      applyWalkShift: true,
      selectedCommuteMode: "car",
      selectedIndoorActionId: null,
    });

    expect(appliedPlan.exposure.applied).toBe(true);
    expect(appliedPlan.exposure.effectiveProxy).toBe(32);
    expect(appliedPlan.commute.baselineKgCo2).toBeCloseTo(2.08, 6);
    expect(appliedPlan.commute.selectedEstimate.roundTripKgCo2).toBeCloseTo(2.08, 6);

    const pickupBase = appliedPlan.baselineTimeline.find((e) => e.id === "pickup");
    const pickupProp = appliedPlan.proposedTimeline.find((e) => e.id === "pickup");
    expect(pickupBase?.startMin).toBe(13 * 60 + 30);
    expect(pickupProp?.startMin).toBe(13 * 60 + 30);
    expect(pickupProp?.fixed).toBe(true);
  });

  it("computes 2.08 -> 0.24 kg CO2 (1.84 kg lower) independently of walk shift", () => {
    const snapshot = getDelhiFixtureSnapshot("oracle");
    const commuteOnlyPlan = computeHouseholdPlan(snapshot, DEFAULT_HOUSEHOLD_INPUTS, {
      applyWalkShift: false,
      selectedCommuteMode: "bus",
      selectedIndoorActionId: null,
    });

    expect(formatRounded(commuteOnlyPlan.commute.baselineKgCo2, 2)).toBe("2.08");
    expect(formatRounded(commuteOnlyPlan.commute.selectedEstimate.roundTripKgCo2, 2)).toBe("0.24");
    expect(formatRounded(commuteOnlyPlan.commute.deltaKgCo2, 2)).toBe("1.84");
    expect(commuteOnlyPlan.exposure.effectiveProxy).toBe(80);
    expect(formatProxyIntOrDec(commuteOnlyPlan.exposure.effectiveProxy)).toBe("80");
  });
});

describe("Exposure interval edge cases", () => {
  it("preserves 0 ug/m3 and treats null/missing hours as unknown", () => {
    const t0 = Date.parse("2026-11-27T02:30:00Z"); // 08:00 IST
    const hourly: HourlyPoint[] = [
      { timeMs: t0, pm25: 0, usAqi: 10 },
      { timeMs: t0 + 3600_000, pm25: null, usAqi: 50 },
    ];

    const zeroResult = computeIntervalProxy(hourly, t0, t0 + 1800_000);
    expect(zeroResult.complete).toBe(true);
    expect(zeroResult.proxyUgHm3).toBe(0);

    const nullResult = computeIntervalProxy(hourly, t0 + 3600_000, t0 + 5400_000);
    expect(nullResult.complete).toBe(false);
    expect(nullResult.proxyUgHm3).toBeNull();
  });

  it("computes partial hours and midnight-crossing intervals accurately", () => {
    const h23 = Date.parse("2026-11-27T17:30:00Z"); // 23:00 IST
    const h00 = h23 + 3600_000; // 00:00 IST next day
    const hourly: HourlyPoint[] = [
      { timeMs: h23, pm25: 100, usAqi: 120 },
      { timeMs: h00, pm25: 40, usAqi: 60 },
    ];

    // 23:30 to 00:30 IST -> 0.5h * 100 + 0.5h * 40 = 70 ug*h/m3
    const result = computeIntervalProxy(hourly, h23 + 1800_000, h00 + 1800_000);
    expect(result.complete).toBe(true);
    expect(result.proxyUgHm3).toBeCloseTo(70, 6);
    expect(result.twaUgM3).toBeCloseTo(70, 6);
    expect(result.maxUsAqi).toBe(120);
  });

  it("excludes slots overlapping fixed pickup and applies tie-breaking rules", () => {
    const snapshot = getDelhiFixtureSnapshot("oracle");
    // Override candidate hours so 12:00 and 14:30 tie on PM2.5 = 64, and 13:30 (pickup) has PM2.5 = 10
    const dayStart = Date.parse("2026-11-27T00:00:00+05:30");
    const modified: ForecastSnapshot = {
      ...snapshot,
      hourly: snapshot.hourly.map((pt) => {
        const hour = Math.round((pt.timeMs - dayStart) / 3600_000);
        if (hour === 13) return { ...pt, pm25: 10, usAqi: 20 }; // overlaps pickup 13:30-14:00
        if (hour === 12 || hour === 14) return { ...pt, pm25: 64, usAqi: 85 };
        return pt;
      }),
    };

    const res = buildExposureComparison(modified, DEFAULT_HOUSEHOLD_INPUTS, 0, true);
    // 13:00-13:30 touches 13:30 pickup boundary with 0 overlap -> lowest (10 * 0.5 = 5)!
    // 13:30-14:00 overlaps pickup -> excluded!
    expect(res.candidate?.startMin).toBe(13 * 60);
    expect(res.candidate?.proxyUgHm3).toBe(5);
  });

  it("breaks proxy ties by smallest absolute shift from baseline, then earliest start", () => {
    const snapshot = getDelhiFixtureSnapshot("oracle");
    const dayStart = Date.parse("2026-11-27T00:00:00+05:30");
    const modified: ForecastSnapshot = {
      ...snapshot,
      hourly: snapshot.hourly.map((pt) => {
        const hour = Math.round((pt.timeMs - dayStart) / 3600_000);
        if (hour >= 12 && hour <= 15) return { ...pt, pm25: 64, usAqi: 85 };
        return pt;
      }),
    };

    // Baseline 08:00, window 12:00-15:00 -> 12:00 has smallest shift (+4h) vs 12:30 (+4.5h)
    const res = buildExposureComparison(modified, DEFAULT_HOUSEHOLD_INPUTS, 0, true);
    expect(res.candidate?.startMin).toBe(12 * 60);
  });

  it("enforces caution rule for sustained US AQI >= 101 and extra_caution (> 50)", () => {
    const highAqi = getDelhiFixtureSnapshot("high_aqi");
    const highAqiRes = buildExposureComparison(highAqi, DEFAULT_HOUSEHOLD_INPUTS, 0, true);
    expect(highAqiRes.cautionPrimaryIndoor).toBe(true);
    expect(highAqiRes.applied).toBe(false);
    expect(highAqiRes.candidate?.eligibleToApply).toBe(false);

    const oracle = getDelhiFixtureSnapshot("oracle");
    const extraCautionRes = buildExposureComparison(
      oracle,
      { ...DEFAULT_HOUSEHOLD_INPUTS, preference: "extra_caution" },
      0,
      true,
    );
    // Oracle 12:00 has US AQI 85 (> 50), so extra_caution blocks walk shift apply
    expect(extraCautionRes.cautionPrimaryIndoor).toBe(true);
    expect(extraCautionRes.applied).toBe(false);
  });

  it("handles missing hourly PM2.5, stale mode, unavailable mode, and insufficient improvement", () => {
    const missing = getDelhiFixtureSnapshot("missing_hour");
    const missingRes = buildExposureComparison(missing, DEFAULT_HOUSEHOLD_INPUTS, 0, true);
    expect(missingRes.status).toBe("no_candidate");
    expect(missingRes.candidate).toBeNull();

    const oracle = getDelhiFixtureSnapshot("oracle");
    const staleSnapshot: ForecastSnapshot = {
      ...oracle,
      mode: "stale",
      reason: "Cached 40 min ago",
    };
    const staleRes = buildExposureComparison(staleSnapshot, DEFAULT_HOUSEHOLD_INPUTS, 0, true);
    expect(staleRes.applied).toBe(false);
    expect(staleRes.baselineProxy).toBe(80);
    expect(staleRes.candidate).toBeNull();

    const unavailSnapshot: ForecastSnapshot = { ...oracle, mode: "unavailable", hourly: [] };
    const unavailRes = buildExposureComparison(unavailSnapshot, DEFAULT_HOUSEHOLD_INPUTS, 0, true);
    expect(unavailRes.status).toBe("unknown_forecast");
    expect(unavailRes.baselineProxy).toBeNull();

    // Small improvement (<15% and <5 ug/m3 TWA): 160 -> 156
    const dayStart = Date.parse("2026-11-27T00:00:00+05:30");
    const flatForecast: ForecastSnapshot = {
      ...oracle,
      hourly: oracle.hourly.map((pt) => {
        const hour = Math.round((pt.timeMs - dayStart) / 3600_000);
        if (hour >= 12 && hour <= 15) return { ...pt, pm25: 156, usAqi: 80 };
        return pt;
      }),
    };
    const flatRes = buildExposureComparison(flatForecast, DEFAULT_HOUSEHOLD_INPUTS, 0, true);
    expect(flatRes.status).toBe("no_candidate");
    expect(flatRes.applied).toBe(false);
  });
});

describe("Commute and indoor action rules", () => {
  it("preserves worse/higher CO2 comparisons and qualitative metro mode", () => {
    // 4 car passengers: car = 2*8*0.130/4 = 0.52 kg; 20 km bus detour = 2*20*0.015161 = 0.60644 kg (higher!)
    const cmp = computeCommuteComparison(
      {
        ...DEFAULT_HOUSEHOLD_INPUTS,
        carPassengers: 4,
        busOneWayKm: 20,
        availableModes: ["car", "bus", "metro"],
      },
      "bus",
    );
    expect(cmp.deltaKgCo2).toBeLessThan(0);

    const metroCmp = computeCommuteComparison(
      { ...DEFAULT_HOUSEHOLD_INPUTS, availableModes: ["car", "metro"] },
      "metro",
    );
    expect(metroCmp.selectedEstimate.quantified).toBe(false);
    expect(metroCmp.selectedEstimate.roundTripKgCo2).toBeNull();
  });

  it("changes primary indoor action when exhaust flag changes", () => {
    const snapshot = getDelhiFixtureSnapshot("oracle");
    const withExhaust = computeHouseholdPlan(
      snapshot,
      { ...DEFAULT_HOUSEHOLD_INPUTS, hasVentedExhaust: true },
      { applyWalkShift: false, selectedCommuteMode: "car", selectedIndoorActionId: null },
    );
    const withoutExhaust = computeHouseholdPlan(
      snapshot,
      { ...DEFAULT_HOUSEHOLD_INPUTS, hasVentedExhaust: false },
      { applyWalkShift: false, selectedCommuteMode: "car", selectedIndoorActionId: null },
    );

    expect(withExhaust.primaryIndoorAction.id).toBe("use_vented_exhaust");
    expect(withoutExhaust.primaryIndoorAction.id).toBe("reduce_indoor_combustion");
  });

  it("recalculates 12 km commute (3.12 -> 0.36 kg CO2), walk zero-CO2, and HEPA/incense indoor rules", () => {
    const cmp12 = computeCommuteComparison(
      { ...DEFAULT_HOUSEHOLD_INPUTS, oneWayKm: 12, busOneWayKm: null },
      "bus",
    );
    expect(formatRounded(cmp12.baselineKgCo2, 2)).toBe("3.12");
    expect(formatRounded(cmp12.selectedEstimate.roundTripKgCo2, 2)).toBe("0.36");

    const walkCmp = computeCommuteComparison(
      { ...DEFAULT_HOUSEHOLD_INPUTS, availableModes: ["car", "walk"] },
      "walk",
    );
    expect(walkCmp.selectedEstimate.roundTripKgCo2).toBe(0);

    const snapshot = getDelhiFixtureSnapshot("oracle");
    const cleanerAndIncensePlan = computeHouseholdPlan(
      snapshot,
      {
        ...DEFAULT_HOUSEHOLD_INPUTS,
        hasVentedExhaust: true,
        hasAirCleaner: true,
        usesIncenseOrSmoke: true,
      },
      { applyWalkShift: false, selectedCommuteMode: "car", selectedIndoorActionId: null },
    );
    const ids = cleanerAndIncensePlan.indoorActions.map((a) => a.id);
    expect(ids).toContain("use_vented_exhaust");
    expect(ids).toContain("consider_hepa_cleaner");
    expect(ids).toContain("reduce_indoor_combustion");
  });
});

describe("IST/UTC time formatters, exposure edge paths, and sources catalog", () => {
  it("formats 12h, 24h, midnight-crossing, and tomorrow windows in Asia/Kolkata", () => {
    expect(formatMinutesAsClock(0)).toBe("00:00");
    expect(formatMinutesAsClock(810)).toBe("13:30");
    expect(formatMinAs12h(0)).toBe("12:00 AM");
    expect(formatMinAs12h(720)).toBe("12:00 PM");
    expect(formatMinRange12h(480, 30, 0)).toBe("8:00–8:30 AM");
    expect(formatMinRange12h(690, 90, 0)).toBe("11:30 AM–1:00 PM");
    expect(formatMinRange12h(720, 30, 1)).toContain("(Tomorrow)");
    expect(formatMinRange12h(1410, 60, 0)).toContain("(crosses midnight)");
    expect(formatMinAsIst(480, 0)).toBe("08:00 IST");
    expect(formatMinAsIst(1500, 0)).toContain("(Tomorrow)");
    expect(formatMinAsIst(3000, 0)).toContain("(+2d)");

    const ts = Date.parse("2026-11-27T02:30:00Z"); // 08:00 IST
    expect(formatUtcAsIstClock(ts)).toBe("08:00");
    expect(formatUtcAsIstTimestamp(ts)).toContain("IST");
    expect(formatUtcAsIstTimestamp(null)).toBe("Unavailable");
    expect(formatRounded(null, 2)).toBe("Unknown");
    expect(formatProxyIntOrDec(null)).toBe("Unknown");
    expect(formatProxyIntOrDec(12.34)).toBe("12.3");
  });

  it("handles unknown baseline, unknown candidate US AQI, past slots, and pickup-blocked windows", () => {
    const t0 = Date.parse("2026-11-27T02:30:00Z");
    expect(computeIntervalProxy([], t0, t0).complete).toBe(false);
    expect(
      computeIntervalProxy([{ timeMs: t0, pm25: 50, usAqi: 70 }], t0, t0 + 7200_000).complete,
    ).toBe(false);

    const oracle = getDelhiFixtureSnapshot("oracle");
    const unknownBase: ForecastSnapshot = {
      ...oracle,
      hourly: oracle.hourly.map((pt, idx) => (idx === 8 ? { ...pt, pm25: null } : pt)),
    };
    expect(buildExposureComparison(unknownBase, DEFAULT_HOUSEHOLD_INPUTS, 0, false).status).toBe(
      "unknown_baseline",
    );

    const unknownCandAqi: ForecastSnapshot = {
      ...oracle,
      hourly: oracle.hourly.map((pt, idx) =>
        idx >= 12 && idx <= 15 ? { ...pt, usAqi: null } : pt,
      ),
    };
    const aqiRes = buildExposureComparison(unknownCandAqi, DEFAULT_HOUSEHOLD_INPUTS, 0, true);
    expect(aqiRes.status).toBe("comparable");
    expect(aqiRes.candidate?.cautionState).toBe("unknown_aqi");

    const pastOnly = buildExposureComparison(
      oracle,
      { ...DEFAULT_HOUSEHOLD_INPUTS, walkWindowStartMin: 360, walkWindowEndMin: 390 },
      0,
      false,
    );
    expect(pastOnly.status).toBe("no_candidate");
    expect(pastOnly.reason).toContain("already in the past");

    const pickupOnly = buildExposureComparison(
      oracle,
      { ...DEFAULT_HOUSEHOLD_INPUTS, walkWindowStartMin: 810, walkWindowEndMin: 840 },
      0,
      false,
    );
    expect(pickupOnly.status).toBe("no_candidate");
    expect(pickupOnly.reason).toContain("overlap fixed school pickup");
  });

  it("covers walking commute brief rules and verified external sources metadata", () => {
    const snapshot = getDelhiFixtureSnapshot("oracle");
    const walkCommutePlan = computeHouseholdPlan(
      snapshot,
      { ...DEFAULT_HOUSEHOLD_INPUTS, availableModes: ["car", "walk"], hasVentedExhaust: false },
      { applyWalkShift: true, selectedCommuteMode: "walk", selectedIndoorActionId: null },
    );
    const rules = buildRulesBrief(walkCommutePlan.factBundle);
    expect(rules.actionOrder).toContain("switch_commute_walk");
    expect(walkCommutePlan.communityNote).toContain("Skip indoor");
    expect(Object.keys(SOURCES)).toContain("open_meteo");
    expect(Object.keys(SOURCES)).toContain("india_ghg");
  });
});
