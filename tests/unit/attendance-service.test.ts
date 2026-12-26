import { describe, expect, it, vi } from "vitest";
import {
  endAttendanceWindow,
  loadAdminAttendance,
  setAttendanceRow,
  startAttendanceWindow,
} from "../../lib/attendance-service";

const ADMIN = "00000000-0000-4000-8000-000000000101";
const SESSION = "50000000-0000-4000-8000-000000000101";
const STUDENT = "00000000-0000-4000-8000-000000000201";

type Write = { table: string; op: string; row: Record<string, unknown> };

function fake(results: Record<string, { data: unknown; error: { code: string } | null }> = {}) {
  const writes: Write[] = [];
  const defaults: Record<string, { data: unknown; error: { code: string } | null }> = {
    sessions: { data: { id: SESSION, cohort_id: "c", starts_at: "2026-12-27T17:00:00Z" }, error: null },
    enrollments: { data: { id: "e" }, error: null },
    attendance_windows: { data: [{ code: "000042" }], error: null },
    attendance: { data: [], error: null },
    ...results,
  };
  const client = {
    from(table: string) {
      let op = "select";
      const chain: unknown = new Proxy(
        {},
        {
          get(_, property: string) {
            if (["insert", "update", "upsert"].includes(property)) {
              return (row: Record<string, unknown>) => {
                op = property;
                writes.push({ table, op, row });
                return chain;
              };
            }
            const reply = op === "select" ? defaults[table] : { data: null, error: null };
            if (property === "then") return (a: never, b: never) => Promise.resolve(reply).then(a, b);
            if (property === "maybeSingle") return () => Promise.resolve(reply);
            return () => chain;
          },
        }
      );
      return chain;
    },
  };
  return { client: client as never, writes };
}

vi.spyOn(console, "error").mockImplementation(() => {});

describe("startAttendanceWindow", () => {
  it("ends open windows, then opens ten minutes with a code this session has not used", async () => {
    const { client, writes } = fake();
    const draws = [42, 42, 7];
    const now = Date.parse("2026-12-27T17:05:00Z");
    const result = await startAttendanceWindow(client, ADMIN, SESSION, {
      now: () => now,
      draw: () => draws.shift()!,
    });
    expect(result).toEqual({
      ok: true,
      data: { code: "000007", closesAt: "2026-12-27T17:15:00.000Z", msLeft: 600_000 },
    });
    expect(writes.map((w) => [w.table, w.op])).toEqual([
      ["attendance_windows", "update"],
      ["attendance_windows", "insert"],
    ]);
    expect(writes[0].row).toEqual({ closes_at: "2026-12-27T17:05:00.000Z" });
  });

  it("writes nothing for a session that is not this admin's", async () => {
    const { client, writes } = fake({ sessions: { data: null, error: null } });
    expect(await startAttendanceWindow(client, ADMIN, SESSION)).toEqual({ ok: false, error: "not_found" });
    expect(await endAttendanceWindow(client, ADMIN, SESSION)).toEqual({ ok: false, error: "not_found" });
    expect(await setAttendanceRow(client, ADMIN, SESSION, STUDENT, "late")).toEqual({
      ok: false,
      error: "not_found",
    });
    expect(writes).toEqual([]);
  });
});

describe("setAttendanceRow", () => {
  it("records a manual choice", async () => {
    const { client, writes } = fake();
    expect((await setAttendanceRow(client, ADMIN, SESSION, STUDENT, "excused")).ok).toBe(true);
    expect(writes).toMatchObject([
      { table: "attendance", op: "upsert", row: { user_id: STUDENT, status: "excused", source: "manual" } },
    ]);
  });

  it("refuses a student outside the cohort and an unknown status", async () => {
    const outside = fake({ enrollments: { data: null, error: null } });
    expect(await setAttendanceRow(outside.client, ADMIN, SESSION, STUDENT, "late")).toEqual({
      ok: false,
      error: "not_found",
    });
    const bad = fake();
    expect(await setAttendanceRow(bad.client, ADMIN, SESSION, STUDENT, "gone" as never)).toEqual({
      ok: false,
      error: "invalid_input",
    });
    expect([...outside.writes, ...bad.writes]).toEqual([]);
  });
});

describe("loadAdminAttendance", () => {
  const session = { id: SESSION, cohort_id: "c", starts_at: "2026-12-27T17:00:00Z" };

  it("returns null, never an empty roster, when any query fails", async () => {
    for (const table of ["attendance_windows", "attendance", "enrollments"]) {
      const { client } = fake({ [table]: { data: null, error: { code: "XX000" } } });
      expect(await loadAdminAttendance(client, session)).toBeNull();
    }
  });

  it("gives the time left as the server sees it", async () => {
    const { client } = fake({
      enrollments: { data: [], error: null },
      attendance_windows: { data: [{ code: "123456", closes_at: "2026-12-27T17:12:00Z" }], error: null },
    });
    const loaded = await loadAdminAttendance(client, session, Date.parse("2026-12-27T17:05:00Z"));
    expect(loaded).toMatchObject({
      window: { code: "123456", msLeft: 420_000 },
      msUntilLate: 600_000,
      lateAfter: "2026-12-27T17:15:00.000Z",
    });
  });
});
