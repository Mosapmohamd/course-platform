import { describe, expect, it } from "vitest";
import { arrangeSessions } from "../../lib/courses-view";

const at = (id: string, start: string, end: string) => ({
  id,
  starts_at: `2026-12-${start}:00Z`,
  ends_at: `2026-12-${end}:00Z`,
});
const past = at("past", "20T10:00", "20T13:00");
const current = at("current", "27T10:00", "27T13:00");
const later = at("later", "29T10:00", "29T13:00");
const soon = at("soon", "28T10:00", "28T13:00");
const older = at("older", "10T10:00", "10T13:00");
const now = Date.parse("2026-12-27T11:00:00Z");

describe("arrangeSessions", () => {
  it("features the current session, then lists upcoming before past", () => {
    const result = arrangeSessions([past, later, current, soon, older], now);
    expect(result.featured).toEqual({ session: current, running: true });
    expect(result.others.map((s) => s.id)).toEqual(["soon", "later", "past", "older"]);
  });

  it("features the next session when none is running", () => {
    expect(arrangeSessions([later, past, soon], now).featured).toEqual({ session: soon, running: false });
  });

  it("features nothing when every session has ended", () => {
    expect(arrangeSessions([past, older], now).featured).toBeNull();
  });
});
