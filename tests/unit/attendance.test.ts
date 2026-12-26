import { describe, expect, it } from "vitest";
import {
  buildRoster,
  formatLeft,
  markError,
  normalizeCode,
  syncDeadline,
} from "../../lib/attendance";

describe("normalizeCode", () => {
  it("accepts Arabic and Persian digits", () => {
    expect(normalizeCode("٤٨٢٩١٣")).toBe("482913");
    expect(normalizeCode("۴۸۲۹۱۳")).toBe("482913");
  });

  it("ignores spaces and the invisible marks a chat copy brings", () => {
    expect(normalizeCode(" 482 913\n")).toBe("482913");
    expect(normalizeCode("\u200F482\u00A0913\u200E\u2069")).toBe("482913");
  });

  it("keeps anything else, so it is refused", () => {
    expect(normalizeCode("48a913")).toBe("48a913");
  });
});

describe("markError", () => {
  it("names each refusal", () => {
    for (const name of ["wrong_code", "code_expired", "not_enrolled", "not_authenticated"]) {
      expect(markError({ code: "P0001", message: name })).toBe(name);
    }
  });

  it("tells a network failure from an unknown one", () => {
    expect(markError({ code: "", message: "TypeError: Failed to fetch" })).toBe("network");
    expect(markError({ code: "XX000", message: "boom" })).toBe("unexpected");
  });
});

describe("syncDeadline", () => {
  it("starts from the time left the server calculated", () => {
    expect(syncDeadline(undefined, 600_000, 5_000)).toBe(605_000);
  });

  it("does not move for a later render of the same window", () => {
    // The answer arrives a moment after the server calculated it.
    expect(syncDeadline(605_000, 590_500, 15_000)).toBe(605_000);
    expect(syncDeadline(605_000, 599_000, 15_000)).toBe(605_000);
  });

  it("moves earlier when the server says clearly less, as after a sleeping laptop", () => {
    expect(syncDeadline(605_000, 100_000, 15_000)).toBe(115_000);
  });
});

describe("formatLeft", () => {
  it("shows minutes and seconds, rounding up", () => {
    expect(formatLeft(600_000)).toBe("10:00");
    expect(formatLeft(59_001)).toBe("1:00");
    expect(formatLeft(1)).toBe("0:01");
    expect(formatLeft(0)).toBe("0:00");
    expect(formatLeft(-5_000)).toBe("0:00");
  });
});

describe("buildRoster", () => {
  const person = (id: string, status: "active" | "removed") => ({
    user_id: id,
    status,
    profiles: { full_name: id, email: `${id}@x` },
  });
  const record = (id: string, status: string, source = "code") => ({ user_id: id, status, source });

  it("lists every active student and counts them", () => {
    const { rows, counts } = buildRoster(
      [person("a", "active"), person("b", "active"), person("c", "active")],
      [record("a", "present"), record("b", "excused", "manual")]
    );
    expect(rows.map((r) => [r.userId, r.status, r.source])).toEqual([
      ["a", "present", "code"],
      ["b", "excused", "manual"],
      ["c", null, null],
    ]);
    expect(counts).toEqual({ present: 1, late: 0, absent: 0, excused: 1, none: 1 });
  });

  it("shows a removed student only with a record, outside the counts", () => {
    const { rows, counts } = buildRoster(
      [person("a", "removed"), person("b", "removed")],
      [record("a", "late")]
    );
    expect(rows).toMatchObject([{ userId: "a", removed: true, status: "late" }]);
    expect(counts).toEqual({ present: 0, late: 0, absent: 0, excused: 0, none: 0 });
  });
});
