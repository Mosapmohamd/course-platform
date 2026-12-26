import Link from "next/link";
import { Suspense } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SignOutButton } from "@/components/sign-out-button";
import { requireUser } from "@/lib/auth";
import { arrangeSessions } from "@/lib/courses-view";
import { textDirection } from "@/lib/direction";
import { AR } from "@/lib/strings.ar";
import { createClient } from "@/lib/supabase/server";
import { formatCairo } from "@/lib/time";

type SessionRow = {
  id: string;
  starts_at: string;
  ends_at: string;
  lessons: { title: string } | null;
};

function SessionLink({ session, admin }: { session: SessionRow; admin: boolean }) {
  return (
    <div data-testid="session-link">
      <Link
        href={admin ? `/admin/sessions/${session.id}` : `/s/${session.id}`}
        className="block rounded-md border p-2 text-sm hover:bg-muted"
      >
        <span dir={textDirection(session.lessons?.title ?? "")} className="block font-medium">
          {session.lessons?.title}
        </span>
        <span className="text-muted-foreground">{formatCairo(session.starts_at)}</span>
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
    <section className="space-y-2">
      <h2 className="text-base font-semibold">{AR.courses.openTasks}</h2>
      <ul className="space-y-2">
        {waiting.map((row) => (
          <li key={row.id} data-testid="open-task">
            <Link
              href={`/s/${row.session_id}#task-${row.id}`}
              className="block rounded-md border p-2 text-sm hover:bg-muted"
            >
              <span dir={textDirection(row.activities.title)} className="block font-medium">
                {row.activities.title}
              </span>
              {row.due_at && (
                <span className="text-muted-foreground">
                  {AR.activities.deadline}: {formatCairo(row.due_at)}
                </span>
              )}
              {row.due_at && Date.parse(row.due_at) < now && (
                <span className="ms-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">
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

async function CoursesContent() {
  const user = await requireUser("/courses");
  const supabase = await createClient();
  const { data: cohorts, error } = await supabase
    .from("cohorts")
    .select("id, name, sessions(id, starts_at, ends_at, lessons(title))")
    .order("created_at", { ascending: true });

  if (error) {
    console.error("CoursesPage: failed to load cohorts", error.code);
  }

  const admin = user.role === "admin";
  const { featured, others } = arrangeSessions(
    (cohorts ?? []).flatMap((cohort) => cohort.sessions.map((s) => ({ ...s, cohortId: cohort.id }))),
    new Date().getTime()
  );

  return (
    <div className="mx-auto w-full max-w-lg space-y-6 px-4 py-8">
      <header className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">{AR.courses.heading}</h1>
          <p className="text-sm text-muted-foreground">{user.fullName}</p>
        </div>
        <SignOutButton />
      </header>

      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{AR.courses.loadError}</AlertDescription>
        </Alert>
      ) : cohorts && cohorts.length > 0 ? (
        <>
          {featured && (
            <section data-testid="featured-session" className="space-y-2 rounded-lg border-2 border-primary p-3">
              <h2 className="text-base font-semibold">
                {featured.running ? AR.courses.now : AR.courses.next}
              </h2>
              <SessionLink session={featured.session} admin={admin} />
            </section>
          )}
          {!admin && <OpenTasks userId={user.id} />}
          <section className="space-y-3">
            {others.length > 0 && <h2 className="text-base font-semibold">{AR.courses.others}</h2>}
            <ul className="space-y-3">
              {cohorts.map((cohort) => {
                const sessions = others.filter((s) => s.cohortId === cohort.id);
                return (
                  <li key={cohort.id}>
                    <Card>
                      <CardHeader className="py-4">
                        <CardTitle className="text-base">{cohort.name}</CardTitle>
                      </CardHeader>
                      {sessions.length > 0 && (
                        <CardContent className="pb-4">
                          <ul className="space-y-2">
                            {sessions.map((session) => (
                              <li key={session.id}>
                                <SessionLink session={session} admin={admin} />
                              </li>
                            ))}
                          </ul>
                        </CardContent>
                      )}
                    </Card>
                  </li>
                );
              })}
            </ul>
          </section>
        </>
      ) : (
        <Card>
          <CardContent className="py-6 text-sm text-muted-foreground">
            {AR.courses.empty}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

export default function CoursesPage() {
  return (
    <main className="flex-1">
      <Suspense
        fallback={
          <p className="p-8 text-center text-sm text-muted-foreground">
            {AR.app.loading}
          </p>
        }
      >
        <CoursesContent />
      </Suspense>
    </main>
  );
}
