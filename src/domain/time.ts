const IST_OFFSET_MS = 5.5 * 3600_000; // Asia/Kolkata is fixed UTC+05:30 (no DST)

/**
 * Returns the UTC epoch ms corresponding to 00:00:00.000 IST on the IST calendar date of `utcMs`.
 */
export function getIstDayStartMs(utcMs: number): number {
  const istShifted = utcMs + IST_OFFSET_MS;
  const istMidnightShifted = Math.floor(istShifted / 86_400_000) * 86_400_000;
  return istMidnightShifted - IST_OFFSET_MS;
}

/**
 * Converts a dayOffset (0 = scenario today, 1 = tomorrow) and minutes from 00:00 IST into UTC epoch ms.
 */
export function istMinutesToUtcMs(
  referenceNowMs: number,
  dayOffset: 0 | 1,
  minutesFromMidnight: number,
): number {
  const dayStart = getIstDayStartMs(referenceNowMs);
  return dayStart + (dayOffset * 1440 + minutesFromMidnight) * 60_000;
}

/**
 * Formats minutes from 00:00 IST as HH:MM IST (marking +1d when >= 1440).
 */
export function formatMinutesAsClock(minuteOfDay: number): string {
  const normalized = ((Math.round(minuteOfDay) % 1440) + 1440) % 1440;
  const hh = String(Math.floor(normalized / 60)).padStart(2, "0");
  const mm = String(normalized % 60).padStart(2, "0");
  return `${hh}:${mm}`;
}

export function formatMinAs12h(minuteOfDay: number): string {
  const normalized = ((Math.round(minuteOfDay) % 1440) + 1440) % 1440;
  const h24 = Math.floor(normalized / 60);
  const mm = String(normalized % 60).padStart(2, "0");
  const suffix = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${mm} ${suffix}`;
}

export function formatMinRange12h(
  startMin: number,
  durationMin: number,
  dayOffset: 0 | 1 = 0,
): string {
  const endMin = startMin + durationMin;
  const startNorm = ((Math.round(startMin) % 1440) + 1440) % 1440;
  const endNorm = ((Math.round(endMin) % 1440) + 1440) % 1440;

  const startPeriod = Math.floor(startNorm / 60) >= 12 ? "PM" : "AM";
  const endPeriod = Math.floor(endNorm / 60) >= 12 ? "PM" : "AM";

  const fmtNoPeriod = (norm: number) => {
    const h24 = Math.floor(norm / 60);
    const mm = String(norm % 60).padStart(2, "0");
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    return `${h12}:${mm}`;
  };

  const startDay = dayOffset + Math.floor(startMin / 1440);
  const endDay = dayOffset + Math.floor(endMin / 1440);
  const dayTag =
    startDay === 0 && endDay === 0
      ? ""
      : startDay === endDay
        ? startDay === 1
          ? " (Tomorrow)"
          : ` (+${startDay}d)`
        : " (crosses midnight)";

  if (startPeriod === endPeriod) {
    return `${fmtNoPeriod(startNorm)}–${fmtNoPeriod(endNorm)} ${endPeriod}${dayTag}`;
  }
  return `${fmtNoPeriod(startNorm)} ${startPeriod}–${fmtNoPeriod(endNorm)} ${endPeriod}${dayTag}`;
}

export function formatMinAsIst(minutesFromMidnight: number, dayOffset: 0 | 1 = 0): string {
  const totalMins = Math.round(minutesFromMidnight);
  const extraDays = Math.floor(totalMins / 1440);
  const modMins = ((totalMins % 1440) + 1440) % 1440;
  const hh = String(Math.floor(modMins / 60)).padStart(2, "0");
  const mm = String(modMins % 60).padStart(2, "0");
  const totalDay = dayOffset + extraDays;
  const suffix = totalDay > 0 ? (totalDay === 1 ? " (Tomorrow)" : ` (+${totalDay}d)`) : "";
  return `${hh}:${mm} IST${suffix}`;
}

export function formatMinRangeAsIst(
  startMin: number,
  durationMin: number,
  dayOffset: 0 | 1 = 0,
): string {
  const endMin = startMin + durationMin;
  const startDay = dayOffset + Math.floor(startMin / 1440);
  const endDay = dayOffset + Math.floor(endMin / 1440);

  const fmtClock = (m: number) => {
    const mod = ((Math.round(m) % 1440) + 1440) % 1440;
    return `${String(Math.floor(mod / 60)).padStart(2, "0")}:${String(mod % 60).padStart(2, "0")}`;
  };

  const dayTag =
    startDay === 0 && endDay === 0
      ? ""
      : startDay === endDay
        ? startDay === 1
          ? " (Tomorrow)"
          : ` (+${startDay}d)`
        : ` (crosses midnight)`;

  return `${fmtClock(startMin)}–${fmtClock(endMin)} IST${dayTag}`;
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

export function formatUtcAsIstTimestamp(utcMs: number | null): string {
  if (utcMs === null || !Number.isFinite(utcMs)) {
    return "Unavailable";
  }
  return `${IST_TIMESTAMP_FMT.format(new Date(utcMs))} IST`;
}

export function formatUtcAsIstClock(utcMs: number): string {
  return IST_CLOCK_FMT.format(new Date(utcMs));
}

export function intervalsOverlap(
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number,
): boolean {
  return aStart < bEnd && bStart < aEnd;
}
