import { afterEach, describe, expect, it, vi } from "vitest";
import {
  closeActivityRow,
  deleteActivityRow,
  openActivityRow,
  saveActivityRow,
} from "../../lib/activity-service";

const ADMIN = "00000000-0000-4000-8000-000000000101";
const LESSON = "20000000-0000-4000-8000-000000000101";
const ACTIVITY = "30000000-0000-4000-8000-000000000101";
const SESSION = "50000000-0000-4000-8000-000000000101";
const SA = "70000000-0000-4000-8000-000000000101";

type Call = { table: string; op: string; row?: Record<string, unknown> };

function fake(options: {
  ownsLesson?: boolean;
  ownsSession?: boolean;
  activity?: { kind: string; lesson_id: string } | null;
  opened?: { id: string } | null;
  writeError?: { code: string };
} = {}) {
  const writes: Call[] = [];

  function reply(call: Call) {
    if (call.op !== "select") {
      writes.push(call);
      if (options.writeError) return { data: null, error: options.writeError };
      const one = { id: call.table === "activities" ? ACTIVITY : SA };
      return { data: call.op === "delete" ? [one] : one, error: null };
    }
    const rows: Record<string, unknown> = {
      lessons: options.ownsLesson === false ? null : { id: LESSON },
      sessions: options.ownsSession === false ? null : { id: SESSION, lesson_id: LESSON },
      activities:
        options.activity === null
          ? null
          : { id: ACTIVITY, ...(options.activity ?? { kind: "exercise", lesson_id: LESSON }) },
      session_activities: options.opened ? { ...options.opened, session_id: SESSION } : null,
    };
    return { data: rows[call.table], error: null };
  }

  const client = {
    from(table: string) {
      const call: Call = { table, op: "select" };
      const resolve = () => Promise.resolve(reply(call));
      const write = (op: string) => (row?: Record<string, unknown>) => {
        call.op = op;
        call.row = row;
        return api;
      };
      const api = {
        select: () => api,
        insert: write("insert"),
        update: write("update"),
        delete: write("delete"),
        eq: () => api,
        single: resolve,
        maybeSingle: resolve,
        then: (ok: (v: unknown) => unknown, fail?: (e: unknown) => unknown) => resolve().then(ok, fail),
      };
      return api;
    },
  };
  return { client: client as never, writes };
}

const activity = (extra: object = {}) => ({
  lessonId: LESSON,
  kind: "exercise" as const,
  title: "تمرين",
  instructions: "**اكتب**",
  position: 1,
  maxPoints: 10,
  acceptsText: true,
  acceptsFiles: false,
  ...extra,
});

afterEach(() => vi.restoreAllMocks());

describe("saveActivityRow", () => {
  it("saves a valid activity", async () => {
    const f = fake();
    expect(await saveActivityRow(f.client, ADMIN, activity())).toEqual({ ok: true, data: { id: ACTIVITY } });
    expect(f.writes[0].row).toMatchObject({ accepts_text: true, accepts_files: false, max_points: 10 });
  });
  it("needs text or files", async () => {
    const f = fake();
    const result = await saveActivityRow(f.client, ADMIN, activity({ acceptsText: false }));
    expect(result).toEqual({ ok: false, error: "nothing_accepted" });
    expect(f.writes).toEqual([]);
  });
  it.each([{ title: "  " }, { maxPoints: 0 }, { maxPoints: 1.5 }, { kind: "quiz" }])(
    "refuses %o", async (bad) => {
      const f = fake();
      expect(await saveActivityRow(f.client, ADMIN, activity(bad))).toEqual({ ok: false, error: "invalid_input" });
    });
  it("refuses another admin's lesson", async () => {
    const f = fake({ ownsLesson: false });
    expect(await saveActivityRow(f.client, ADMIN, activity())).toEqual({ ok: false, error: "not_found" });
    expect(f.writes).toEqual([]);
  });
});

describe("deleteActivityRow", () => {
  it("explains that an opened activity cannot be deleted", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const f = fake({ writeError: { code: "23503" } });
    expect(await deleteActivityRow(f.client, ADMIN, ACTIVITY)).toEqual({ ok: false, error: "activity_in_use" });
  });
});

describe("openActivityRow", () => {
  it("opens an exercise with no deadline, even if one is sent", async () => {
    const f = fake();
    const result = await openActivityRow(f.client, ADMIN, {
      sessionId: SESSION, activityId: ACTIVITY, dueAtLocal: "2026-12-27T19:00",
    });
    expect(result).toEqual({ ok: true, data: { sessionActivityId: SA } });
    expect(f.writes[0].row).toMatchObject({ due_at: null });
  });
  it("needs a deadline for a task", async () => {
    const f = fake({ activity: { kind: "task", lesson_id: LESSON } });
    const result = await openActivityRow(f.client, ADMIN, { sessionId: SESSION, activityId: ACTIVITY });
    expect(result).toEqual({ ok: false, error: "due_required" });
    expect(f.writes).toEqual([]);
  });
  it("reads the deadline as Cairo time", async () => {
    const f = fake({ activity: { kind: "task", lesson_id: LESSON } });
    await openActivityRow(f.client, ADMIN, {
      sessionId: SESSION, activityId: ACTIVITY, dueAtLocal: "2026-12-27T19:00",
    });
    expect(f.writes[0].row).toMatchObject({ due_at: "2026-12-27T17:00:00.000Z" });
  });
  it("reopens by clearing closed_at on the same row", async () => {
    const f = fake({ opened: { id: SA } });
    await openActivityRow(f.client, ADMIN, { sessionId: SESSION, activityId: ACTIVITY });
    expect(f.writes).toEqual([
      { table: "session_activities", op: "update", row: { due_at: null, closed_at: null } },
    ]);
  });
  it("refuses another lesson's activity and another admin's session", async () => {
    const other = fake({ activity: { kind: "exercise", lesson_id: "20000000-0000-4000-8000-000000000999" } });
    const input = { sessionId: SESSION, activityId: ACTIVITY };
    expect(await openActivityRow(other.client, ADMIN, input)).toEqual({ ok: false, error: "not_found" });
    const foreign = fake({ ownsSession: false });
    expect(await openActivityRow(foreign.client, ADMIN, input)).toEqual({ ok: false, error: "not_found" });
    expect([...other.writes, ...foreign.writes]).toEqual([]);
  });
});

describe("closeActivityRow", () => {
  it("refuses another admin's session", async () => {
    const f = fake({ opened: { id: SA }, ownsSession: false });
    expect(await closeActivityRow(f.client, ADMIN, SA)).toEqual({ ok: false, error: "not_found" });
    expect(f.writes).toEqual([]);
  });
});
