import { randomInt } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildRoster, LATE_AFTER_MS, STATUSES, type Status } from "./attendance";
import type { Database } from "./database.types";
import type { ActionResult, ErrorCode } from "./errors";

// The logic behind the attendance Server Actions. The caller has already run
// requireAdmin; every function here still checks that the session is this admin's.

type Client = SupabaseClient<Database>;

const OPEN_FOR_MS = 10 * 60_000;

const fail = (error: ErrorCode) => ({ ok: false as const, error });
const done = { ok: true as const, data: undefined };

function failed(action: string, error: { code?: string }) {
  console.error(`attendance: ${action}`, error.code);
  return fail("unexpected");
}

function ownedSession(supabase: Client, adminId: string, sessionId: string) {
  return supabase
    .from("sessions")
    .select("id, cohort_id, cohorts!inner(courses!inner(owner_id))")
    .eq("id", sessionId)
    .eq("cohorts.courses.owner_id", adminId)
    .maybeSingle();
}

function endOpenWindows(supabase: Client, sessionId: string, now: string) {
  return supabase
    .from("attendance_windows")
    .update({ closes_at: now })
    .eq("session_id", sessionId)
    .gt("closes_at", now);
}

export async function startAttendanceWindow(
  supabase: Client,
  adminId: string,
  sessionId: string,
  { now = Date.now, draw = () => randomInt(0, 1_000_000) } = {}
): Promise<ActionResult<{ code: string; closesAt: string; msLeft: number }>> {
  const session = await ownedSession(supabase, adminId, sessionId);
  if (session.error) return failed("failed to read session", session.error);
  if (!session.data) return fail("not_found");

  const startedAt = now();
  const ended = await endOpenWindows(supabase, sessionId, new Date(startedAt).toISOString());
  if (ended.error) return failed("failed to end open codes", ended.error);

  const earlier = await supabase.from("attendance_windows").select("code").eq("session_id", sessionId);
  if (earlier.error) return failed("failed to read codes", earlier.error);
  const used = new Set(earlier.data.map((row) => row.code));
  let code: string;
  do code = String(draw()).padStart(6, "0");
  while (used.has(code));

  const closesAt = new Date(startedAt + OPEN_FOR_MS).toISOString();
  const { error } = await supabase
    .from("attendance_windows")
    .insert({ session_id: sessionId, code, closes_at: closesAt });
  if (error) return failed("failed to start", error);
  return { ok: true, data: { code, closesAt, msLeft: OPEN_FOR_MS } };
}

export async function endAttendanceWindow(
  supabase: Client,
  adminId: string,
  sessionId: string
): Promise<ActionResult> {
  const session = await ownedSession(supabase, adminId, sessionId);
  if (session.error) return failed("failed to read session", session.error);
  if (!session.data) return fail("not_found");
  const { error } = await endOpenWindows(supabase, sessionId, new Date().toISOString());
  return error ? failed("failed to end", error) : done;
}

export async function setAttendanceRow(
  supabase: Client,
  adminId: string,
  sessionId: string,
  userId: string,
  status: Status
): Promise<ActionResult> {
  if (!STATUSES.includes(status)) return fail("invalid_input");
  const session = await ownedSession(supabase, adminId, sessionId);
  if (session.error) return failed("failed to read session", session.error);
  if (!session.data) return fail("not_found");

  const enrollment = await supabase
    .from("enrollments")
    .select("id")
    .eq("cohort_id", session.data.cohort_id)
    .eq("user_id", userId)
    .eq("status", "active")
    .maybeSingle();
  if (enrollment.error) return failed("failed to read enrollment", enrollment.error);
  if (!enrollment.data) return fail("not_found");

  // source "manual" also stops a later code from changing it: mark_attendance
  // never overwrites an existing row.
  const { error } = await supabase.from("attendance").upsert(
    {
      session_id: sessionId,
      user_id: userId,
      status,
      source: "manual",
      marked_at: new Date().toISOString(),
    },
    { onConflict: "session_id,user_id" }
  );
  return error ? failed("failed to save", error) : done;
}

/** What the admin panel shows, or null when any part of it failed to load. */
export async function loadAdminAttendance(
  supabase: Client,
  session: { id: string; cohort_id: string; starts_at: string },
  now = Date.now()
) {
  const [windows, records, enrollments] = await Promise.all([
    supabase
      .from("attendance_windows")
      .select("code, closes_at")
      .eq("session_id", session.id)
      .order("opens_at", { ascending: false })
      .limit(1),
    supabase.from("attendance").select("user_id, status, source").eq("session_id", session.id),
    supabase
      .from("enrollments")
      .select("user_id, status, profiles!inner(full_name, email)")
      .eq("cohort_id", session.cohort_id)
      .order("joined_at"),
  ]);
  const error = windows.error ?? records.error ?? enrollments.error;
  if (error) {
    failed("failed to load", error);
    return null;
  }

  const latest = windows.data![0];
  const lateAt = Date.parse(session.starts_at) + LATE_AFTER_MS;
  return {
    window: latest
      ? { code: latest.code, closesAt: latest.closes_at, msLeft: Date.parse(latest.closes_at) - now }
      : null,
    lateAfter: new Date(lateAt).toISOString(),
    msUntilLate: lateAt - now,
    ...buildRoster(enrollments.data!, records.data!),
  };
}
