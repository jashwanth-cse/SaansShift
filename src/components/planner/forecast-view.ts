/** Build time-accurate chart rows without assuming provider hours align with IST midnight. */
import { DAY_MS, HOUR_MS, MINUTE_MS } from "@/domain/constants";
import {
  formatUtcAsIstClock,
  getIstDayStartMs,
  intervalsOverlap,
  istMinutesToUtcMs,
} from "@/domain/time";
import type { ComputedPlan } from "@/domain/types";

/** Select the planning day's daytime readings plus all intervals used by either walk. */
export function buildForecastRows(plan: ComputedPlan, dayOffset: 0 | 1) {
  const dayStart = getIstDayStartMs(plan.snapshot.referenceNowMs) + dayOffset * DAY_MS;
  const baselineStart = istMinutesToUtcMs(
    plan.snapshot.referenceNowMs,
    dayOffset,
    plan.exposure.baselineStartMin,
  );
  const baselineEnd = baselineStart + plan.inputs.walkDurationMin * MINUTE_MS;
  return plan.hourly
    .map((point) => {
      const isBaseline = intervalsOverlap(
        point.timeMs,
        point.timeMs + HOUR_MS,
        baselineStart,
        baselineEnd,
      );
      const candidate = plan.exposure.candidate;
      const isCandidate =
        candidate !== null &&
        intervalsOverlap(point.timeMs, point.timeMs + HOUR_MS, candidate.startMs, candidate.endMs);
      const clock = formatUtcAsIstClock(point.timeMs);
      const hour = Number(clock.slice(0, 2));
      const minutes = clock.slice(3);
      const label = `${hour % 12 || 12}${minutes === "00" ? "" : `:${minutes}`}${hour < 12 ? "a" : "p"}`;
      return { ...point, isBaseline, isCandidate, label };
    })
    .filter(
      (point) =>
        point.isBaseline ||
        point.isCandidate ||
        (point.timeMs >= dayStart + 6 * HOUR_MS && point.timeMs < dayStart + 21 * HOUR_MS),
    );
}
