import Link from "next/link";
import { notFound } from "next/navigation";
import { AnswerForm, type SavedAnswer } from "@/components/answer-form";
import { Markdown } from "@/components/markdown";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/auth";
import { isUuid } from "@/lib/files";
import { textDirection } from "@/lib/direction";
import { AR } from "@/lib/strings.ar";
import { createClient } from "@/lib/supabase/server";
import { formatCairo } from "@/lib/time";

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

function LoadError({ error }: { error: { code?: string } }) {
  console.error("SessionPage: failed to load", error.code);
  return (
    <Shell>
      <Alert variant="destructive">
        <AlertDescription>{AR.activities.loadError}</AlertDescription>
      </Alert>
    </Shell>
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

  const supabase = await createClient();
  const session = await supabase
    .from("sessions")
    .select("id, cohort_id, lessons(title)")
    .eq("id", sessionId)
    .maybeSingle();
  if (session.error) return <LoadError error={session.error} />;
  if (!session.data) notFound();

  // proxy.ts has already answered 404; this repeats the check for safety.
  const enrollment = await supabase
    .from("enrollments")
    .select("id")
    .eq("cohort_id", session.data.cohort_id)
    .eq("user_id", user.id)
    .eq("status", "active")
    .maybeSingle();
  if (enrollment.error) return <LoadError error={enrollment.error} />;
  if (!enrollment.data) notFound();

  const opened = await supabase
    .from("session_activities")
    .select(
      "id, due_at, closed_at, activities!inner(kind, title, instructions, max_points, accepts_text, accepts_files, position)"
    )
    .eq("session_id", sessionId)
    .order("opened_at");
  if (opened.error) return <LoadError error={opened.error} />;

  const answers = await supabase
    .from("submissions")
    .select(
      "session_activity_id, body, submitted_at, is_late, submission_files(id, storage_path, name), grades(submission_id)"
    )
    .eq("user_id", user.id)
    .in("session_activity_id", opened.data.map((row) => row.id));
  if (answers.error) return <LoadError error={answers.error} />;

  const now = new Date().getTime();
  const items = [...opened.data].sort((a, b) => a.activities.position - b.activities.position);

  return (
    <Shell title={session.data.lessons?.title}>
      {items.length === 0 && (
        <p className="text-sm text-muted-foreground">{AR.activities.nothingOpen}</p>
      )}
      {items.map(({ id, due_at, closed_at, activities: activity }) => {
        const answer = answers.data.find((row) => row.session_activity_id === id);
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
          <Card key={id} data-testid="student-activity" className="min-w-0">
            <CardHeader>
              <p className="text-xs text-muted-foreground">
                {AR.activities.kinds[activity.kind as "exercise" | "task"]} ·{" "}
                {AR.activities.points}: {Number(activity.max_points)}
              </p>
              <CardTitle dir={textDirection(activity.title)} className="text-base">{activity.title}</CardTitle>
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
                graded={Array.isArray(answer?.grades) ? answer.grades.length > 0 : Boolean(answer?.grades)}
                pastDue={due_at !== null && Date.parse(due_at) < now}
                saved={saved}
              />
            </CardContent>
          </Card>
        );
      })}
    </Shell>
  );
}
