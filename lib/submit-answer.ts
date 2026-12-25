import type { ErrorCode } from "./errors";
import { storagePath } from "./files";

export const MAX_ANSWER_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_ANSWER_FILES = 3;

export type AnswerFile = { path: string; name: string };

export type SubmitDeps = {
  upload: (path: string, file: File, onProgress: (percent: number) => void) => Promise<boolean>;
  submit: (
    sessionActivityId: string,
    body: string,
    files: AnswerFile[]
  ) => Promise<{ error: { code?: string; message: string } | null }>;
  remove: (paths: string[]) => Promise<void>;
  explainUploadFailure: () => Promise<ErrorCode>;
};

/** Every error submit_work raises. */
const REFUSALS: ErrorCode[] = [
  "not_authenticated", "not_enrolled", "activity_closed", "already_graded", "deadline_passed",
  "bad_file", "text_not_allowed", "files_not_allowed", "empty_answer", "too_many_files",
];

export function checkAnswerFiles(
  savedCount: number,
  added: { size: number }[]
): "too_many_files" | "answer_file_too_large" | null {
  if (savedCount + added.length > MAX_ANSWER_FILES) return "too_many_files";
  if (added.some((file) => file.size > MAX_ANSWER_FILE_BYTES)) return "answer_file_too_large";
  return null;
}

/** Cleanup never turns a finished action into a failed one. */
async function removeQuietly(deps: SubmitDeps, paths: string[]) {
  if (paths.length === 0) return;
  try {
    await deps.remove(paths);
  } catch (error) {
    console.error("answer: could not remove files", error);
  }
}

/** Uploads, then submits, then removes whatever the saved answer no longer lists. */
export async function submitAnswer(
  deps: SubmitDeps,
  input: {
    sessionActivityId: string;
    userId: string;
    body: string;
    kept: AnswerFile[];
    added: File[];
    previousPaths: string[];
  },
  onProgress: (percent: number) => void = () => {}
): Promise<{ ok: true } | { ok: false; error: ErrorCode }> {
  const { sessionActivityId, userId, body, kept, added, previousPaths } = input;
  const badFiles = checkAnswerFiles(kept.length, added);
  if (badFiles) return { ok: false, error: badFiles };

  const uploaded: AnswerFile[] = [];
  const uploadedPaths = () => uploaded.map((file) => file.path);
  for (const [index, file] of added.entries()) {
    const path = storagePath(`${sessionActivityId}/${userId}`, file.name);
    const sent = await deps
      .upload(path, file, (percent) => onProgress(Math.round((index * 100 + percent) / added.length)))
      .catch(() => false);
    if (!sent) {
      // Nothing was submitted, so these files are certainly unused.
      await removeQuietly(deps, uploadedPaths());
      return { ok: false, error: await deps.explainUploadFailure().catch(() => "upload_failed" as const) };
    }
    uploaded.push({ path, name: file.name });
  }

  const files = [...kept, ...uploaded];
  let error: { code?: string; message: string } | null;
  try {
    ({ error } = await deps.submit(sessionActivityId, body, files));
  } catch {
    return { ok: false, error: "result_unknown" };
  }

  if (error) {
    // Without a database code the request may or may not have arrived.
    if (!error.code) return { ok: false, error: "result_unknown" };
    await removeQuietly(deps, uploadedPaths());
    const refusal = REFUSALS.find((code) => code === error.message);
    if (!refusal) console.error("answer: submit failed", error.code);
    return { ok: false, error: refusal ?? "unexpected" };
  }

  const listed = new Set(files.map((file) => file.path));
  await removeQuietly(deps, previousPaths.filter((path) => !listed.has(path)));
  return { ok: true };
}
