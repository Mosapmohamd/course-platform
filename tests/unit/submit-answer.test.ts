import { describe, expect, it, vi } from "vitest";
import { MAX_ANSWER_FILE_BYTES, checkAnswerFiles, submitAnswer } from "../../lib/submit-answer";

const SA = "70000000-0000-4000-8000-000000000101";
const USER = "00000000-0000-4000-8000-000000000201";
const folder = `${SA}/${USER}`;
const OLD_A = { path: `${folder}/0f8fad5b-d9cb-469f-a165-70867728950e.py`, name: "a.py" };
const OLD_B = { path: `${folder}/7c9e6679-7425-40de-944b-e07fc1f90ae7.py`, name: "b.py" };

const file = (name: string, size = 10) => ({ name, size, type: "" }) as unknown as File;

function deps(options: {
  submitError?: { code?: string; message: string } | null;
  submitThrows?: boolean;
  uploadFailsAt?: number;
  removeThrows?: boolean;
} = {}) {
  const uploaded: string[] = [];
  const removed: string[] = [];
  const calls: { body: string; files: { path: string; name: string }[] }[] = [];
  return {
    uploaded,
    removed,
    calls,
    upload: async (path: string) => {
      if (options.uploadFailsAt === uploaded.length) return false;
      uploaded.push(path);
      return true;
    },
    submit: async (_id: string, body: string, files: { path: string; name: string }[]) => {
      calls.push({ body, files });
      if (options.submitThrows) throw new TypeError("Failed to fetch");
      return { error: options.submitError ?? null };
    },
    remove: async (paths: string[]) => {
      if (options.removeThrows) throw new Error("boom");
      removed.push(...paths);
    },
    explainUploadFailure: async () => "upload_failed" as const,
  };
}

const input = (extra: object = {}) => ({
  sessionActivityId: SA,
  userId: USER,
  body: "إجابتي",
  kept: [],
  added: [],
  previousPaths: [],
  ...extra,
});

describe("checkAnswerFiles", () => {
  it("allows three files of exactly 10 MB", () => {
    const three = [1, 2, 3].map((i) => file(`${i}.py`, MAX_ANSWER_FILE_BYTES));
    expect(checkAnswerFiles(0, three)).toBeNull();
  });
  it("counts the files already saved", () => {
    expect(checkAnswerFiles(2, [file("a"), file("b")])).toBe("too_many_files");
  });
  it("refuses a file over 10 MB", () => {
    expect(checkAnswerFiles(0, [file("a", MAX_ANSWER_FILE_BYTES + 1)])).toBe("answer_file_too_large");
  });
});

describe("submitAnswer", () => {
  it("uploads first, then sends kept and new files with ASCII paths", async () => {
    const d = deps();
    const result = await submitAnswer(d, input({ kept: [OLD_A], added: [file("حل.ipynb")] }));
    expect(result).toEqual({ ok: true });
    expect(d.uploaded[0]).toMatch(new RegExp(`^${folder}/[0-9a-f-]{36}\\.ipynb$`));
    expect(d.calls[0].files).toEqual([OLD_A, { path: d.uploaded[0], name: "حل.ipynb" }]);
  });

  it("removes files that are no longer listed, after success", async () => {
    const d = deps();
    await submitAnswer(d, input({ kept: [OLD_A], previousPaths: [OLD_A.path, OLD_B.path] }));
    expect(d.removed).toEqual([OLD_B.path]);
  });

  it("does not report a failed cleanup as a failed answer", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const d = deps({ removeThrows: true });
    expect(await submitAnswer(d, input({ previousPaths: [OLD_B.path] }))).toEqual({ ok: true });
  });

  it.each([
    "not_authenticated", "not_enrolled", "activity_closed", "already_graded", "deadline_passed",
    "bad_file", "text_not_allowed", "files_not_allowed", "empty_answer", "too_many_files",
  ])("maps the refusal %s and deletes only the files just uploaded", async (message) => {
    const d = deps({ submitError: { code: "P0001", message } });
    const result = await submitAnswer(d, input({ added: [file("a.py")], previousPaths: [OLD_B.path] }));
    expect(result).toEqual({ ok: false, error: message });
    expect(d.removed).toEqual(d.uploaded);
  });

  it("treats any other database error as refused", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const d = deps({ submitError: { code: "57014", message: "timeout" } });
    expect(await submitAnswer(d, input({ added: [file("a.py")] }))).toEqual({ ok: false, error: "unexpected" });
    expect(d.removed).toEqual(d.uploaded);
  });

  it.each([
    { submitError: { code: "", message: "TypeError: Failed to fetch" } },
    { submitThrows: true },
  ])("deletes nothing when the result is unknown", async (options) => {
    const d = deps(options);
    const result = await submitAnswer(d, input({ added: [file("a.py")], previousPaths: [OLD_B.path] }));
    expect(result).toEqual({ ok: false, error: "result_unknown" });
    expect(d.removed).toEqual([]);
  });

  it("never calls submit when an upload fails, and removes the earlier uploads", async () => {
    const d = deps({ uploadFailsAt: 1 });
    const result = await submitAnswer(d, input({ added: [file("a.py"), file("b.py")] }));
    expect(result).toEqual({ ok: false, error: "upload_failed" });
    expect(d.calls).toEqual([]);
    expect(d.removed).toEqual(d.uploaded);
  });

  it("checks the files before uploading anything", async () => {
    const d = deps();
    const result = await submitAnswer(d, input({ added: [file("a", MAX_ANSWER_FILE_BYTES + 1)] }));
    expect(result).toEqual({ ok: false, error: "answer_file_too_large" });
    expect(d.uploaded).toEqual([]);
  });
});
