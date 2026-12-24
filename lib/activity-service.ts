import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "./database.types";
import type { ActionResult, ErrorCode } from "./errors";
import { cairoToUtc } from "./time";

// The logic behind the activity Server Actions. The caller has already run
// requireAdmin; every function here still checks that the row is this admin's.

type Client = SupabaseClient<Database>;

const saveSchema = z.object({
  id: z.guid().optional(),
  lessonId: z.guid(),
  kind: z.enum(["exercise", "task"]),
  title: z.string().trim().min(1).max(200),
  instructions: z.string().max(20_000),
  position: z.number().int().min(0).max(10_000),
  maxPoints: z.number().int().min(1).max(1000),
  acceptsText: z.boolean(),
  acceptsFiles: z.boolean(),
});

const openSchema = z.object({
  sessionId: z.guid(),
  activityId: z.guid(),
  dueAtLocal: z.string().max(40).optional(),
});

export type SaveActivityInput = z.infer<typeof saveSchema>;
export type OpenActivityInput = z.infer<typeof openSchema>;

const fail = (error: ErrorCode) => ({ ok: false as const, error });

function failed(action: string, error: { code?: string }) {
  console.error(`activities: ${action}`, error.code);
  return fail("unexpected");
}

function ownedLesson(supabase: Client, adminId: string, lessonId: string) {
  return supabase
    .from("lessons")
    .select("id, courses!inner(owner_id)")
    .eq("id", lessonId)
    .eq("courses.owner_id", adminId)
    .maybeSingle();
}

function ownedSession(supabase: Client, adminId: string, sessionId: string) {
  return supabase
    .from("sessions")
    .select("id, lesson_id, cohorts!inner(courses!inner(owner_id))")
    .eq("id", sessionId)
    .eq("cohorts.courses.owner_id", adminId)
    .maybeSingle();
}

export async function saveActivityRow(
  supabase: Client,
  adminId: string,
  input: SaveActivityInput
): Promise<ActionResult<{ id: string }>> {
  const parsed = saveSchema.safeParse(input);
  if (!parsed.success) return fail("invalid_input");
  const { id, lessonId, ...value } = parsed.data;
  if (!value.acceptsText && !value.acceptsFiles) return fail("nothing_accepted");

  const lesson = await ownedLesson(supabase, adminId, lessonId);
  if (lesson.error) return failed("failed to read lesson", lesson.error);
  if (!lesson.data) return fail("not_found");

  const row = {
    kind: value.kind,
    title: value.title,
    instructions: value.instructions,
    position: value.position,
    max_points: value.maxPoints,
    accepts_text: value.acceptsText,
    accepts_files: value.acceptsFiles,
  };
  const written = id
    ? await supabase.from("activities").update(row).eq("id", id).eq("lesson_id", lessonId).select("id").maybeSingle()
    : await supabase.from("activities").insert({ ...row, lesson_id: lessonId }).select("id").single();
  if (written.error) return failed("save failed", written.error);
  if (!written.data) return fail("not_found");
  return { ok: true, data: { id: written.data.id } };
}

async function ownedActivity(supabase: Client, adminId: string, id: string) {
  if (!z.guid().safeParse(id).success) return fail("invalid_input");
  const found = await supabase.from("activities").select("id, lesson_id").eq("id", id).maybeSingle();
  if (found.error) return failed("failed to read activity", found.error);
  if (!found.data) return fail("not_found");
  const lesson = await ownedLesson(supabase, adminId, found.data.lesson_id);
  if (lesson.error) return failed("failed to read lesson", lesson.error);
  if (!lesson.data) return fail("not_found");
  return { ok: true as const, data: found.data };
}

export async function deleteActivityRow(
  supabase: Client,
  adminId: string,
  id: string
): Promise<ActionResult> {
  const found = await ownedActivity(supabase, adminId, id);
  if (!found.ok) return found;

  const { data, error } = await supabase.from("activities").delete().eq("id", id).select("id");
  // Sessions that opened it keep it: the database restricts the delete.
  if (error?.code === "23503") return fail("activity_in_use");
  if (error) return failed("delete failed", error);
  if (!data?.length) return fail("not_found");
  return { ok: true, data: undefined };
}

export async function moveActivityRow(
  supabase: Client,
  adminId: string,
  id: string,
  direction: "up" | "down"
): Promise<ActionResult> {
  if (direction !== "up" && direction !== "down") return fail("invalid_input");
  const found = await ownedActivity(supabase, adminId, id);
  if (!found.ok) return found;

  const { data: list, error } = await supabase
    .from("activities")
    .select("id, position")
    .eq("lesson_id", found.data.lesson_id)
    .order("position")
    .order("created_at")
    .order("id");
  if (error || !list) return failed("failed to list", error ?? {});

  const from = list.findIndex((a) => a.id === id);
  const to = direction === "up" ? from - 1 : from + 1;
  if (from === -1 || to < 0 || to >= list.length) return { ok: true, data: undefined };
  const next = [...list];
  [next[from], next[to]] = [next[to], next[from]];
  // Renumber 1..n so equal positions never block a move.
  for (const [index, activity] of next.entries()) {
    if (activity.position === index + 1) continue;
    const update = await supabase.from("activities").update({ position: index + 1 }).eq("id", activity.id);
    if (update.error) return failed("move failed", update.error);
  }
  return { ok: true, data: undefined };
}

export async function openActivityRow(
  supabase: Client,
  adminId: string,
  input: OpenActivityInput
): Promise<ActionResult<{ sessionActivityId: string }>> {
  const parsed = openSchema.safeParse(input);
  if (!parsed.success) return fail("invalid_input");
  const { sessionId, activityId, dueAtLocal } = parsed.data;

  const session = await ownedSession(supabase, adminId, sessionId);
  if (session.error) return failed("failed to read session", session.error);
  if (!session.data) return fail("not_found");

  const activity = await supabase
    .from("activities")
    .select("id, kind, lesson_id")
    .eq("id", activityId)
    .maybeSingle();
  if (activity.error) return failed("failed to read activity", activity.error);
  if (!activity.data || activity.data.lesson_id !== session.data.lesson_id) return fail("not_found");

  let dueAt: string | null = null;
  if (activity.data.kind === "task") {
    if (!dueAtLocal) return fail("due_required");
    try {
      dueAt = cairoToUtc(dueAtLocal);
    } catch {
      return fail("invalid_input");
    }
  }

  const existing = await supabase
    .from("session_activities")
    .select("id")
    .eq("session_id", sessionId)
    .eq("activity_id", activityId)
    .maybeSingle();
  if (existing.error) return failed("failed to read session activity", existing.error);

  // Reopening keeps the row, so the submissions stay with it.
  const row = { due_at: dueAt, closed_at: null };
  const written = existing.data
    ? await supabase.from("session_activities").update(row).eq("id", existing.data.id).select("id").single()
    : await supabase
        .from("session_activities")
        .insert({ ...row, session_id: sessionId, activity_id: activityId })
        .select("id")
        .single();
  if (written.error || !written.data) return failed("open failed", written.error ?? {});
  return { ok: true, data: { sessionActivityId: written.data.id } };
}

export async function closeActivityRow(
  supabase: Client,
  adminId: string,
  sessionActivityId: string
): Promise<ActionResult> {
  if (!z.guid().safeParse(sessionActivityId).success) return fail("invalid_input");
  const found = await supabase
    .from("session_activities")
    .select("id, session_id")
    .eq("id", sessionActivityId)
    .maybeSingle();
  if (found.error) return failed("failed to read session activity", found.error);
  if (!found.data) return fail("not_found");
  const session = await ownedSession(supabase, adminId, found.data.session_id);
  if (session.error) return failed("failed to read session", session.error);
  if (!session.data) return fail("not_found");

  const update = await supabase
    .from("session_activities")
    .update({ closed_at: new Date().toISOString() })
    .eq("id", sessionActivityId)
    .select("id")
    .maybeSingle();
  if (update.error) return failed("close failed", update.error);
  if (!update.data) return fail("not_found");
  return { ok: true, data: undefined };
}
