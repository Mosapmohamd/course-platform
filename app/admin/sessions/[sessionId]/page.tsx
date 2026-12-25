import Link from "next/link";
import { notFound } from "next/navigation";
import { SubmissionsList, type StudentWork } from "@/components/submissions-list";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAdmin } from "@/lib/auth";
import { isUuid } from "@/lib/files";
import { textDirection } from "@/lib/direction";
import { AR } from "@/lib/strings.ar";
import { createClient } from "@/lib/supabase/server";
import { formatCairo, utcToCairoLocal } from "@/lib/time";
import { ActivityControls } from "./activity-controls";

export const instant = false;

function LoadError({ error }: { error: { code?: string } }) {
  console.error("AdminSessionPage: failed to load", error.code);
  return (
    <Alert variant="destructive">
      <AlertDescription>{AR.activities.loadError}</AlertDescription>
    </Alert>
  );
}

export default async function AdminSessionPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId } = await params;
  const admin = await requireAdmin(`/admin/sessions/${sessionId}`);
  if (!isUuid(sessionId)) notFound();

  const supabase = await createClient();
  const session = await supabase
    .from("sessions")
    .select(
      "id, cohort_id, lesson_id, starts_at, lessons(title), cohorts!inner(name, courses!inner(owner_id))"
    )
    .eq("id", sessionId)
    .eq("cohorts.courses.owner_id", admin.id)
    .maybeSingle();
  if (session.error) return <LoadError error={session.error} />;
  if (!session.data) notFound();
  const { cohort_id: cohortId, lesson_id: lessonId } = session.data;

  const [activities, opened, enrollments] = await Promise.all([
    supabase
      .from("activities")
      .select("id, kind, title")
      .eq("lesson_id", lessonId)
      .order("position")
      .order("created_at")
      .order("id"),
    supabase.from("session_activities").select("id, activity_id, due_at, closed_at").eq("session_id", sessionId),
    supabase
      .from("enrollments")
      .select("user_id, status, profiles!inner(full_name, email)")
      .eq("cohort_id", cohortId)
      .order("joined_at"),
  ]);
  if (activities.error) return <LoadError error={activities.error} />;
  if (opened.error) return <LoadError error={opened.error} />;
  if (enrollments.error) return <LoadError error={enrollments.error} />;

  const submissions = await supabase
    .from("submissions")
    .select("session_activity_id, user_id, body, submitted_at, is_late, submission_files(id, name)")
    .in("session_activity_id", opened.data.map((row) => row.id));
  if (submissions.error) return <LoadError error={submissions.error} />;

  function rowsFor(sessionActivityId: string): StudentWork[] {
    const answers = new Map(
      submissions.data!
        .filter((row) => row.session_activity_id === sessionActivityId)
        .map((row) => [row.user_id, row])
    );
    return enrollments.data!
      .filter((e) => e.status === "active" || answers.has(e.user_id))
      .map((e) => {
        const answer = answers.get(e.user_id);
        return {
          userId: e.user_id,
          name: e.profiles.full_name || e.profiles.email,
          removed: e.status !== "active",
          answer: answer
            ? {
                body: answer.body,
                submittedAt: formatCairo(answer.submitted_at),
                isLate: answer.is_late,
                files: answer.submission_files,
              }
            : null,
        };
      });
  }

  return (
    <div className="min-w-0 space-y-4">
      <Link href={`/admin/cohorts/${cohortId}`} className="text-sm text-muted-foreground hover:underline">
        ← {session.data.cohorts.name}
      </Link>
      <div>
        <h1 dir={textDirection(session.data.lessons?.title ?? "")} className="text-2xl font-semibold">{session.data.lessons?.title}</h1>
        <p className="text-sm text-muted-foreground">{formatCairo(session.data.starts_at)}</p>
      </div>
      {activities.data.length === 0 && (
        <p className="text-sm text-muted-foreground">{AR.activities.noneInLesson}</p>
      )}
      {activities.data.map((activity) => {
        const row = opened.data.find((o) => o.activity_id === activity.id);
        const isOpen = Boolean(row && !row.closed_at);
        return (
          <Card key={activity.id} data-testid="session-activity" className="min-w-0">
            <CardHeader>
              <p className="text-xs text-muted-foreground">
                {AR.activities.kinds[activity.kind as "exercise" | "task"]} ·{" "}
                {!row ? AR.activities.stateNew : isOpen ? AR.activities.stateOpen : AR.activities.stateClosed}
              </p>
              <CardTitle dir={textDirection(activity.title)} className="text-base">{activity.title}</CardTitle>
              {row?.due_at && (
                <p className="text-sm">
                  {AR.activities.deadline}: {formatCairo(row.due_at)}
                </p>
              )}
            </CardHeader>
            <CardContent className="min-w-0 space-y-3">
              <ActivityControls
                key={row?.closed_at ?? "open"}
                sessionId={sessionId}
                activityId={activity.id}
                sessionActivityId={row?.id ?? null}
                isOpen={isOpen}
                needsDeadline={activity.kind === "task"}
                previousDueLocal={row?.due_at ? utcToCairoLocal(row.due_at) : ""}
              />
              {row && <SubmissionsList rows={rowsFor(row.id)} />}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
