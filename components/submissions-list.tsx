"use client";

import { useEffect, useId, useState } from "react";
import { LinkedText } from "@/components/linked-text";
import { SubmittedFiles } from "@/components/preview/submitted-files";
import { AR } from "@/lib/strings.ar";
import { cn } from "@/lib/utils";

export type StudentWork = {
  userId: string;
  name: string;
  removed: boolean;
  answer: {
    body: string;
    submittedAt: string;
    isLate: boolean;
    files: { id: string; name: string; size: number | null }[];
  } | null;
};

/**
 * How many handed in, and one button per student that opens that answer in
 * place. Removed students appear only if they had submitted, and are not counted.
 */
export function SubmissionsList({ rows }: { rows: StudentWork[] }) {
  // By student, so a refresh of the list leaves the open answer as it was.
  const [openUser, setOpenUser] = useState<string | null>(null);
  const panelId = useId();
  // Next.js keeps a page left by a link alive, but runs this.
  useEffect(() => () => setOpenUser(null), []);

  const active = rows.filter((row) => !row.removed);
  const handedIn = active.filter((row) => row.answer).length;
  const t = AR.activities;

  if (rows.length === 0) return <p className="text-sm text-muted-foreground">{t.noStudents}</p>;

  return (
    <div className="space-y-2">
      <p data-testid="counts" className="font-medium">
        {t.submitted} {handedIn} {t.of} {active.length}
      </p>
      <div
        data-testid="submitted-bar"
        role="progressbar"
        aria-label={t.submitted}
        aria-valuemin={0}
        aria-valuenow={handedIn}
        aria-valuemax={active.length}
        className="h-3 overflow-hidden rounded-full bg-muted"
      >
        <div
          className="h-full origin-right bg-primary transition-transform duration-500"
          style={{ transform: `scaleX(${active.length ? handedIn / active.length : 0})` }}
        />
      </div>
      <ul className="flex flex-wrap gap-2 pt-1">
        {rows.map((row) => {
          const open = openUser === row.userId;
          const state = !row.answer ? "missing" : row.answer.isLate ? "late" : "submitted";
          return (
            <li key={row.userId} data-testid="submission-row" className="contents">
              <button
                type="button"
                data-testid="student-chip"
                data-state={state}
                aria-expanded={open}
                aria-controls={open ? panelId : undefined}
                onClick={() => setOpenUser(open ? null : row.userId)}
                className={cn(
                  "flex min-h-11 max-w-full items-center gap-1.5 rounded-full border-2 border-input bg-background px-3 text-right text-sm hover:bg-muted",
                  state === "missing" && "border-dashed text-muted-foreground",
                  open && "border-primary bg-muted"
                )}
              >
                {/* The place for the tick is kept, so an answer arriving does not move the others. */}
                <span className="flex size-4 shrink-0 items-center justify-center text-done">
                  {row.answer && (
                    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="m5 12.500 4.500 4.500L19 7.500" />
                    </svg>
                  )}
                </span>
                {state === "submitted" && <span className="sr-only">{t.submitted}</span>}{" "}
                <bdi className="min-w-0 [overflow-wrap:anywhere]">{row.name}</bdi>{" "}
                {state === "late" && <span className="font-semibold text-warning">{t.late}</span>}
                {state === "missing" && <span className="sr-only">{t.missing}</span>}{" "}
                {row.removed && <span className="text-destructive">{t.removed}</span>}
              </button>
              {open && (
                // After every chip, on a line of its own.
                <div id={panelId} data-testid="student-answer" className="order-1 w-full min-w-0 basis-full space-y-2 rounded-xl border p-3">
                  <p className="font-medium">
                    <bdi className="[overflow-wrap:anywhere]">{row.name}</bdi>
                  </p>
                  {row.answer ? (
                    <>
                      <p className="text-sm text-muted-foreground">
                        {row.answer.submittedAt}
                        {row.answer.isLate && ` · ${t.late}`}
                      </p>
                      {row.answer.body && <LinkedText text={row.answer.body} />}
                      <SubmittedFiles key={row.userId} files={row.answer.files} studentName={row.name} />
                    </>
                  ) : (
                    <p className="text-sm text-muted-foreground">{t.missing}</p>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
