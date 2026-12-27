import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Countdown } from "@/components/countdown";
import { JoinMeet } from "@/components/join-meet";
import { PageBody, PageHeader } from "@/components/page-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { requireUser } from "@/lib/auth";
import { arrangeSessions } from "@/lib/courses-view";
import { textDirection } from "@/lib/direction";
import { AR, countLabel } from "@/lib/strings.ar";
import { createClient } from "@/lib/supabase/server";
import { formatCairo, formatCairoClock } from "@/lib/time";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: AR.titles.courses };

type SessionRow = {
  id: string;
  lesson_id: string;
  starts_at: string;
  ends_at: string;
  lessons: { title: string } | null;
};

const sessionHref = (session: SessionRow, admin: boolean) =>
  admin ? `/admin/sessions/${session.id}` : `/s/${session.id}`;

function Title({ text, className }: { text: string; className?: string }) {
  return (
    <span dir={textDirection(text)} className={cn("text-right block [overflow-wrap:anywhere]", className)}>
      {text}
    </span>
  );
}

function SessionLink({ session, admin, over }: { session: SessionRow; admin: boolean; over: boolean }) {
  return (
    <div data-testid="session-link">
      <Link href={sessionHref(session, admin)} className="flex min-h-16 items-center justify-between gap-3 py-2">
        <span className="min-w-0">
          <Title text={session.lessons?.title ?? ""} className="font-semibold" />
          <span className="block text-sm text-muted-foreground">{formatCairo(session.starts_at)}</span>
        </span>
        <span className={buttonVariants({ variant: "outline", size: "sm" })}>
          {over ? AR.path.review : AR.path.open}
        </span>
      </Link>
    </div>
  );
}

/** Tasks still open that this student has not submitted, soonest deadline first. */
async function OpenTasks({ userId }: { userId: string }) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("session_activities")
    .select("id, session_id, due_at, activities!inner(kind, title), submissions(id)")
    .is("closed_at", null)
    .eq("activities.kind", "task")
    .eq("submissions.user_id", userId)
    .order("due_at");

  if (error) {
    console.error("CoursesPage: failed to load tasks", error.code);
    return (
      <Alert variant="destructive">
        <AlertDescription>{AR.courses.tasksError}</AlertDescription>
      </Alert>
    );
  }
  const waiting = data.filter((row) => row.submissions.length === 0);
  if (waiting.length === 0) return null;
  const now = new Date().getTime();

  return (
    <section className="space-y-3">
      <h2 className="text-xl font-bold">{AR.courses.openTasks}</h2>
      <ul className="space-y-2">
        {waiting.map((row) => (
          <li key={row.id} data-testid="open-task">
            <Link
              href={`/s/${row.session_id}#task-${row.id}`}
              className="block rounded-2xl border-2 border-primary p-4 hover:bg-muted"
            >
              <Title text={row.activities.title} className="font-semibold" />
              {row.due_at && (
                <span className="text-sm text-muted-foreground">
                  {AR.activities.deadline}: {formatCairo(row.due_at)}
                </span>
              )}
              {row.due_at && Date.parse(row.due_at) < now && (
                <span className="ms-2 rounded-full bg-warning-surface px-2 py-0.5 text-sm text-warning">
                  {AR.activities.late}
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The sessions this student attended, read through their own access. null: unknown. */
async function loadAttended(userId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("attendance")
    .select("session_id")
    .eq("user_id", userId)
    .in("status", ["present", "late"]);
  if (error) {
    console.error("CoursesPage: failed to load attendance", error.code);
    return null;
  }
  return new Set(data.map((row) => row.session_id));
}

async function CoursesContent() {
  const user = await requireUser("/courses");
  const supabase = await createClient();
  const { data: cohorts, error } = await supabase
    .from("cohorts")
    .select(
      "id, name, meet_url, courses(lessons(id, title, position)), sessions(id, lesson_id, starts_at, ends_at, meet_url, lessons(title))"
    )
    .order("created_at", { ascending: true });

  if (error) {
    console.error("CoursesPage: failed to load cohorts", error.code);
  }

  const admin = user.role === "admin";
  const now = new Date().getTime();
  const { featured } = arrangeSessions(
    (cohorts ?? []).flatMap((cohort) =>
      cohort.sessions.map((s) => ({ ...s, meet: s.meet_url ?? cohort.meet_url }))
    ),
    now
  );
  const attended = admin ? null : await loadAttended(user.id);
  const first = featured?.session;
  const clock = first && {
    sessionId: first.id,
    startsAt: first.starts_at,
    endsAt: first.ends_at,
    msToStart: Date.parse(first.starts_at) - now,
    msToEnd: Date.parse(first.ends_at) - now,
  };

  return (
    <>
      <PageHeader
        userName={user.fullName}
        eyebrow={<h1 className="text-sm font-semibold">{AR.courses.heading}</h1>}
        aside={
          first && (
            <Countdown {...clock!} endsLabel={`${AR.countdown.endsAt} ${formatCairoClock(first.ends_at)}`} />
          )
        }
      >
        {first && (
          <section data-testid="featured-session" className="w-full min-w-0 space-y-3">
            <h2 className="font-semibold">{featured.running ? AR.courses.now : AR.courses.next}</h2>
            <div data-testid="session-link">
              <Link href={sessionHref(first, admin)} className="block space-y-2">
                <Title
                  text={first.lessons?.title ?? ""}
                  className="font-heading text-[clamp(1.9rem,5vw,3rem)] leading-tight font-bold"
                />
                <span className="block">{formatCairo(first.starts_at)}</span>
                <span className={buttonVariants({ variant: "white" })}>{AR.path.openSession}</span>
              </Link>
            </div>
            {!admin && <JoinMeet href={first.meet} {...clock!} />}
          </section>
        )}
      </PageHeader>

      <PageBody>
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{AR.courses.loadError}</AlertDescription>
          </Alert>
        ) : cohorts && cohorts.length > 0 ? (
          <>
            {!admin && <OpenTasks userId={user.id} />}
            {cohorts.map((cohort) => {
              const lessons = [...(cohort.courses?.lessons ?? [])].sort((a, b) => a.position - b.position);
              const present = cohort.sessions.filter((s) => attended?.has(s.id)).length;
              return (
                <div key={cohort.id} className="grid items-start gap-8 lg:grid-cols-[1fr_1.5fr]">
                  <section className="min-w-0 space-y-3">
                    <h2 className="text-xl font-bold">{AR.path.heading}</h2>
                    <p dir={textDirection(cohort.name)} className="text-right font-semibold [overflow-wrap:anywhere]">
                      {cohort.name}
                    </p>
                    {!admin && attended === null && (
                      <Alert variant="destructive">
                        <AlertDescription>{AR.path.error}</AlertDescription>
                      </Alert>
                    )}
                    {attended && lessons.length > 0 && (
                      <>
                        <p data-testid="attended-count">
                          {AR.path.attended} {countLabel(AR.spine.sessions, present)} {AR.path.of} {lessons.length}
                        </p>
                        <div aria-hidden="true" className="flex gap-1.5">
                          {lessons.map((lesson, index) => (
                            <span
                              key={lesson.id}
                              className={cn("h-3 flex-1 rounded-full", index < present ? "bg-done" : "bg-border")}
                            />
                          ))}
                        </div>
                      </>
                    )}
                  </section>
                  <section className="min-w-0 space-y-2">
                    <h2 className="text-xl font-bold">{AR.path.sessions}</h2>
                    <ul className="divide-y border-y">
                      {lessons.map((lesson) => {
                        const session = cohort.sessions.find((s) => s.lesson_id === lesson.id);
                        return (
                          <li key={lesson.id}>
                            {session && session.id !== first?.id ? (
                              <SessionLink session={session} admin={admin} over={Date.parse(session.ends_at) <= now} />
                            ) : (
                              <div className="min-h-16 py-2">
                                <Title text={lesson.title} className="font-semibold" />
                                <span className="block text-sm text-muted-foreground">
                                  {session
                                    ? featured?.running
                                      ? AR.courses.now
                                      : AR.courses.next
                                    : AR.spine.noDate}
                                </span>
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                </div>
              );
            })}
          </>
        ) : (
          <Card>
            <CardContent className="py-6 text-muted-foreground">{AR.courses.empty}</CardContent>
          </Card>
        )}
      </PageBody>
    </>
  );
}

export default function CoursesPage() {
  return (
    <main className="flex-1">
      <Suspense fallback={<p className="p-8 text-center text-muted-foreground">{AR.app.loading}</p>}>
        <CoursesContent />
      </Suspense>
    </main>
  );
}
