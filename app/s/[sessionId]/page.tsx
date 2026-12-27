import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CodeForm } from "@/components/attendance/code-form";
import { AnswerForm, type SavedAnswer } from "@/components/answer-form";
import { ArrivingList } from "@/components/arriving-list";
import { Countdown } from "@/components/countdown";
import { JoinMeet } from "@/components/join-meet";
import { Hero, PageBody, PageHeader } from "@/components/page-header";
import { KeepLastGood } from "@/components/keep-last-good";
import { Markdown } from "@/components/markdown";
import { MaterialsList } from "@/components/materials-list";
import { SessionLive } from "@/components/session-live";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/auth";
import { textDirection } from "@/lib/direction";
import { isUuid } from "@/lib/files";
import { loadStudentSession } from "@/lib/session-data";
import { AR } from "@/lib/strings.ar";
import { createClient } from "@/lib/supabase/server";
import { formatCairo, formatCairoClock } from "@/lib/time";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: AR.titles.session };

export const instant = false;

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
  className,
  children,
}: {
  testId: string;
  heading: string;
  failed: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section data-testid={testId} className={cn("min-w-0 space-y-3", className)}>
      <h2 className="text-xl font-bold">{heading}</h2>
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

  const clock = ok && {
    sessionId,
    startsAt: ok.startsAt,
    endsAt: ok.endsAt,
    msToStart: Date.parse(ok.startsAt) - now,
    msToEnd: Date.parse(ok.endsAt) - now,
  };

  return (
    <main className="min-w-0 flex-1">
      <PageHeader userName={user.fullName} home={{ href: "/courses", label: `← ${AR.courses.heading}` }} />
      <KeepLastGood
        failed={!ok}
        error={
          <PageBody>
            <LoadError />
          </PageBody>
        }
      >
        {ok && (
          <>
            {/* A section that failed is asked for again on the next turn. */}
            <SessionLive
              sessionId={sessionId}
              renderedHash={ok.attendance && ok.materials && ok.work ? ok.pulse : "retry"}
            />
            <Hero
              title={ok.title}
              subtitle={formatCairo(ok.startsAt)}
              aside={<Countdown {...clock!} endsLabel={`${AR.countdown.endsAt} ${formatCairoClock(ok.endsAt)}`} />}
            >
              <JoinMeet href={ok.meetUrl} testId="join-meet" {...clock!} />
            </Hero>

            {/* The order here is the phone's; wide screens put the work beside the rest. */}
            <PageBody className="grid items-start gap-8 space-y-0 lg:grid-cols-[1.55fr_1fr] lg:grid-rows-[auto_1fr] lg:[grid-template-areas:'work_attendance'_'work_materials']">
              <Section
                testId="attendance-section"
                heading={AR.attendance.heading}
                failed={!ok.attendance}
                className="lg:[grid-area:attendance]"
              >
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

              <Section
                testId="work-section"
                heading={AR.activities.heading}
                failed={!ok.work}
                className="lg:[grid-area:work]"
              >
                {ok.work && (
                  <div className="space-y-4">
                    {ok.work.length === 0 && (
                      <p className="rounded-2xl border-2 border-dashed border-input p-5 text-muted-foreground">
                        {AR.activities.nothingOpen}
                      </p>
                    )}
                    <ArrivingList
                      items={ok.work.map(({ id, due_at, closed_at, activities: activity, answer }) => {
                        const saved: SavedAnswer | null = answer
                          ? {
                              body: answer.body,
                              submittedAt: answer.submitted_at,
                              isLate: answer.is_late,
                              files: answer.submission_files.map((f) => ({
                                id: f.id,
                                path: f.storage_path,
                                name: f.name,
                                size: f.size_bytes,
                              })),
                            }
                          : null;
                        const waiting = closed_at === null && !saved;
                        return {
                          id,
                          node: (
                            <Card
                              id={activity.kind === "task" ? `task-${id}` : undefined}
                              data-testid="student-activity"
                              className={cn("min-w-0 scroll-mt-4", waiting && "ring-2 ring-primary")}
                            >
                              <CardHeader>
                                {waiting && activity.kind === "exercise" && (
                                  <p className="flex items-center gap-2 text-sm font-semibold text-live-text">
                                    <span aria-hidden="true" className="live-dot" />
                                    {AR.path.openNow}
                                  </p>
                                )}
                                <p className="text-sm text-muted-foreground">
                                  {AR.activities.kinds[activity.kind as "exercise" | "task"]} ·{" "}
                                  {AR.activities.points}: {Number(activity.max_points)}
                                </p>
                                <CardTitle dir={textDirection(activity.title)} className="text-right text-lg">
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
                                  studentName={user.fullName}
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
                          ),
                        };
                      })}
                    />
                  </div>
                )}
              </Section>

              <Section
                testId="materials-section"
                heading={AR.materials.heading}
                failed={!ok.materials}
                className="lg:[grid-area:materials]"
              >
                {ok.materials && <MaterialsList materials={ok.materials} />}
              </Section>
            </PageBody>
          </>
        )}
      </KeepLastGood>
    </main>
  );
}
