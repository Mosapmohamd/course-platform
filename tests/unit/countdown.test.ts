import { describe, expect, it } from "vitest";
import { countdown } from "../../lib/countdown";

const DAY = 86_400_000;
const HOUR = 3_600_000;

describe("countdown", () => {
  it("splits the time left into days, hours, minutes and seconds", () => {
    const toStart = DAY + 5 * HOUR + 48 * 60_000 + 31_000;
    expect(countdown(toStart, toStart + HOUR)).toEqual({
      phase: "before", days: 1, hours: 5, minutes: 48, seconds: 31,
    });
  });
  it("still shows one second just before the start", () => {
    expect(countdown(1, HOUR)).toEqual({ phase: "before", days: 0, hours: 0, minutes: 0, seconds: 1 });
  });
  it("is running at the exact start", () => {
    expect(countdown(0, HOUR)).toEqual({ phase: "running" });
  });
  it("is over at the exact end, and never negative after it", () => {
    expect(countdown(-HOUR, 0)).toEqual({ phase: "over" });
    expect(countdown(-2 * HOUR, -HOUR)).toEqual({ phase: "over" });
  });
});
