import { LinkedText } from "@/components/linked-text";
import { AR } from "@/lib/strings.ar";

export type StudentWork = {
  userId: string;
  name: string;
  removed: boolean;
  answer: {
    body: string;
    submittedAt: string;
    isLate: boolean;
    files: { id: string; name: string }[];
  } | null;
};

function Badge({ children, tone }: { children: string; tone: string }) {
  return <span className={`rounded-full px-2 py-0.5 text-xs ${tone}`}>{children}</span>;
}

/** One row per student. Removed students appear only if they had submitted. */
export function SubmissionsList({ rows }: { rows: StudentWork[] }) {
  const active = rows.filter((row) => !row.removed);
  const late = active.filter((row) => row.answer?.isLate).length;
  const onTime = active.filter((row) => row.answer && !row.answer.isLate).length;
  const missing = active.filter((row) => !row.answer).length;

  return (
    <div className="space-y-2">
      <p data-testid="counts" className="text-sm font-medium">
        {AR.activities.submitted}: {onTime} · {AR.activities.late}: {late} ·{" "}
        {AR.activities.missing}: {missing}
      </p>
      {rows.length === 0 && (
        <p className="text-sm text-muted-foreground">{AR.activities.noStudents}</p>
      )}
      <ul className="space-y-1.5">
        {rows.map((row) => (
          <li key={row.userId} data-testid="submission-row" className="rounded-md border">
            <details>
              <summary className="flex cursor-pointer flex-wrap items-center gap-2 p-2 text-sm">
                <span dir="auto" className="min-w-0 [overflow-wrap:anywhere]">{row.name}</span>
                {!row.answer ? (
                  <Badge tone="bg-muted text-muted-foreground">{AR.activities.missing}</Badge>
                ) : row.answer.isLate ? (
                  <Badge tone="bg-amber-100 text-amber-800">{AR.activities.late}</Badge>
                ) : (
                  <Badge tone="bg-green-100 text-green-800">{AR.activities.submitted}</Badge>
                )}
                {row.removed && (
                  <Badge tone="bg-destructive/10 text-destructive">{AR.activities.removed}</Badge>
                )}
              </summary>
              {row.answer && (
                <div className="space-y-2 border-t p-2">
                  <p className="text-xs text-muted-foreground">{row.answer.submittedAt}</p>
                  {row.answer.body && <LinkedText text={row.answer.body} />}
                  <ul className="space-y-1">
                    {row.answer.files.map((file) => (
                      <li key={file.id}>
                        <a
                          href={`/files/submission/${file.id}`}
                          dir="auto"
                          className="text-sm text-primary underline [overflow-wrap:anywhere]"
                        >
                          {file.name}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </details>
          </li>
        ))}
      </ul>
    </div>
  );
}
