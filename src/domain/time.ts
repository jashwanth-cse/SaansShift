/** UTC arithmetic and locale-independent display of the fixed Asia/Kolkata offset. */
import { DAY_MS, HOUR_MS, MINUTE_MS, MINUTES_PER_DAY } from "@/domain/constants";

const IST_OFFSET_MS = 5.5 * HOUR_MS;
const MINUTES_PER_HOUR = 60;

function clockMinutes(minutes: number): number {
  return ((Math.round(minutes) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
}

function daySuffix(day: number): string {
  return day === 1 ? " (Tomorrow)" : ` (+${day}d)`;
}

function rangeDaySuffix(startMin: number, endMin: number, dayOffset: 0 | 1): string {
  const startDay = dayOffset + Math.floor(startMin / MINUTES_PER_DAY);
  const endDay = dayOffset + Math.floor(endMin / MINUTES_PER_DAY);
  if (startDay === 0 && endDay === 0) return "";
  return startDay === endDay ? daySuffix(startDay) : " (crosses midnight)";
}

function clock12hParts(minutes: number): { clock: string; period: "AM" | "PM" } {
  const normalized = clockMinutes(minutes);
  const hour = Math.floor(normalized / MINUTES_PER_HOUR);
  const minute = String(normalized % MINUTES_PER_HOUR).padStart(2, "0");
  return { clock: `${hour % 12 || 12}:${minute}`, period: hour >= 12 ? "PM" : "AM" };
}

/** Return UTC epoch milliseconds at IST midnight on the supplied instant's calendar date. */
export function getIstDayStartMs(utcMs: number): number {
  return Math.floor((utcMs + IST_OFFSET_MS) / DAY_MS) * DAY_MS - IST_OFFSET_MS;
}

/** Convert minutes on the scenario's IST day (or tomorrow) to UTC epoch milliseconds. */
export function istMinutesToUtcMs(
  referenceNowMs: number,
  dayOffset: 0 | 1,
  minutesFromMidnight: number,
): number {
  return (
    getIstDayStartMs(referenceNowMs) +
    (dayOffset * MINUTES_PER_DAY + minutesFromMidnight) * MINUTE_MS
  );
}

/** Format minutes as a 24-hour clock, wrapping at midnight without a day label. */
export function formatMinutesAsClock(minuteOfDay: number): string {
  const normalized = clockMinutes(minuteOfDay);
  const hour = String(Math.floor(normalized / MINUTES_PER_HOUR)).padStart(2, "0");
  return `${hour}:${String(normalized % MINUTES_PER_HOUR).padStart(2, "0")}`;
}

/** Format minutes as a 12-hour clock, wrapping at midnight. */
export function formatMinAs12h(minuteOfDay: number): string {
  const { clock, period } = clock12hParts(minuteOfDay);
  return `${clock} ${period}`;
}

/** Format an IST range with shared AM/PM suffixes and explicit day changes. */
export function formatMinRange12h(
  startMin: number,
  durationMin: number,
  dayOffset: 0 | 1 = 0,
): string {
  const endMin = startMin + durationMin;
  const start = clock12hParts(startMin);
  const end = clock12hParts(endMin);
  const startPeriod = start.period === end.period ? "" : ` ${start.period}`;
  return `${start.clock}${startPeriod}–${end.clock} ${end.period}${rangeDaySuffix(startMin, endMin, dayOffset)}`;
}

/** Format an IST clock with a tomorrow or later-day label when applicable. */
export function formatMinAsIst(minutesFromMidnight: number, dayOffset: 0 | 1 = 0): string {
  const totalDay = dayOffset + Math.floor(Math.round(minutesFromMidnight) / MINUTES_PER_DAY);
  return `${formatMinutesAsClock(minutesFromMidnight)} IST${totalDay > 0 ? daySuffix(totalDay) : ""}`;
}

/** Format an IST range using 24-hour clocks and explicit day changes. */
export function formatMinRangeAsIst(
  startMin: number,
  durationMin: number,
  dayOffset: 0 | 1 = 0,
): string {
  const endMin = startMin + durationMin;
  return `${formatMinutesAsClock(startMin)}–${formatMinutesAsClock(endMin)} IST${rangeDaySuffix(startMin, endMin, dayOffset)}`;
}

const IST_TIMESTAMP_FMT = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
const IST_CLOCK_FMT = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** Format a valid UTC timestamp in IST; missing or invalid values remain unavailable. */
export function formatUtcAsIstTimestamp(utcMs: number | null): string {
  if (utcMs === null || !Number.isFinite(new Date(utcMs).getTime())) return "Unavailable";
  return `${IST_TIMESTAMP_FMT.format(new Date(utcMs))} IST`;
}

/** Format a valid UTC instant as an IST clock; invalid values remain unavailable. */
export function formatUtcAsIstClock(utcMs: number): string {
  if (!Number.isFinite(new Date(utcMs).getTime())) return "Unavailable";
  return IST_CLOCK_FMT.format(new Date(utcMs));
}

/** Test half-open intervals: touching endpoints are not overlaps. */
export function intervalsOverlap(
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number,
): boolean {
  return aStart < bEnd && bStart < aEnd;
}
