import { describe, expect, it } from "vitest";
import { cairoToUtc, formatCairo, utcToCairoLocal } from "../../lib/time";

describe("Cairo time helpers", () => {
  it("converts winter Cairo local time (UTC+2) to UTC ISO string", () => {
    expect(cairoToUtc("2026-12-27T19:00")).toBe("2026-12-27T17:00:00.000Z");
  });

  it("converts summer Cairo local time (UTC+3) to UTC ISO string", () => {
    expect(cairoToUtc("2027-07-01T19:00")).toBe("2027-07-01T16:00:00.000Z");
  });

  it("converts UTC ISO strings back to Cairo datetime-local strings", () => {
    expect(utcToCairoLocal("2026-12-27T17:00:00.000Z")).toBe("2026-12-27T19:00");
    expect(utcToCairoLocal("2027-07-01T16:00:00.000Z")).toBe("2027-07-01T19:00");
  });

  it("handles cross-midnight Cairo local times accurately", () => {
    expect(cairoToUtc("2026-12-28T00:30")).toBe("2026-12-27T22:30:00.000Z");
    expect(utcToCairoLocal("2026-12-27T22:30:00.000Z")).toBe("2026-12-28T00:30");
  });

  it("formats UTC timestamps in Arabic with Africa/Cairo day, date and time", () => {
    const formatted = formatCairo("2026-12-27T17:00:00.000Z");
    expect(formatted).toContain("الأحد");
    expect(formatted).toContain("27");
    expect(formatted).toContain("2026");
    expect(formatted).toContain("19:00");
  });

  it("rejects malformed or impossible local timestamps", () => {
    expect(() => cairoToUtc("not-a-date")).toThrow();
    expect(() => cairoToUtc("2026-02-30T19:00")).toThrow();
  });
});
