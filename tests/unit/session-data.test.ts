import { describe, expect, it, vi } from "vitest";
import { loadStudentSession } from "../../lib/session-data";

type Result = { data: unknown; error: { code: string } | null };
const ok = (data: unknown): Result => ({ data, error: null });
const failed: Result = { data: null, error: { code: "XX000" } };

/** Answers every query on a table with one fixed result. */
function client(overrides: Record<string, Result> = {}) {
  const results: Record<string, Result> = {
    rpc: ok("hash"),
    sessions: ok({
      id: "s",
      cohort_id: "c",
      lesson_id: "l",
      starts_at: "2026-12-27T17:00:00Z",
      meet_url: null,
      lessons: { title: "الدوال" },
      cohorts: { meet_url: "https://meet.google.com/aaa-bbbb-ccc" },
    }),
    enrollments: ok({ id: "e" }),
    materials: ok([]),
    session_activities: ok([]),
    submissions: ok([]),
    attendance: ok(null),
    ...overrides,
  };
  const query = (result: Result) => {
    const chain: unknown = new Proxy(
      {},
      {
        get(_, property) {
          if (property === "then") return (a: never, b: never) => Promise.resolve(result).then(a, b);
          if (property === "maybeSingle") return () => Promise.resolve(result);
          return () => chain;
        },
      }
    );
    return chain;
  };
  return {
    from: (table: string) => query(results[table]),
    rpc: () => query(results.rpc),
  } as never;
}

vi.spyOn(console, "error").mockImplementation(() => {});

async function load(overrides: Record<string, Result> = {}) {
  return loadStudentSession(client(overrides), "s", "u");
}

describe("loadStudentSession", () => {
  it("uses the session's own link, else the cohort's", async () => {
    const fallback = await load();
    expect(fallback).toMatchObject({ status: "ok", meetUrl: "https://meet.google.com/aaa-bbbb-ccc" });
  });

  it("keeps the meeting link and exercises when materials fail", async () => {
    expect(await load({ materials: failed })).toMatchObject({
      status: "ok",
      meetUrl: "https://meet.google.com/aaa-bbbb-ccc",
      materials: null,
      work: [],
    });
  });

  it("keeps the meeting link and materials when exercises or answers fail", async () => {
    for (const table of ["session_activities", "submissions"]) {
      expect(await load({ [table]: failed })).toMatchObject({ status: "ok", materials: [], work: null });
    }
  });

  it("fails as a whole only without the session or the enrollment", async () => {
    expect((await load({ sessions: failed })).status).toBe("error");
    expect((await load({ enrollments: failed })).status).toBe("error");
    expect((await load({ sessions: ok(null) })).status).toBe("not_found");
    expect((await load({ enrollments: ok(null) })).status).toBe("not_found");
  });

  it("works without a live hash", async () => {
    expect(await load({ rpc: failed })).toMatchObject({ status: "ok", pulse: null });
  });

  it("keeps the rest of the page when attendance fails", async () => {
    expect(await load({ attendance: failed })).toMatchObject({
      status: "ok",
      materials: [],
      work: [],
      attendance: null,
    });
  });

  it("returns this student's record", async () => {
    const marked_at = "2026-12-27T17:03:00Z";
    expect(await load({ attendance: ok({ status: "late", marked_at }) })).toMatchObject({
      attendance: { record: { status: "late", markedAt: marked_at } },
    });
  });
});
