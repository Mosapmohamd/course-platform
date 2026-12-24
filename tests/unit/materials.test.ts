import { afterEach, describe, expect, it, vi } from "vitest";
import { deleteMaterialRow, saveMaterialRow } from "../../lib/material-service";

const ADMIN = "00000000-0000-4000-8000-000000000101";
const COURSE = "10000000-0000-4000-8000-000000000101";
const LESSON = "20000000-0000-4000-8000-000000000101";
const MATERIAL = "25000000-0000-4000-8000-000000000101";
const OLD = `${COURSE}/${LESSON}/0f8fad5b-d9cb-469f-a165-70867728950e.pdf`;
const NEW = `${COURSE}/${LESSON}/7c9e6679-7425-40de-944b-e07fc1f90ae7.pdf`;

type Call = { table: string; op: string; filters: Record<string, unknown> };
type Reply = { data?: unknown; error?: { code: string } | null };

function fake(options: {
  ownsLesson?: boolean;
  existing?: { id: string; storage_path: string | null } | null;
  writeError?: { code: string };
  objectExists?: boolean;
  referenced?: boolean;
  removeError?: boolean;
}) {
  const writes: Call[] = [];
  const removed: string[] = [];

  function reply(call: Call): Reply {
    if (call.table === "lessons") {
      return { data: options.ownsLesson === false ? null : { id: LESSON, course_id: COURSE } };
    }
    if (call.op === "select") {
      if ("storage_path" in call.filters) {
        return { data: options.referenced ? [{ id: "other" }] : [] };
      }
      const existing = options.existing ?? null;
      return { data: existing && { ...existing, lesson_id: LESSON } };
    }
    writes.push(call);
    if (options.writeError) return { data: null, error: options.writeError };
    return { data: call.op === "delete" ? [{ id: MATERIAL }] : { id: MATERIAL } };
  }

  function builder(table: string) {
    const call: Call = { table, op: "select", filters: {} };
    const resolve = () => Promise.resolve({ error: null, ...reply(call) });
    const api = {
      select: () => api,
      insert: () => ((call.op = "insert"), api),
      update: () => ((call.op = "update"), api),
      delete: () => ((call.op = "delete"), api),
      eq: (column: string, value: unknown) => ((call.filters[column] = value), api),
      limit: () => api,
      single: resolve,
      maybeSingle: resolve,
      then: (ok: (v: unknown) => unknown, fail?: (e: unknown) => unknown) =>
        resolve().then(ok, fail),
    };
    return api;
  }

  const client = {
    from: builder,
    storage: {
      from: () => ({
        info: async () =>
          options.objectExists === false
            ? { data: null, error: { message: "Object not found" } }
            : { data: { size: 10 }, error: null },
        remove: async (paths: string[]) => {
          if (options.removeError) return { data: null, error: { message: "boom" } };
          removed.push(...paths);
          return { data: paths.map((name) => ({ name })), error: null };
        },
      }),
    },
  };
  return { client: client as never, writes, removed };
}

const file = (path: string) => ({
  lessonId: LESSON,
  title: "Slides",
  position: 1,
  visibility: "always" as const,
  source: { kind: "file" as const, path, name: "محاضرة.pdf", mimeType: "application/pdf" },
});

afterEach(() => vi.restoreAllMocks());

describe("saveMaterialRow", () => {
  it("saves an uploaded file that exists inside the lesson folder", async () => {
    const db = fake({});
    expect(await saveMaterialRow(db.client, ADMIN, file(NEW))).toEqual({
      ok: true,
      data: { id: MATERIAL },
    });
    expect(db.removed).toEqual([]);
  });

  it("refuses a lesson that is not this admin's", async () => {
    const db = fake({ ownsLesson: false });
    expect(await saveMaterialRow(db.client, ADMIN, file(NEW))).toEqual({ ok: false, error: "not_found" });
    expect(db.writes).toEqual([]);
    expect(db.removed).toEqual([]);
  });

  it("refuses a path outside the lesson folder and leaves that object alone", async () => {
    const db = fake({});
    const outside = `${COURSE}/other/0f8fad5b-d9cb-469f-a165-70867728950e.pdf`;
    expect(await saveMaterialRow(db.client, ADMIN, file(outside))).toEqual({ ok: false, error: "invalid_input" });
    expect(db.writes).toEqual([]);
    expect(db.removed).toEqual([]);
  });

  it("refuses a path with no uploaded object", async () => {
    const db = fake({ objectExists: false });
    expect(await saveMaterialRow(db.client, ADMIN, file(NEW))).toEqual({ ok: false, error: "missing_file" });
    expect(db.writes).toEqual([]);
  });

  it("removes the uploaded object when saving the row fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const db = fake({ writeError: { code: "57014" } });
    expect(await saveMaterialRow(db.client, ADMIN, file(NEW))).toEqual({ ok: false, error: "unexpected" });
    expect(db.removed).toEqual([NEW]);
  });

  it("keeps an object that another row still uses when saving fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const db = fake({ writeError: { code: "23505" }, referenced: true });
    await saveMaterialRow(db.client, ADMIN, file(NEW));
    expect(db.removed).toEqual([]);
  });

  it("removes the old object after a replace", async () => {
    const db = fake({ existing: { id: MATERIAL, storage_path: OLD } });
    const result = await saveMaterialRow(db.client, ADMIN, { ...file(NEW), id: MATERIAL });
    expect(result.ok).toBe(true);
    expect(db.removed).toEqual([OLD]);
  });

  it("removes nothing when only the title changes", async () => {
    const db = fake({ existing: { id: MATERIAL, storage_path: OLD } });
    await saveMaterialRow(db.client, ADMIN, { ...file(OLD), id: MATERIAL });
    expect(db.removed).toEqual([]);
  });

  it("still succeeds, and logs, when the cleanup fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const db = fake({ existing: { id: MATERIAL, storage_path: OLD }, removeError: true });
    const result = await saveMaterialRow(db.client, ADMIN, { ...file(NEW), id: MATERIAL });
    expect(result.ok).toBe(true);
    expect(log).toHaveBeenCalled();
  });

  it("accepts http and https links only", async () => {
    const link = (url: string) => ({ ...file(NEW), source: { kind: "link" as const, url } });
    expect((await saveMaterialRow(fake({}).client, ADMIN, link("https://drive.google.com/x"))).ok).toBe(true);
    expect(await saveMaterialRow(fake({}).client, ADMIN, link("javascript:alert(1)"))).toEqual({
      ok: false,
      error: "bad_url",
    });
  });
});

describe("deleteMaterialRow", () => {
  it("deletes the row and then its object", async () => {
    const db = fake({ existing: { id: MATERIAL, storage_path: OLD } });
    expect((await deleteMaterialRow(db.client, ADMIN, MATERIAL)).ok).toBe(true);
    expect(db.removed).toEqual([OLD]);
  });

  it("keeps the object when the delete fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const db = fake({ existing: { id: MATERIAL, storage_path: OLD }, writeError: { code: "57014" } });
    expect((await deleteMaterialRow(db.client, ADMIN, MATERIAL)).ok).toBe(false);
    expect(db.removed).toEqual([]);
  });

  it("still reports success when removing the object fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const db = fake({ existing: { id: MATERIAL, storage_path: OLD }, removeError: true });
    expect((await deleteMaterialRow(db.client, ADMIN, MATERIAL)).ok).toBe(true);
  });

  it("refuses another admin's material", async () => {
    const db = fake({ ownsLesson: false, existing: { id: MATERIAL, storage_path: OLD } });
    expect(await deleteMaterialRow(db.client, ADMIN, MATERIAL)).toEqual({ ok: false, error: "not_found" });
    expect(db.writes).toEqual([]);
  });
});
