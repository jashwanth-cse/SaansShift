/** Deterministic walk comparisons with complete coverage and conservative caution rules. */
import {
  CANDIDATE_STEP_MIN,
  HOUR_MS,
  MIN_REL_IMPROVEMENT,
  MIN_TWA_IMPROVEMENT_UG_M3,
  MINUTE_MS,
  US_AQI_EXTRA_CAUTION,
  US_AQI_GENERAL_CAUTION,
} from "@/domain/constants";
import { formatMinRangeAsIst, intervalsOverlap, istMinutesToUtcMs } from "@/domain/time";
import type {
  ExposureComparison,
  ForecastSnapshot,
  HouseholdInputs,
  HourlyPoint,
  WalkCandidate,
} from "@/domain/types";

/** Result of evaluating modeled PM2.5 and US AQI across a continuous time interval. */
export interface IntervalProxyResult {
  complete: boolean;
  proxyUgHm3: number | null;
  twaUgM3: number | null;
  maxUsAqi: number | null;
  hasMissingAqi: boolean;
}

interface CandidateScanResult {
  candidates: WalkCandidate[];
  windowCountWithoutPickupOverlap: number;
  skippedPastCount: number;
}

const INCOMPLETE_INTERVAL: IntervalProxyResult = {
  complete: false,
  proxyUgHm3: null,
  twaUgM3: null,
  maxUsAqi: null,
  hasMissingAqi: true,
};

function normalizeSortedHourly(hourly: HourlyPoint[]): HourlyPoint[] {
  const byTime = new Map<number, HourlyPoint>();
  for (const pt of hourly) {
    if (!Number.isFinite(pt.timeMs)) continue;
    byTime.set(pt.timeMs, pt);
  }
  return Array.from(byTime.values()).sort((a, b) => a.timeMs - b.timeMs);
}

/**
 * Evaluates caution tier from overlapping modeled US AQI and household preference.
 */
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
  if (maxUsAqi >= US_AQI_GENERAL_CAUTION) {
    return { cautionState: "elevated_all", cautionPrimaryIndoor: true };
  }
  if (preference === "extra_caution" && maxUsAqi > US_AQI_EXTRA_CAUTION) {
    return { cautionState: "elevated_extra_caution", cautionPrimaryIndoor: true };
  }
  return { cautionState: "ok", cautionPrimaryIndoor: false };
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
    return INCOMPLETE_INTERVAL;
  }

  const sorted = preSorted ?? normalizeSortedHourly(hourly);
  const totalRequiredMs = endMs - startMs;
  let coveredUntilMs = startMs;
  let proxyUgHm3 = 0;
  let maxUsAqi: number | null = null;
  let hasMissingAqi = false;

  for (const pt of sorted) {
    const ptEnd = pt.timeMs + HOUR_MS;
    if (ptEnd <= startMs) continue;
    if (pt.timeMs >= endMs) break;

    const overlapStartMs = Math.max(startMs, pt.timeMs);
    const overlapEndMs = Math.min(endMs, ptEnd);
    const overlapMs = overlapEndMs - overlapStartMs;
    if (overlapMs <= 0) continue;

    // Neither overlapping samples nor accumulated duration can prove continuous coverage.
    if (overlapStartMs !== coveredUntilMs) return INCOMPLETE_INTERVAL;

    if (pt.pm25 === null || !Number.isFinite(pt.pm25) || pt.pm25 < 0) {
      return INCOMPLETE_INTERVAL;
    }

    coveredUntilMs = overlapEndMs;
    proxyUgHm3 += pt.pm25 * (overlapMs / HOUR_MS);

    if (pt.usAqi === null || !Number.isFinite(pt.usAqi) || pt.usAqi < 0) {
      hasMissingAqi = true;
    } else {
      maxUsAqi = maxUsAqi === null ? pt.usAqi : Math.max(maxUsAqi, pt.usAqi);
    }
  }

  if (coveredUntilMs !== endMs) {
    return INCOMPLETE_INTERVAL;
  }

  return {
    complete: true,
    proxyUgHm3,
    twaUgM3: proxyUgHm3 / (totalRequiredMs / HOUR_MS),
    maxUsAqi,
    hasMissingAqi,
  };
}

function buildFallbackComparison(params: {
  status: ExposureComparison["status"];
  reason: string;
  baselineStartMin: number;
  baselineEndMin: number;
  baselineProxy: number | null;
  baselineTwa: number | null;
  baselineMaxUsAqi: number | null;
  cautionPrimaryIndoor: boolean;
  candidate?: WalkCandidate | null;
  allCandidatesCount?: number;
  deltaProxy?: number | null;
  percentLower?: number | null;
}): ExposureComparison {
  return {
    status: params.status,
    reason: params.reason,
    baselineStartMin: params.baselineStartMin,
    baselineEndMin: params.baselineEndMin,
    baselineProxy: params.baselineProxy,
    baselineTwa: params.baselineTwa,
    baselineMaxUsAqi: params.baselineMaxUsAqi,
    candidate: params.candidate ?? null,
    allCandidatesCount: params.allCandidatesCount ?? 0,
    cautionPrimaryIndoor: params.cautionPrimaryIndoor,
    deltaProxy: params.deltaProxy ?? null,
    percentLower: params.percentLower ?? null,
    applied: false,
    effectiveStartMin: params.baselineStartMin,
    effectiveEndMin: params.baselineEndMin,
    effectiveProxy: params.baselineProxy,
  };
}

function scanWalkCandidates(
  snapshot: ForecastSnapshot,
  sortedHourly: HourlyPoint[],
  inputs: HouseholdInputs,
  dayOffset: 0 | 1,
  baselineMetrics: { proxyUgHm3: number; twaUgM3: number },
  pickupStartMs: number,
  pickupEndMs: number,
): CandidateScanResult {
  const candidates: WalkCandidate[] = [];
  let windowCountWithoutPickupOverlap = 0;
  let skippedPastCount = 0;

  for (
    let startMin = inputs.walkWindowStartMin;
    startMin + inputs.walkDurationMin <= inputs.walkWindowEndMin;
    startMin += CANDIDATE_STEP_MIN
  ) {
    const endMin = startMin + inputs.walkDurationMin;
    const startMs = istMinutesToUtcMs(snapshot.referenceNowMs, dayOffset, startMin);
    const endMs = startMs + inputs.walkDurationMin * MINUTE_MS;

    if (startMs < snapshot.referenceNowMs) {
      skippedPastCount++;
      continue;
    }
    if (intervalsOverlap(startMs, endMs, pickupStartMs, pickupEndMs)) {
      continue;
    }

    windowCountWithoutPickupOverlap++;
    const metrics = computeIntervalProxy(snapshot.hourly, startMs, endMs, sortedHourly);
    if (!metrics.complete || metrics.proxyUgHm3 === null || metrics.twaUgM3 === null) {
      continue;
    }

    const deltaProxy = baselineMetrics.proxyUgHm3 - metrics.proxyUgHm3;
    const relImprovement =
      baselineMetrics.proxyUgHm3 > 0 ? deltaProxy / baselineMetrics.proxyUgHm3 : 0;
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

    candidates.push({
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
      absShiftMin: Math.abs(startMin - inputs.walkStartMin),
    });
  }

  candidates.sort((a, b) => {
    if (a.proxyUgHm3 !== b.proxyUgHm3) return a.proxyUgHm3 - b.proxyUgHm3;
    if (a.absShiftMin !== b.absShiftMin) return a.absShiftMin - b.absShiftMin;
    return a.startMin - b.startMin;
  });

  return { candidates, windowCountWithoutPickupOverlap, skippedPastCount };
}

function selectNoCandidateReason(
  windowCountWithoutPickupOverlap: number,
  skippedPastCount: number,
): string {
  if (windowCountWithoutPickupOverlap === 0 && skippedPastCount > 0) {
    return "All candidate windows in the chosen range are already in the past relative to the active clock.";
  }
  if (windowCountWithoutPickupOverlap === 0) {
    return "All candidate slots overlap fixed school pickup or fall outside the configured window.";
  }
  return "Hourly PM2.5 readings are missing for the non-overlapping candidate slots in your window.";
}

function formatComparableReason(
  best: WalkCandidate,
  walkDurationMin: number,
  dayOffset: 0 | 1,
): string {
  if (best.cautionState === "unknown_aqi") {
    return "Lower modeled PM2.5 window is shown as evidence, but modeled US AQI is missing for that hour, so indoor or postpone stays primary.";
  }
  if (best.cautionState === "elevated_all") {
    return `Lower modeled PM2.5 window is shown as evidence, but modeled US AQI reaches ${best.maxUsAqi} (>=${US_AQI_GENERAL_CAUTION}), so indoor or postpone remains the primary option.`;
  }
  if (best.cautionState === "elevated_extra_caution") {
    return `With extra caution selected and modeled US AQI at ${best.maxUsAqi} (>${US_AQI_EXTRA_CAUTION}), indoor or postpone is prioritized even though PM2.5 drops.`;
  }
  return `Shifting to ${formatMinRangeAsIst(best.startMin, walkDurationMin, dayOffset)} avoids the higher baseline PM2.5 while keeping fixed school pickup untouched.`;
}

/**
 * Compares the household's baseline walk window against eligible alternative windows inside
 * their flexible range while keeping fixed commitments locked and enforcing caution thresholds.
 */
export function buildExposureComparison(
  snapshot: ForecastSnapshot,
  inputs: HouseholdInputs,
  dayOffset: 0 | 1,
  applyWalkShiftRequested: boolean,
): ExposureComparison {
  const baselineStartMin = inputs.walkStartMin;
  const baselineEndMin = inputs.walkStartMin + inputs.walkDurationMin;

  if (snapshot.mode === "unavailable" || snapshot.hourly.length === 0) {
    return buildFallbackComparison({
      status: "unknown_forecast",
      reason:
        snapshot.reason ??
        "Forecast data is unavailable, so outdoor exposure cannot be calculated.",
      baselineStartMin,
      baselineEndMin,
      baselineProxy: null,
      baselineTwa: null,
      baselineMaxUsAqi: null,
      cautionPrimaryIndoor: true,
    });
  }

  const sortedHourly = normalizeSortedHourly(snapshot.hourly);
  const baselineStartMs = istMinutesToUtcMs(snapshot.referenceNowMs, dayOffset, baselineStartMin);
  const baselineEndMs = baselineStartMs + inputs.walkDurationMin * MINUTE_MS;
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
    return buildFallbackComparison({
      status: "unknown_baseline",
      reason:
        "Hourly modeled PM2.5 is missing for part or all of the baseline walk interval. Missing hours are kept unknown, never zero.",
      baselineStartMin,
      baselineEndMin,
      baselineProxy: null,
      baselineTwa: null,
      baselineMaxUsAqi: null,
      cautionPrimaryIndoor: true,
    });
  }

  const baselineCaution = classifyCaution(
    baselineMetrics.maxUsAqi,
    baselineMetrics.hasMissingAqi,
    inputs.preference,
  ).cautionPrimaryIndoor;

  if (snapshot.mode === "stale") {
    return buildFallbackComparison({
      status: "no_candidate",
      reason:
        "Forecast is stale (>15 min old). Baseline is shown from cached data, and new timing shifts are disabled until a fresh forecast loads.",
      baselineStartMin,
      baselineEndMin,
      baselineProxy: baselineMetrics.proxyUgHm3,
      baselineTwa: baselineMetrics.twaUgM3,
      baselineMaxUsAqi: baselineMetrics.maxUsAqi,
      cautionPrimaryIndoor: baselineCaution,
    });
  }

  const pickupStartMs = istMinutesToUtcMs(
    snapshot.referenceNowMs,
    dayOffset,
    inputs.pickupStartMin,
  );
  const pickupEndMs = pickupStartMs + inputs.pickupDurationMin * MINUTE_MS;

  const { candidates, windowCountWithoutPickupOverlap, skippedPastCount } = scanWalkCandidates(
    snapshot,
    sortedHourly,
    inputs,
    dayOffset,
    {
      proxyUgHm3: baselineMetrics.proxyUgHm3,
      twaUgM3: baselineMetrics.twaUgM3,
    },
    pickupStartMs,
    pickupEndMs,
  );

  const best = candidates[0] ?? null;
  if (!best) {
    return buildFallbackComparison({
      status: "no_candidate",
      reason: selectNoCandidateReason(windowCountWithoutPickupOverlap, skippedPastCount),
      baselineStartMin,
      baselineEndMin,
      baselineProxy: baselineMetrics.proxyUgHm3,
      baselineTwa: baselineMetrics.twaUgM3,
      baselineMaxUsAqi: baselineMetrics.maxUsAqi,
      cautionPrimaryIndoor: true,
    });
  }

  const deltaProxy = baselineMetrics.proxyUgHm3 - best.proxyUgHm3;
  const percentLower =
    baselineMetrics.proxyUgHm3 > 0 ? (deltaProxy / baselineMetrics.proxyUgHm3) * 100 : null;

  if (!best.meetsImprovementFilter) {
    const windowStr = formatMinRangeAsIst(best.startMin, inputs.walkDurationMin, dayOffset);
    return buildFallbackComparison({
      status: "no_candidate",
      reason: `Lowest non-overlapping slot (${windowStr}) does not reach both the 15% and 5 ug/m3 time-weighted average difference filter, so no walk shift is recommended.`,
      baselineStartMin,
      baselineEndMin,
      baselineProxy: baselineMetrics.proxyUgHm3,
      baselineTwa: baselineMetrics.twaUgM3,
      baselineMaxUsAqi: baselineMetrics.maxUsAqi,
      cautionPrimaryIndoor: best.cautionState !== "ok" || baselineCaution,
      candidate: best,
      allCandidatesCount: candidates.length,
      deltaProxy,
      percentLower,
    });
  }

  const cautionPrimaryIndoor = best.cautionState !== "ok";
  const applied = applyWalkShiftRequested && best.eligibleToApply;

  return {
    status: "comparable",
    reason: formatComparableReason(best, inputs.walkDurationMin, dayOffset),
    baselineStartMin,
    baselineEndMin,
    baselineProxy: baselineMetrics.proxyUgHm3,
    baselineTwa: baselineMetrics.twaUgM3,
    baselineMaxUsAqi: baselineMetrics.maxUsAqi,
    candidate: best,
    allCandidatesCount: candidates.length,
    cautionPrimaryIndoor,
    deltaProxy,
    percentLower,
    applied,
    effectiveStartMin: applied ? best.startMin : baselineStartMin,
    effectiveEndMin: applied ? best.endMin : baselineEndMin,
    effectiveProxy: applied ? best.proxyUgHm3 : baselineMetrics.proxyUgHm3,
  };
}
