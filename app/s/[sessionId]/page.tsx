import Link from "next/link";
import { notFound } from "next/navigation";
import { CodeForm } from "@/components/attendance/code-form";
import { AnswerForm, type SavedAnswer } from "@/components/answer-form";
import { KeepLastGood } from "@/components/keep-last-good";
import { Markdown } from "@/components/markdown";
import { MaterialsList } from "@/components/materials-list";
import { SessionLive } from "@/components/session-live";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/auth";
import { textDirection } from "@/lib/direction";
import { isUuid } from "@/lib/files";
import { loadStudentSession } from "@/lib/session-data";
import { AR } from "@/lib/strings.ar";
import { createClient } from "@/lib/supabase/server";
import { formatCairo } from "@/lib/time";
import { cn } from "@/lib/utils";

export const instant = false;

function Shell({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-2xl min-w-0 flex-1 space-y-4 px-4 py-6">
      <Link href="/courses" className="text-sm text-muted-foreground hover:underline">
        ← {AR.courses.heading}
      </Link>
      {title && <h1 dir={textDirection(title)} className="text-xl font-semibold">{title}</h1>}
      {children}
    </main>
  );
}

function LoadError() {
  return (
    <Alert variant="destructive">
      <AlertDescription>{AR.activities.loadError}</AlertDescription>
    </Alert>
  );
}

function Section({
  testId,
  heading,
  failed,
  children,
}: {
  testId: string;
  heading: string;
  failed: boolean;
  children: React.ReactNode;
}) {
  return (
    <section data-testid={testId} className="min-w-0 space-y-3">
      <h2 className="text-base font-semibold">{heading}</h2>
      <KeepLastGood failed={failed} error={<LoadError />}>
        {children}
      </KeepLastGood>
    </section>
  );
}

export default async function StudentSessionPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId } = await params;
  const user = await requireUser(`/s/${sessionId}`);
  if (!isUuid(sessionId)) notFound();

  const session = await loadStudentSession(await createClient(), sessionId, user.id);
  // proxy.ts has already answered 404; this repeats the check for safety.
  if (session.status === "not_found") notFound();
  const ok = session.status === "ok" ? session : null;
  const now = new Date().getTime();

  return (
    <Shell title={ok?.title}>
      <KeepLastGood failed={!ok} error={<LoadError />}>
        {ok && (
          <div className="space-y-6">
            {/* A section that failed is asked for again on the next turn. */}
            <SessionLive
              sessionId={sessionId}
              renderedHash={ok.attendance && ok.materials && ok.work ? ok.pulse : "retry"}
            />
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">{formatCairo(ok.startsAt)}</p>
              <a
                href={ok.meetUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="join-meet"
                className={cn(buttonVariants(), "h-14 w-full text-lg")}
              >
                {AR.live.join}
              </a>
            </div>

            <Section testId="attendance-section" heading={AR.attendance.heading} failed={!ok.attendance}>
              {ok.attendance && (
                <CodeForm
                  key={`${user.id}:${sessionId}`}
                  sessionId={sessionId}
                  userId={user.id}
                  record={ok.attendance.record}
                  msUntilEnd={ok.attendance.msUntilEnd}
                />
              )}
            </Section>

            <Section testId="materials-section" heading={AR.materials.heading} failed={!ok.materials}>
              {ok.materials && <MaterialsList materials={ok.materials} />}
            </Section>

            <Section testId="work-section" heading={AR.activities.heading} failed={!ok.work}>
              {ok.work && (
                <div className="space-y-4">
                  {ok.work.length === 0 && (
                    <p className="text-sm text-muted-foreground">{AR.activities.nothingOpen}</p>
                  )}
                  {ok.work.map(({ id, due_at, closed_at, activities: activity, answer }) => {
                    const saved: SavedAnswer | null = answer
                      ? {
                          body: answer.body,
                          submittedAt: answer.submitted_at,
                          isLate: answer.is_late,
                          files: answer.submission_files.map((f) => ({
                            id: f.id,
                            path: f.storage_path,
                            name: f.name,
                          })),
                        }
                      : null;
                    return (
                      <Card
                        key={id}
                        id={activity.kind === "task" ? `task-${id}` : undefined}
                        data-testid="student-activity"
                        className="min-w-0 scroll-mt-4"
                      >
                        <CardHeader>
                          <p className="text-xs text-muted-foreground">
                            {AR.activities.kinds[activity.kind as "exercise" | "task"]} ·{" "}
                            {AR.activities.points}: {Number(activity.max_points)}
                          </p>
                          <CardTitle dir={textDirection(activity.title)} className="text-base">
                            {activity.title}
                          </CardTitle>
                          {due_at && (
                            <p className="text-sm">
                              {AR.activities.deadline}: {formatCairo(due_at)}
                            </p>
                          )}
                        </CardHeader>
                        <CardContent className="min-w-0 space-y-3">
                          <Markdown source={activity.instructions} />
                          <AnswerForm
                            key={`${user.id}:${id}`}
                            sessionActivityId={id}
                            userId={user.id}
                            acceptsText={activity.accepts_text}
                            acceptsFiles={activity.accepts_files}
                            closed={closed_at !== null}
                            graded={
                              Array.isArray(answer?.grades)
                                ? answer.grades.length > 0
                                : Boolean(answer?.grades)
                            }
                            pastDue={due_at !== null && Date.parse(due_at) < now}
                            saved={saved}
                          />
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              )}
            </Section>
          </div>
        )}
      </KeepLastGood>
    </Shell>
  );
}
