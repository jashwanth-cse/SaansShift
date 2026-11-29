import { describe, expect, it } from "vitest";
import {
  formatMinAsIst,
  formatMinRange12h,
  formatMinRangeAsIst,
  formatMinutesAsClock,
  formatUtcAsIstClock,
  formatUtcAsIstTimestamp,
  getIstDayStartMs,
  intervalsOverlap,
  istMinutesToUtcMs,
} from "@/domain/time";

describe("time conversions and bounded display", () => {
  it("uses IST calendar boundaries regardless of the machine timezone", () => {
    const now = Date.parse("2026-11-27T18:45:00Z");
    const midnight = Date.parse("2026-11-27T18:30:00Z");
    expect(getIstDayStartMs(now)).toBe(midnight);
    expect(istMinutesToUtcMs(now, 0, 0)).toBe(midnight);
    expect(istMinutesToUtcMs(now, 1, 60)).toBe(Date.parse("2026-11-28T19:30:00Z"));
  });

  it("wraps negative clocks and labels ranges on later days consistently", () => {
    expect(formatMinutesAsClock(-30)).toBe("23:30");
    expect(formatMinAsIst(60, 1)).toBe("01:00 IST (Tomorrow)");
    expect(formatMinRangeAsIst(720, 30, 1)).toBe("12:00–12:30 IST (Tomorrow)");
    expect(formatMinRangeAsIst(2880, 30)).toBe("00:00–00:30 IST (+2d)");
    expect(formatMinRange12h(2880, 30)).toBe("12:00–12:30 AM (+2d)");
    expect(formatMinRangeAsIst(1410, 60)).toBe("23:30–00:30 IST (crosses midnight)");
  });

  it.each([NaN, Infinity, -Infinity, Number.MAX_VALUE])(
    "keeps invalid timestamp %s unavailable",
    (value) => {
      expect(formatUtcAsIstClock(value)).toBe("Unavailable");
      expect(formatUtcAsIstTimestamp(value)).toBe("Unavailable");
    },
  );

  it("treats touching endpoints as separate and detects overlap from either side", () => {
    expect(intervalsOverlap(0, 30, 30, 60)).toBe(false);
    expect(intervalsOverlap(0, 31, 30, 60)).toBe(true);
    expect(intervalsOverlap(30, 60, 0, 31)).toBe(true);
  });
});
