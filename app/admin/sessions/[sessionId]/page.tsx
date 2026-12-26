import Link from "next/link";
import { notFound } from "next/navigation";
import { AttendanceAdmin } from "@/components/attendance/admin-panel";
import { CopyMessage } from "@/components/copy-message";
import { KeepLastGood } from "@/components/keep-last-good";
import { SessionLive } from "@/components/session-live";
import { SubmissionsList, type StudentWork } from "@/components/submissions-list";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { loadAdminAttendance } from "@/lib/attendance-service";
import { requireAdmin } from "@/lib/auth";
import { isUuid } from "@/lib/files";
import { textDirection } from "@/lib/direction";
import { buildMessage, type MessageData } from "@/lib/messages";
import { getSiteUrl } from "@/lib/site-url";
import { AR } from "@/lib/strings.ar";
import { createClient } from "@/lib/supabase/server";
import { formatCairo, utcToCairoLocal } from "@/lib/time";
import { ActivityControls } from "./activity-controls";

export const instant = false;

function Frame({ failed, children }: { failed: boolean; children?: React.ReactNode }) {
  return (
    <KeepLastGood
      failed={failed}
      error={
        <Alert variant="destructive">
          <AlertDescription>{AR.activities.loadError}</AlertDescription>
        </Alert>
      }
    >
      {children}
    </KeepLastGood>
  );
}

// Called as a function, not rendered as <LoadError />: the root element must stay a
// Frame in both states, or React drops the page and what is typed in it.
function loadFailed(error: { code?: string }) {
  console.error("AdminSessionPage: failed to load", error.code);
  return <Frame failed />;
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
  // Read first: a change made while the rest loads then shows up as a new hash.
  const pulse = await supabase.rpc("session_pulse", { p_session_id: sessionId });
  const session = await supabase
    .from("sessions")
    .select(
      "id, cohort_id, lesson_id, starts_at, lessons(title), cohorts!inner(name, courses!inner(owner_id))"
    )
    .eq("id", sessionId)
    .eq("cohorts.courses.owner_id", admin.id)
    .maybeSingle();
  if (session.error) return loadFailed(session.error);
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
  if (activities.error) return loadFailed(activities.error);
  if (opened.error) return loadFailed(opened.error);
  if (enrollments.error) return loadFailed(enrollments.error);

  const submissions = await supabase
    .from("submissions")
    .select("session_activity_id, user_id, body, submitted_at, is_late, submission_files(id, name)")
    .in("session_activity_id", opened.data.map((row) => row.id));
  if (submissions.error) return loadFailed(submissions.error);

  // Its failure stays in its own section.
  const attendance = await loadAdminAttendance(supabase, { ...session.data, id: sessionId });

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

  const siteUrl = getSiteUrl();
  const message: MessageData | null = siteUrl
    ? {
        sessionTitle: session.data.lessons?.title ?? "",
        when: formatCairo(session.data.starts_at),
        url: `${siteUrl}/s/${sessionId}`,
      }
    : null;

  return (
    <Frame failed={false}>
      <div className="min-w-0 space-y-4">
        <SessionLive sessionId={sessionId} renderedHash={!attendance ? "retry" : pulse.error ? null : pulse.data} />
        <Link href={`/admin/cohorts/${cohortId}`} className="text-sm text-muted-foreground hover:underline">
          ← {session.data.cohorts.name}
        </Link>
        <div>
          <h1 dir={textDirection(session.data.lessons?.title ?? "")} className="text-2xl font-semibold">{session.data.lessons?.title}</h1>
          <p className="text-sm text-muted-foreground">{formatCairo(session.data.starts_at)}</p>
        </div>
        <section className="space-y-2">
          <h2 className="text-base font-semibold">{AR.messages.heading}</h2>
          {message ? (
            <div className="flex flex-wrap items-start gap-2">
              <CopyMessage label={AR.messages.today} text={buildMessage("today", message)} />
              <CopyMessage label={AR.messages.starting} text={buildMessage("starting", message)} />
            </div>
          ) : (
            <p className="text-sm text-destructive">{AR.admin.siteUrlMissing}</p>
          )}
        </section>
        <KeepLastGood
          failed={!attendance}
          error={
            <Alert variant="destructive">
              <AlertDescription>{AR.activities.loadError}</AlertDescription>
            </Alert>
          }
        >
          {attendance && (
            <AttendanceAdmin
              sessionId={sessionId}
              window={attendance.window}
              lateAt={formatCairo(attendance.lateAfter)}
              msUntilLate={attendance.msUntilLate}
              rows={attendance.rows}
              counts={attendance.counts}
            />
          )}
        </KeepLastGood>
        {activities.data.length === 0 && (
          <p className="text-sm text-muted-foreground">{AR.activities.noneInLesson}</p>
        )}
        {activities.data.map((activity) => {
          const row = opened.data.find((o) => o.activity_id === activity.id);
          const isOpen = Boolean(row && !row.closed_at);
          const work = row ? rowsFor(row.id) : [];
          const missing = work.filter((student) => !student.removed && !student.answer).length;
          const task =
            message && isOpen && activity.kind === "task" && row?.due_at
              ? { ...message, taskTitle: activity.title, due: formatCairo(row.due_at) }
              : null;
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
                {task && (
                  <div className="flex flex-wrap items-start gap-2">
                    <CopyMessage label={AR.messages.task} text={buildMessage("task", task)} />
                    <CopyMessage
                      label={`${AR.messages.reminder} (${AR.activities.missing}: ${missing})`}
                      text={buildMessage("reminder", task)}
                    />
                  </div>
                )}
                {row && <SubmissionsList rows={work} />}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </Frame>
  );
}
