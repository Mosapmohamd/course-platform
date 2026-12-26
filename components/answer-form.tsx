"use client";

import { Check } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { LinkedText } from "@/components/linked-text";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { clearDraft, draftKey, readDraft, writeDraft } from "@/lib/draft";
import type { ErrorCode } from "@/lib/errors";
import { storedMimeType } from "@/lib/files";
import { AR } from "@/lib/strings.ar";
import { checkAnswerFiles, submitAnswer, type SubmitDeps } from "@/lib/submit-answer";
import { createClient } from "@/lib/supabase/client";
import { formatCairo } from "@/lib/time";
import { uploadWithProgress } from "@/lib/upload";
import { cn } from "@/lib/utils";

export type SavedAnswer = {
  body: string;
  submittedAt: string;
  isLate: boolean;
  files: { id: string; path: string; name: string }[];
};

function browserDeps(sessionActivityId: string): SubmitDeps {
  const supabase = createClient();
  return {
    upload: (path, file, onProgress) =>
      uploadWithProgress("submissions", path, file, storedMimeType(file.type), onProgress),
    submit: async (id, body, files) => {
      const { error } = await supabase.rpc("submit_work", {
        p_session_activity_id: id,
        p_body: body,
        p_files: files,
      });
      return { error };
    },
    remove: async (paths) => {
      const { error } = await supabase.storage.from("submissions").remove(paths);
      // The database refuses this once the activity is closed.
      if (error) console.error("answer: could not remove files", error.message);
    },
    explainUploadFailure: async () => {
      const { data, error } = await supabase
        .from("session_activities")
        .select("closed_at")
        .eq("id", sessionActivityId)
        .maybeSingle();
      if (error) return "upload_failed";
      if (!data) return "not_enrolled";
      return data.closed_at ? "activity_closed" : "upload_failed";
    },
  };
}

/** The row as the database stored it, or null if it could not be read back. */
async function readSaved(sessionActivityId: string, userId: string): Promise<SavedAnswer | null> {
  const { data } = await createClient()
    .from("submissions")
    .select("body, submitted_at, is_late, submission_files(id, storage_path, name)")
    .eq("session_activity_id", sessionActivityId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!data) return null;
  return {
    body: data.body,
    submittedAt: data.submitted_at,
    isLate: data.is_late,
    files: data.submission_files.map((f) => ({ id: f.id, path: f.storage_path, name: f.name })),
  };
}

const noSubscription = () => () => {};

export function AnswerForm({
  sessionActivityId,
  userId,
  acceptsText,
  acceptsFiles,
  closed,
  graded,
  pastDue,
  saved: loaded,
}: {
  sessionActivityId: string;
  userId: string;
  acceptsText: boolean;
  acceptsFiles: boolean;
  closed: boolean;
  graded: boolean;
  pastDue: boolean;
  saved: SavedAnswer | null;
}) {
  const router = useRouter();
  const key = draftKey(userId, sessionActivityId);
  const draft = useSyncExternalStore(noSubscription, () => readDraft(key), () => null);
  const [typed, setTyped] = useState<string | null>(null);
  const [sent, setSent] = useState<SavedAnswer | null>(null);
  const [chosen, setChosen] = useState<{ id: string; file: File }[]>([]);
  const added = chosen.map((entry) => entry.file);
  const picker = useRef<HTMLInputElement>(null);
  const [dropped, setDropped] = useState<string[]>([]);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [percent, setPercent] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const lock = useRef(false);

  useEffect(() => {
    return () => {
      setError(null);
      setChosen([]);
      setDropped([]);
    };
  }, []);

  // What this page just sent is newer than what it was rendered with.
  const saved =
    sent && (!loaded || Date.parse(sent.submittedAt) >= Date.parse(loaded.submittedAt))
      ? sent
      : loaded;
  const savedBody = saved?.body ?? "";
  const text = typed ?? draft ?? savedBody;
  const unsent = acceptsText && text !== savedBody;
  const kept = (saved?.files ?? []).filter((file) => !dropped.includes(file.path));
  const fileError = checkAnswerFiles(kept.length, added);
  const readOnly = closed || graded || (pastDue && saved !== null);
  const id = `answer-${sessionActivityId}`;

  async function send(event: React.FormEvent) {
    event.preventDefault();
    // A ref, because a second tap arrives before the button is disabled.
    if (lock.current) return;
    const body = acceptsText ? text : "";
    if (!body.trim() && kept.length + added.length === 0) {
      setError("empty_answer");
      return;
    }
    lock.current = true;
    setSending(true);
    setError(null);
    if (added.length > 0) setPercent(0);
    try {
      const result = await submitAnswer(
        browserDeps(sessionActivityId),
        {
          sessionActivityId,
          userId,
          body,
          kept: kept.map(({ path, name }) => ({ path, name })),
          added,
          previousPaths: saved?.files.map((file) => file.path) ?? [],
        },
        setPercent
      );
      if (!result.ok) {
        setError(result.error);
        return;
      }
      const stored = await readSaved(sessionActivityId, userId);
      clearDraft(key);
      setSent(stored);
      setTyped(stored ? null : body);
      setChosen([]);
      setDropped([]);
      router.refresh();
    } catch {
      setError("result_unknown");
    } finally {
      lock.current = false;
      setSending(false);
      setPercent(null);
    }
  }

  const fileLink = (file: SavedAnswer["files"][number]) => (
    <a
      href={`/files/submission/${file.id}`}
      dir="auto"
      className="inline-flex min-h-11 min-w-0 items-center text-primary underline [overflow-wrap:anywhere]"
    >
      {file.name}
    </a>
  );

  return (
    <div className="space-y-3 border-t pt-3">
      {saved && (
        <div className="flex flex-wrap items-center gap-2">
          <span
            aria-hidden="true"
            className={cn(
              "flex size-9 shrink-0 items-center justify-center rounded-full bg-done text-white",
              sent && "animate-[pop_0.35s_var(--ease)]"
            )}
          >
            <Check className="size-5" strokeWidth={3} />
          </span>
          <span className="font-semibold text-done">
            {AR.activities.arrived}: {formatCairo(saved.submittedAt)}
          </span>
          {saved.isLate && (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-sm text-amber-900">
              {AR.activities.late}
            </span>
          )}
        </div>
      )}
      {graded && <p className="text-sm text-muted-foreground">{AR.activities.gradedNotice}</p>}
      {closed && <p className="text-sm text-muted-foreground">{AR.activities.closedNotice}</p>}
      {pastDue && !closed && !graded && (
        <p className="text-sm text-amber-800">
          {saved ? AR.activities.pastDueLocked : AR.activities.pastDueFirst}
        </p>
      )}
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{AR.errors[error]}</AlertDescription>
        </Alert>
      )}

      {readOnly ? (
        <>
          {saved?.body && <LinkedText text={saved.body} />}
          {saved && saved.files.length > 0 && (
            <ul className="space-y-1">
              {saved.files.map((file) => (
                <li key={file.id}>{fileLink(file)}</li>
              ))}
            </ul>
          )}
          {unsent && text.trim() && (
            <div className="space-y-1 rounded-[10px] border border-dashed border-input p-2">
              <p className="text-sm text-amber-800">{AR.activities.notSent}</p>
              <LinkedText text={text} />
            </div>
          )}
        </>
      ) : (
        <form onSubmit={send} className="space-y-3">
          {acceptsText && (
            <div className="space-y-1.5">
              <Label htmlFor={`${id}-text`}>{AR.activities.answerLabel}</Label>
              <textarea
                id={`${id}-text`}
                dir="auto"
                rows={5}
                value={text}
                disabled={sending}
                onChange={(e) => {
                  setTyped(e.target.value);
                  writeDraft(key, e.target.value);
                }}
                className="w-full min-w-0 rounded-[10px] border-2 border-input bg-background p-3"
              />
              {unsent && <p className="text-sm text-amber-800">{AR.activities.notSent}</p>}
            </div>
          )}
          {acceptsFiles && (
            <div className="space-y-1.5">
              {kept.length > 0 && (
                <ul className="space-y-1">
                  {kept.map((file) => (
                    <li key={file.id} className="flex items-center justify-between gap-2">
                      {fileLink(file)}
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={sending}
                        aria-label={`${AR.activities.removeFile} ${file.name}`}
                        onClick={() => setDropped((paths) => [...paths, file.path])}
                      >
                        {AR.activities.removeFile}
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
              <Label htmlFor={`${id}-files`}>{AR.activities.filesLabel}</Label>
              {chosen.length > 0 && (
                <ul className="space-y-1">
                  {chosen.map(({ id: entryId, file }) => (
                    <li
                      key={entryId}
                      data-testid="chosen-file"
                      className="flex items-center justify-between gap-2"
                    >
                      <bdi className="min-w-0 text-sm [overflow-wrap:anywhere]">{file.name}</bdi>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={sending}
                        aria-label={`${AR.activities.removeFile} ${file.name}`}
                        onClick={() => {
                          setChosen((list) => list.filter((entry) => entry.id !== entryId));
                          setError(null);
                        }}
                      >
                        {AR.activities.removeFile}
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
              {/* The native control speaks the browser's language, so a button stands in for it. */}
              <input
                ref={picker}
                id={`${id}-files`}
                type="file"
                multiple
                tabIndex={-1}
                aria-hidden="true"
                disabled={sending}
                onChange={(e) => {
                  const picked = Array.from(e.target.files ?? []).map((file) => ({
                    id: crypto.randomUUID(),
                    file,
                  }));
                  setChosen((list) => [...list, ...picked]);
                  setError(null);
                  // So the same file can be picked again after it is removed.
                  e.target.value = "";
                }}
                className="sr-only"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={sending}
                onClick={() => picker.current?.click()}
              >
                {AR.activities.chooseFiles}
              </Button>
              <p className="text-sm text-muted-foreground">{AR.activities.filesHint}</p>
              {fileError && <p className="text-sm text-destructive">{AR.errors[fileError]}</p>}
            </div>
          )}
          {percent !== null && (
            <div className="flex items-center gap-2">
              <div
                role="progressbar"
                aria-label={AR.materials.uploading}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={percent}
                className="h-2 flex-1 overflow-hidden rounded-full bg-border"
              >
                <div className="h-full bg-primary" style={{ width: `${percent}%` }} />
              </div>
              <span dir="ltr" className="text-sm tabular-nums">{percent}%</span>
            </div>
          )}
          <Button type="submit" disabled={sending || fileError !== null}>
            {sending
              ? AR.activities.sending
              : saved
                ? AR.activities.update
                : AR.activities.send}
          </Button>
        </form>
      )}
    </div>
  );
}
