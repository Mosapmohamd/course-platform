import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

/**
 * Everything the student session page shows. Each section loads apart, so
 * one failing leaves the meeting link and the others in place: null means
 * that section failed.
 */
export async function loadStudentSession(
  supabase: SupabaseClient<Database>,
  sessionId: string,
  userId: string
) {
  // Read first: a change made while the rest loads then shows up as a new hash.
  const hash = await supabase.rpc("session_pulse", { p_session_id: sessionId });
  const pulse = hash.error ? null : hash.data;

  const session = await supabase
    .from("sessions")
    .select("id, cohort_id, lesson_id, starts_at, ends_at, meet_url, lessons(title), cohorts!inner(meet_url)")
    .eq("id", sessionId)
    .maybeSingle();
  if (session.error) return failed("session", session.error);
  if (!session.data) return { status: "not_found" as const };

  const enrollment = await supabase
    .from("enrollments")
    .select("id")
    .eq("cohort_id", session.data.cohort_id)
    .eq("user_id", userId)
    .eq("status", "active")
    .maybeSingle();
  if (enrollment.error) return failed("enrollment", enrollment.error);
  if (!enrollment.data) return { status: "not_found" as const };

  const [attendance, materials, work] = await Promise.all([
    loadAttendance(supabase, sessionId, userId, session.data.ends_at),
    loadMaterials(supabase, session.data.lesson_id),
    loadWork(supabase, sessionId, userId),
  ]);

  return {
    status: "ok" as const,
    pulse,
    title: session.data.lessons?.title ?? "",
    startsAt: session.data.starts_at,
    endsAt: session.data.ends_at,
    meetUrl: session.data.meet_url ?? session.data.cohorts.meet_url,
    attendance,
    materials,
    work,
  };
}

function failed(what: string, error: { code?: string }) {
  console.error(`SessionPage: failed to load ${what}`, error.code);
  return { status: "error" as const };
}

async function loadAttendance(
  supabase: SupabaseClient<Database>,
  sessionId: string,
  userId: string,
  endsAt: string
) {
  const { data, error } = await supabase
    .from("attendance")
    .select("status, marked_at")
    .eq("session_id", sessionId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    failed("attendance", error);
    return null;
  }
  return {
    record: data && { status: data.status, markedAt: data.marked_at },
    msUntilEnd: Date.parse(endsAt) - Date.now(),
  };
}

/** Row-level security decides what this student may see. */
async function loadMaterials(supabase: SupabaseClient<Database>, lessonId: string) {
  const { data, error } = await supabase
    .from("materials")
    .select("id, title, kind, url, file_name, mime_type")
    .eq("lesson_id", lessonId)
    .order("position")
    .order("created_at")
    .order("id");
  if (error) {
    failed("materials", error);
    return null;
  }
  return data;
}

/** The opened exercises and tasks with this student's answers: exercises first. */
async function loadWork(supabase: SupabaseClient<Database>, sessionId: string, userId: string) {
  const opened = await supabase
    .from("session_activities")
    .select(
      "id, due_at, closed_at, activities!inner(kind, title, instructions, max_points, accepts_text, accepts_files, position)"
    )
    .eq("session_id", sessionId)
    .order("opened_at");
  if (opened.error) {
    failed("activities", opened.error);
    return null;
  }

  const answers = await supabase
    .from("submissions")
    .select(
      "session_activity_id, body, submitted_at, is_late, submission_files(id, storage_path, name, size_bytes), grades(submission_id)"
    )
    .eq("user_id", userId)
    .in("session_activity_id", opened.data.map((row) => row.id));
  if (answers.error) {
    failed("answers", answers.error);
    return null;
  }

  const rank = (row: (typeof opened.data)[number]) => (row.activities.kind === "task" ? 1 : 0);
  return [...opened.data]
    .sort((a, b) => rank(a) - rank(b) || a.activities.position - b.activities.position)
    .map((row) => ({ ...row, answer: answers.data.find((a) => a.session_activity_id === row.id) }));
}
