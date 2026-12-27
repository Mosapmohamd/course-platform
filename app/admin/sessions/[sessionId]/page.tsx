import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AttendanceAdmin } from "@/components/attendance/admin-panel";
import { CopyMessage } from "@/components/copy-message";
import { Countdown } from "@/components/countdown";
import { JoinMeet } from "@/components/join-meet";
import { KeepLastGood } from "@/components/keep-last-good";
import { PageBody, PageHeader } from "@/components/page-header";
import { SessionLive } from "@/components/session-live";
import { SessionSlides } from "@/components/session-slides";
import { SubmissionsList, type StudentWork } from "@/components/submissions-list";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { loadAdminAttendance } from "@/lib/attendance-service";
import { requireAdmin } from "@/lib/auth";
import { isUuid, viewerKind } from "@/lib/files";
import { textDirection } from "@/lib/direction";
import { cn } from "@/lib/utils";
import { buildMessage, type MessageData } from "@/lib/messages";
import { getSiteUrl } from "@/lib/site-url";
import { AR } from "@/lib/strings.ar";
import { createClient } from "@/lib/supabase/server";
import { formatCairo, formatCairoClock, utcToCairoLocal } from "@/lib/time";
import { ActivityControls } from "./activity-controls";

export const metadata: Metadata = { title: AR.titles.control };

export const instant = false;

const home = { href: "/admin", label: AR.admin.heading };

function Frame({
  userName,
  failed,
  children,
}: {
  userName: string;
  failed: boolean;
  children?: React.ReactNode;
}) {
  return (
    <KeepLastGood
      failed={failed}
      error={
        <>
          <PageHeader userName={userName} home={home} />
          <PageBody>
            <Alert variant="destructive">
              <AlertDescription>{AR.activities.loadError}</AlertDescription>
            </Alert>
          </PageBody>
        </>
      }
    >
      {children}
    </KeepLastGood>
  );
}

// Called as a function, not rendered as <LoadError />: the root element must stay a
// Frame in both states, or React drops the page and what is typed in it.
function loadFailed(error: { code?: string }, userName: string) {
  console.error("AdminSessionPage: failed to load", error.code);
  return <Frame userName={userName} failed />;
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
      "id, cohort_id, lesson_id, starts_at, ends_at, meet_url, lessons(title), cohorts!inner(name, meet_url, courses!inner(owner_id))"
    )
    .eq("id", sessionId)
    .eq("cohorts.courses.owner_id", admin.id)
    .maybeSingle();
  if (session.error) return loadFailed(session.error, admin.fullName);
  if (!session.data) notFound();
  const { cohort_id: cohortId, lesson_id: lessonId } = session.data;

  const [activities, opened, enrollments, materials] = await Promise.all([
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
    supabase
      .from("materials")
      .select("id, title, kind, file_name, mime_type")
      .eq("lesson_id", lessonId)
      .order("position"),
  ]);
  if (activities.error) return loadFailed(activities.error, admin.fullName);
  if (opened.error) return loadFailed(opened.error, admin.fullName);
  if (enrollments.error) return loadFailed(enrollments.error, admin.fullName);

  const submissions = await supabase
    .from("submissions")
    .select("session_activity_id, user_id, body, submitted_at, is_late, submission_files(id, name, size_bytes)")
    .in("session_activity_id", opened.data.map((row) => row.id));
  if (submissions.error) return loadFailed(submissions.error, admin.fullName);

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
                files: answer.submission_files.map((f) => ({ id: f.id, name: f.name, size: f.size_bytes })),
              }
            : null,
        };
      });
  }

  // Its failure costs the slides button only.
  if (materials.error) console.error("AdminSessionPage: failed to load the decks", materials.error.code);
  const decks = (materials.data ?? []).filter((material) => {
    const kind = material.kind === "file" ? viewerKind(material.file_name, material.mime_type) : null;
    return kind === "html" || kind === "pdf";
  });

  const meetUrl = session.data.meet_url ?? session.data.cohorts.meet_url;
  const { starts_at: startsAt, ends_at: endsAt } = session.data;
  const now = new Date().getTime();
  const clock = {
    sessionId,
    startsAt,
    endsAt,
    msToStart: Date.parse(startsAt) - now,
    msToEnd: Date.parse(endsAt) - now,
  };

  const siteUrl = getSiteUrl();
  const message: MessageData | null = siteUrl
    ? {
        sessionTitle: session.data.lessons?.title ?? "",
        when: formatCairo(session.data.starts_at),
        url: `${siteUrl}/s/${sessionId}`,
      }
    : null;

  return (
    <Frame userName={admin.fullName} failed={false}>
      <PageHeader
        userName={admin.fullName}
        home={home}
        eyebrow={
          <Link href={`/admin/cohorts/${cohortId}`} className="inline-flex min-h-11 items-center text-sm hover:underline">
            ← {session.data.cohorts.name}
          </Link>
        }
        title={session.data.lessons?.title}
        subtitle={formatCairo(startsAt)}
        aside={<Countdown {...clock} endsLabel={`${AR.countdown.endsAt} ${formatCairoClock(endsAt)}`} />}
      >
        {meetUrl && <JoinMeet href={meetUrl} testId="join-meet" {...clock} />}
        <SessionSlides decks={decks.map(({ id, title }) => ({ id, title }))} />
        {materials.error && <p role="alert">{AR.control.slidesError}</p>}
      </PageHeader>
      <PageBody>
        <SessionLive sessionId={sessionId} renderedHash={!attendance ? "retry" : pulse.error ? null : pulse.data} />
        {/* Attendance comes first in the page, and stands beside the work on a wide screen. */}
        <div className="grid min-w-0 items-start gap-x-11 gap-y-8 min-[860px]:grid-cols-[1.5fr_1fr]">
          <div className="min-w-0 min-[860px]:col-start-2 min-[860px]:row-start-1">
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
          </div>
          <div className="min-w-0 space-y-8 min-[860px]:col-start-1 min-[860px]:row-start-1">
            <section className="min-w-0">
              <h2 className="pb-3 text-xl font-bold">{AR.activities.heading}</h2>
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
                  <div key={activity.id} data-testid="session-activity" className="min-w-0 space-y-3 border-t py-4 last:border-b">
                    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
                      <div className="min-w-0 flex-1 basis-60">
                        <h3 dir={textDirection(activity.title)} className="text-right text-lg font-bold [overflow-wrap:anywhere]">
                          {activity.title}
                        </h3>
                        <p className={cn("flex items-center gap-2 text-sm text-muted-foreground", isOpen && "font-semibold text-live-text")}>
                          {isOpen && <span aria-hidden="true" className="live-dot" />}
                          {AR.activities.kinds[activity.kind as "exercise" | "task"]} ·{" "}
                          {!row ? AR.activities.stateNew : isOpen ? AR.activities.stateOpen : AR.activities.stateClosed}
                        </p>
                        {row?.due_at && (
                          <p className="text-sm">
                            {AR.activities.deadline}: {formatCairo(row.due_at)}
                          </p>
                        )}
                      </div>
                      <ActivityControls
                        key={row?.closed_at ?? "open"}
                        sessionId={sessionId}
                        activityId={activity.id}
                        sessionActivityId={row?.id ?? null}
                        isOpen={isOpen}
                        needsDeadline={activity.kind === "task"}
                        previousDueLocal={row?.due_at ? utcToCairoLocal(row.due_at) : ""}
                      />
                    </div>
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
                  </div>
                );
              })}
            </section>
            <section className="space-y-2">
              <h2 className="text-xl font-bold">{AR.messages.heading}</h2>
              {message ? (
                <div className="flex flex-wrap items-start gap-2">
                  <CopyMessage label={AR.messages.today} text={buildMessage("today", message)} />
                  <CopyMessage label={AR.messages.starting} text={buildMessage("starting", message)} />
                </div>
              ) : (
                <p className="text-sm text-destructive">{AR.admin.siteUrlMissing}</p>
              )}
            </section>
          </div>
        </div>
      </PageBody>
    </Frame>
  );
}
