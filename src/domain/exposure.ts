import type {
  ExposureComparison,
  ForecastSnapshot,
  HouseholdInputs,
  HourlyPoint,
  WalkCandidate,
} from "@/domain/types";
import {
  formatMinRangeAsIst,
  intervalsOverlap,
  istMinutesToUtcMs,
} from "@/domain/time";

export interface IntervalProxyResult {
  complete: boolean;
  proxyUgHm3: number | null;
  twaUgM3: number | null;
  maxUsAqi: number | null;
  hasMissingAqi: boolean;
}

const HOUR_MS = 3_600_000;
const MIN_REL_IMPROVEMENT = 0.15; // 15%
const MIN_TWA_IMPROVEMENT_UG_M3 = 5; // 5 ug/m3 time-weighted average improvement

function normalizeSortedHourly(hourly: HourlyPoint[]): HourlyPoint[] {
  const byTime = new Map<number, HourlyPoint>();
  for (const pt of hourly) {
    if (!Number.isFinite(pt.timeMs)) continue;
    byTime.set(pt.timeMs, pt);
  }
  return Array.from(byTime.values()).sort((a, b) => a.timeMs - b.timeMs);
}

/**
 * Computes PM2.5-time proxy = sum(hourly modeled PM2.5 * hours of overlap) across [startMs, endMs).
 * Each hourly point covers [pt.timeMs, pt.timeMs + 3600_000), supporting both :00 UTC (Open-Meteo)
 * and :00 IST (:30 UTC fixture) boundaries without snapping drift.
 * Requires complete coverage of non-null, finite, non-negative PM2.5 for the full duration.
 */
export function computeIntervalProxy(
  hourly: HourlyPoint[],
  startMs: number,
  endMs: number,
  preSorted?: HourlyPoint[],
): IntervalProxyResult {
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return {
      complete: false,
      proxyUgHm3: null,
      twaUgM3: null,
      maxUsAqi: null,
      hasMissingAqi: true,
    };
  }

  const sorted = preSorted ?? normalizeSortedHourly(hourly);
  const totalRequiredMs = endMs - startMs;
  let coveredMs = 0;
  let proxyUgHm3 = 0;
  let maxUsAqi: number | null = null;
  let hasMissingAqi = false;

  for (const pt of sorted) {
    const ptEnd = pt.timeMs + HOUR_MS;
    if (ptEnd <= startMs) continue;
    if (pt.timeMs >= endMs) break;

    const overlapStart = Math.max(startMs, pt.timeMs);
    const overlapEnd = Math.min(endMs, ptEnd);
    const overlapMs = overlapEnd - overlapStart;
    if (overlapMs <= 0) continue;

    if (pt.pm25 === null || !Number.isFinite(pt.pm25) || pt.pm25 < 0) {
      return {
        complete: false,
        proxyUgHm3: null,
        twaUgM3: null,
        maxUsAqi: null,
        hasMissingAqi: true,
      };
    }

    coveredMs += overlapMs;
    proxyUgHm3 += pt.pm25 * (overlapMs / HOUR_MS);

    if (pt.usAqi === null || !Number.isFinite(pt.usAqi) || pt.usAqi < 0) {
      hasMissingAqi = true;
    } else {
      maxUsAqi = maxUsAqi === null ? pt.usAqi : Math.max(maxUsAqi, pt.usAqi);
    }
  }

  if (coveredMs < totalRequiredMs) {
    return {
      complete: false,
      proxyUgHm3: null,
      twaUgM3: null,
      maxUsAqi: null,
      hasMissingAqi: true,
    };
  }

  const durationHours = totalRequiredMs / HOUR_MS;
  return {
    complete: true,
    proxyUgHm3,
    twaUgM3: proxyUgHm3 / durationHours,
    maxUsAqi,
    hasMissingAqi,
  };
}

function classifyCaution(
  maxUsAqi: number | null,
  hasMissingAqi: boolean,
  preference: HouseholdInputs["preference"],
): {
  cautionState: WalkCandidate["cautionState"];
  cautionPrimaryIndoor: boolean;
} {
  if (hasMissingAqi || maxUsAqi === null) {
    return { cautionState: "unknown_aqi", cautionPrimaryIndoor: true };
  }
  if (maxUsAqi >= 101) {
    return { cautionState: "elevated_all", cautionPrimaryIndoor: true };
  }
  if (preference === "extra_caution" && maxUsAqi > 50) {
    return { cautionState: "elevated_extra_caution", cautionPrimaryIndoor: true };
  }
  return { cautionState: "ok", cautionPrimaryIndoor: false };
}

export function buildExposureComparison(
  snapshot: ForecastSnapshot,
  inputs: HouseholdInputs,
  dayOffset: 0 | 1,
  applyWalkShiftRequested: boolean,
): ExposureComparison {
  const baselineStartMin = inputs.walkStartMin;
  const baselineEndMin = inputs.walkStartMin + inputs.walkDurationMin;

  if (snapshot.mode === "unavailable" || snapshot.hourly.length === 0) {
    return {
      status: "unknown_forecast",
      reason:
        snapshot.reason ??
        "Forecast data is unavailable, so outdoor exposure cannot be calculated.",
      baselineStartMin,
      baselineEndMin,
      baselineProxy: null,
      baselineTwa: null,
      baselineMaxUsAqi: null,
      candidate: null,
      allCandidatesCount: 0,
      cautionPrimaryIndoor: true,
      deltaProxy: null,
      percentLower: null,
      applied: false,
      effectiveStartMin: baselineStartMin,
      effectiveEndMin: baselineEndMin,
      effectiveProxy: null,
    };
  }

  const sortedHourly = normalizeSortedHourly(snapshot.hourly);
  const baselineStartMs = istMinutesToUtcMs(
    snapshot.referenceNowMs,
    dayOffset,
    baselineStartMin,
  );
  const baselineEndMs = baselineStartMs + inputs.walkDurationMin * 60_000;
  const baselineMetrics = computeIntervalProxy(
    snapshot.hourly,
    baselineStartMs,
    baselineEndMs,
    sortedHourly,
  );

  if (
    !baselineMetrics.complete ||
    baselineMetrics.proxyUgHm3 === null ||
    baselineMetrics.twaUgM3 === null
  ) {
    return {
      status: "unknown_baseline",
      reason:
        "Hourly modeled PM2.5 is missing for part or all of the baseline walk interval. Missing hours are kept unknown, never zero.",
      baselineStartMin,
      baselineEndMin,
      baselineProxy: null,
      baselineTwa: null,
      baselineMaxUsAqi: null,
      candidate: null,
      allCandidatesCount: 0,
      cautionPrimaryIndoor: true,
      deltaProxy: null,
      percentLower: null,
      applied: false,
      effectiveStartMin: baselineStartMin,
      effectiveEndMin: baselineEndMin,
      effectiveProxy: null,
    };
  }

  const pickupStartMs = istMinutesToUtcMs(
    snapshot.referenceNowMs,
    dayOffset,
    inputs.pickupStartMin,
  );
  const pickupEndMs = pickupStartMs + inputs.pickupDurationMin * 60_000;

  if (snapshot.mode === "stale") {
    return {
      status: "no_candidate",
      reason:
        "Forecast is stale (>15 min old). Baseline is shown from cached data, and new timing shifts are disabled until a fresh forecast loads.",
      baselineStartMin,
      baselineEndMin,
      baselineProxy: baselineMetrics.proxyUgHm3,
      baselineTwa: baselineMetrics.twaUgM3,
      baselineMaxUsAqi: baselineMetrics.maxUsAqi,
      candidate: null,
      allCandidatesCount: 0,
      cautionPrimaryIndoor:
        baselineMetrics.hasMissingAqi ||
        baselineMetrics.maxUsAqi === null ||
        baselineMetrics.maxUsAqi >= 101 ||
        (inputs.preference === "extra_caution" && baselineMetrics.maxUsAqi > 50),
      deltaProxy: null,
      percentLower: null,
      applied: false,
      effectiveStartMin: baselineStartMin,
      effectiveEndMin: baselineEndMin,
      effectiveProxy: baselineMetrics.proxyUgHm3,
    };
  }

  const validCandidates: WalkCandidate[] = [];
  let windowCountWithoutPickupOverlap = 0;
  let skippedPastCount = 0;

  for (
    let startMin = inputs.walkWindowStartMin;
    startMin + inputs.walkDurationMin <= inputs.walkWindowEndMin;
    startMin += 30
  ) {
    const endMin = startMin + inputs.walkDurationMin;
    const startMs = istMinutesToUtcMs(snapshot.referenceNowMs, dayOffset, startMin);
    const endMs = startMs + inputs.walkDurationMin * 60_000;

    if (startMs < snapshot.referenceNowMs) {
      skippedPastCount++;
      continue;
    }

    if (intervalsOverlap(startMs, endMs, pickupStartMs, pickupEndMs)) {
      continue;
    }

    windowCountWithoutPickupOverlap++;

    const metrics = computeIntervalProxy(
      snapshot.hourly,
      startMs,
      endMs,
      sortedHourly,
    );
    if (!metrics.complete || metrics.proxyUgHm3 === null || metrics.twaUgM3 === null) {
      continue;
    }

    const absShiftMin = Math.abs(startMin - baselineStartMin);
    const deltaProxy = baselineMetrics.proxyUgHm3 - metrics.proxyUgHm3;
    const relImprovement =
      baselineMetrics.proxyUgHm3 > 0
        ? deltaProxy / baselineMetrics.proxyUgHm3
        : 0;
    const twaImprovement = baselineMetrics.twaUgM3 - metrics.twaUgM3;

    const meetsImprovementFilter =
      baselineMetrics.proxyUgHm3 > 0 &&
      relImprovement >= MIN_REL_IMPROVEMENT &&
      twaImprovement >= MIN_TWA_IMPROVEMENT_UG_M3;

    const { cautionState, cautionPrimaryIndoor } = classifyCaution(
      metrics.maxUsAqi,
      metrics.hasMissingAqi,
      inputs.preference,
    );

    validCandidates.push({
      startMin,
      endMin,
      startMs,
      endMs,
      proxyUgHm3: metrics.proxyUgHm3,
      twaUgM3: metrics.twaUgM3,
      maxUsAqi: metrics.maxUsAqi,
      hasMissingAqi: metrics.hasMissingAqi,
      cautionState,
      eligibleToApply: meetsImprovementFilter && !cautionPrimaryIndoor,
      meetsImprovementFilter,
      absShiftMin,
    });
  }

  validCandidates.sort((a, b) => {
    if (a.proxyUgHm3 !== b.proxyUgHm3) return a.proxyUgHm3 - b.proxyUgHm3;
    if (a.absShiftMin !== b.absShiftMin) return a.absShiftMin - b.absShiftMin;
    return a.startMin - b.startMin;
  });

  const best = validCandidates[0] ?? null;

  if (!best) {
    let reason =
      "No eligible 30-minute walk window is available in the selected afternoon range.";
    if (windowCountWithoutPickupOverlap === 0 && skippedPastCount > 0) {
      reason =
        "All candidate windows in the chosen range are already in the past relative to the active clock.";
    } else if (windowCountWithoutPickupOverlap === 0) {
      reason =
        "All candidate slots overlap fixed school pickup or fall outside the configured window.";
    } else {
      reason =
        "Hourly PM2.5 readings are missing for the non-overlapping candidate slots in your window.";
    }

    return {
      status: "no_candidate",
      reason,
      baselineStartMin,
      baselineEndMin,
      baselineProxy: baselineMetrics.proxyUgHm3,
      baselineTwa: baselineMetrics.twaUgM3,
      baselineMaxUsAqi: baselineMetrics.maxUsAqi,
      candidate: null,
      allCandidatesCount: 0,
      cautionPrimaryIndoor: true,
      deltaProxy: null,
      percentLower: null,
      applied: false,
      effectiveStartMin: baselineStartMin,
      effectiveEndMin: baselineEndMin,
      effectiveProxy: baselineMetrics.proxyUgHm3,
    };
  }

  const deltaProxy = baselineMetrics.proxyUgHm3 - best.proxyUgHm3;
  const percentLower =
    baselineMetrics.proxyUgHm3 > 0
      ? (deltaProxy / baselineMetrics.proxyUgHm3) * 100
      : null;

  if (!best.meetsImprovementFilter) {
    const windowStr = formatMinRangeAsIst(
      best.startMin,
      inputs.walkDurationMin,
      dayOffset,
    );
    return {
      status: "no_candidate",
      reason: `Lowest non-overlapping slot (${windowStr}) does not reach both the 15% and 5 ug/m3 time-weighted average difference filter, so no walk shift is recommended.`,
      baselineStartMin,
      baselineEndMin,
      baselineProxy: baselineMetrics.proxyUgHm3,
      baselineTwa: baselineMetrics.twaUgM3,
      baselineMaxUsAqi: baselineMetrics.maxUsAqi,
      candidate: best,
      allCandidatesCount: validCandidates.length,
      cautionPrimaryIndoor:
        best.cautionState !== "ok" ||
        (baselineMetrics.maxUsAqi !== null && baselineMetrics.maxUsAqi >= 101),
      deltaProxy,
      percentLower,
      applied: false,
      effectiveStartMin: baselineStartMin,
      effectiveEndMin: baselineEndMin,
      effectiveProxy: baselineMetrics.proxyUgHm3,
    };
  }

  const cautionPrimaryIndoor = best.cautionState !== "ok";
  const applied = applyWalkShiftRequested && best.eligibleToApply;

  let reason: string;
  if (best.cautionState === "unknown_aqi") {
    reason =
      "Lower modeled PM2.5 window is shown as evidence, but modeled US AQI is missing for that hour, so indoor or postpone stays primary.";
  } else if (best.cautionState === "elevated_all") {
    reason = `Lower modeled PM2.5 window is shown as evidence, but modeled US AQI reaches ${best.maxUsAqi} (>=101), so indoor or postpone remains the primary option.`;
  } else if (best.cautionState === "elevated_extra_caution") {
    reason = `With extra caution selected and modeled US AQI at ${best.maxUsAqi} (>50), indoor or postpone is prioritized even though PM2.5 drops.`;
  } else {
    reason = `Shifting to ${formatMinRangeAsIst(best.startMin, inputs.walkDurationMin, dayOffset)} avoids the higher morning PM2.5 while keeping fixed school pickup untouched.`;
  }

  return {
    status: "comparable",
    reason,
    baselineStartMin,
    baselineEndMin,
    baselineProxy: baselineMetrics.proxyUgHm3,
    baselineTwa: baselineMetrics.twaUgM3,
    baselineMaxUsAqi: baselineMetrics.maxUsAqi,
    candidate: best,
    allCandidatesCount: validCandidates.length,
    cautionPrimaryIndoor,
    deltaProxy,
    percentLower,
    applied,
    effectiveStartMin: applied ? best.startMin : baselineStartMin,
    effectiveEndMin: applied ? best.endMin : baselineEndMin,
    effectiveProxy: applied ? best.proxyUgHm3 : baselineMetrics.proxyUgHm3,
  };
}
