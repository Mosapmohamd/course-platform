"use server";

import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import type { ActionResult } from "@/lib/errors";
import { isValidMeetUrl } from "@/lib/meet";
import { createClient } from "@/lib/supabase/server";
import { cairoToUtc } from "@/lib/time";

const uuidSchema = z.string().trim().uuid();

const saveCohortSchema = z.object({
  id: uuidSchema.optional(),
  courseId: uuidSchema,
  name: z.string().trim().min(1).max(200),
  meetUrl: z.string().trim().min(1).max(500),
});

const setJoinOpenSchema = z.object({
  cohortId: uuidSchema,
  open: z.boolean(),
});

const studentEnrollmentSchema = z.object({
  cohortId: uuidSchema,
  userId: uuidSchema,
});

const saveSessionSchema = z.object({
  id: uuidSchema.optional(),
  cohortId: uuidSchema,
  lessonId: uuidSchema,
  startsAtLocal: z.string().trim().min(1),
  endsAtLocal: z.string().trim().min(1),
  meetUrl: z.string().trim().max(500).optional(),
});

function generateJoinCode(): string {
  return crypto.randomBytes(9).toString("base64url");
}

export async function saveCohort(input: {
  id?: string;
  courseId: string;
  name: string;
  meetUrl: string;
}): Promise<ActionResult<{ id: string }>> {
  const admin = await requireAdmin();

  const parsed = saveCohortSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "invalid_input" };
  }

  if (!isValidMeetUrl(parsed.data.meetUrl)) {
    return { ok: false, error: "bad_meet_url" };
  }

  const supabase = await createClient();

  if (parsed.data.id) {
    const { data, error } = await supabase
      .from("cohorts")
      .update({
        name: parsed.data.name,
        meet_url: parsed.data.meetUrl,
      })
      .eq("id", parsed.data.id)
      .eq("course_id", parsed.data.courseId)
      .select("id")
      .maybeSingle();

    if (error) {
      console.error("saveCohort: update failed", error.code);
      return { ok: false, error: "unexpected" };
    }

    if (!data) {
      return { ok: false, error: "not_found" };
    }

    revalidatePath("/admin");
    revalidatePath(`/admin/courses/${parsed.data.courseId}`);
    revalidatePath(`/admin/cohorts/${data.id}`);
    return { ok: true, data: { id: data.id } };
  }

  const { data: course, error: courseError } = await supabase
    .from("courses")
    .select("id")
    .eq("id", parsed.data.courseId)
    .eq("owner_id", admin.id)
    .maybeSingle();

  if (courseError) {
    console.error("saveCohort: failed to read course", courseError.code);
    return { ok: false, error: "unexpected" };
  }

  if (!course) {
    return { ok: false, error: "not_found" };
  }

  const { data, error } = await supabase
    .from("cohorts")
    .insert({
      course_id: parsed.data.courseId,
      name: parsed.data.name,
      meet_url: parsed.data.meetUrl,
      join_code: generateJoinCode(),
    })
    .select("id")
    .single();

  if (error || !data) {
    if (error?.code === "42501") {
      return { ok: false, error: "not_found" };
    }
    console.error("saveCohort: insert failed", error?.code);
    return { ok: false, error: "unexpected" };
  }

  revalidatePath("/admin");
  revalidatePath(`/admin/courses/${parsed.data.courseId}`);
  return { ok: true, data: { id: data.id } };
}

export async function setJoinOpen(
  cohortId: string,
  open: boolean
): Promise<ActionResult> {
  await requireAdmin();

  const parsed = setJoinOpenSchema.safeParse({ cohortId, open });
  if (!parsed.success) {
    return { ok: false, error: "invalid_input" };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("cohorts")
    .update({ join_open: parsed.data.open })
    .eq("id", parsed.data.cohortId)
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("setJoinOpen: update failed", error.code);
    return { ok: false, error: "unexpected" };
  }

  if (!data) {
    return { ok: false, error: "not_found" };
  }

  revalidatePath("/admin");
  revalidatePath(`/admin/cohorts/${parsed.data.cohortId}`);
  return { ok: true, data: undefined };
}

export async function replaceJoinCode(
  cohortId: string
): Promise<ActionResult<{ code: string }>> {
  await requireAdmin();

  const parsed = uuidSchema.safeParse(cohortId);
  if (!parsed.success) {
    return { ok: false, error: "invalid_input" };
  }

  const supabase = await createClient();
  const nextCode = generateJoinCode();
  const { data, error } = await supabase
    .from("cohorts")
    .update({ join_code: nextCode })
    .eq("id", parsed.data)
    .select("id, join_code")
    .maybeSingle();

  if (error) {
    console.error("replaceJoinCode: update failed", error.code);
    return { ok: false, error: "unexpected" };
  }

  if (!data) {
    return { ok: false, error: "not_found" };
  }

  revalidatePath(`/admin/cohorts/${parsed.data}`);
  return { ok: true, data: { code: data.join_code } };
}

export async function removeStudent(
  cohortId: string,
  userId: string
): Promise<ActionResult> {
  await requireAdmin();

  const parsed = studentEnrollmentSchema.safeParse({ cohortId, userId });
  if (!parsed.success) {
    return { ok: false, error: "invalid_input" };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("enrollments")
    .update({ status: "removed" })
    .eq("cohort_id", parsed.data.cohortId)
    .eq("user_id", parsed.data.userId)
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("removeStudent: update failed", error.code);
    return { ok: false, error: "unexpected" };
  }

  if (!data) {
    return { ok: false, error: "not_found" };
  }

  revalidatePath(`/admin/cohorts/${parsed.data.cohortId}`);
  return { ok: true, data: undefined };
}

export async function restoreStudent(
  cohortId: string,
  userId: string
): Promise<ActionResult> {
  await requireAdmin();

  const parsed = studentEnrollmentSchema.safeParse({ cohortId, userId });
  if (!parsed.success) {
    return { ok: false, error: "invalid_input" };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("enrollments")
    .update({ status: "active" })
    .eq("cohort_id", parsed.data.cohortId)
    .eq("user_id", parsed.data.userId)
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("restoreStudent: update failed", error.code);
    return { ok: false, error: "unexpected" };
  }

  if (!data) {
    return { ok: false, error: "not_found" };
  }

  revalidatePath(`/admin/cohorts/${parsed.data.cohortId}`);
  return { ok: true, data: undefined };
}

export async function saveSession(input: {
  id?: string;
  cohortId: string;
  lessonId: string;
  startsAtLocal: string;
  endsAtLocal: string;
  meetUrl?: string;
}): Promise<ActionResult<{ id: string }>> {
  const admin = await requireAdmin();

  const parsed = saveSessionSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "invalid_input" };
  }

  const normalizedMeetUrl =
    parsed.data.meetUrl && parsed.data.meetUrl.length > 0
      ? parsed.data.meetUrl
      : null;

  if (normalizedMeetUrl && !isValidMeetUrl(normalizedMeetUrl)) {
    return { ok: false, error: "bad_meet_url" };
  }

  let startsAtUtc: string;
  let endsAtUtc: string;
  try {
    startsAtUtc = cairoToUtc(parsed.data.startsAtLocal);
    endsAtUtc = cairoToUtc(parsed.data.endsAtLocal);
  } catch {
    return { ok: false, error: "invalid_input" };
  }

  if (new Date(endsAtUtc).getTime() <= new Date(startsAtUtc).getTime()) {
    return { ok: false, error: "bad_times" };
  }

  const supabase = await createClient();

  // Verify the caller owns the cohort and get its course_id.
  const { data: cohort, error: cohortError } = await supabase
    .from("cohorts")
    .select("id, course_id, courses!inner(owner_id)")
    .eq("id", parsed.data.cohortId)
    .eq("courses.owner_id", admin.id)
    .maybeSingle();

  if (cohortError) {
    console.error("saveSession: failed to read cohort", cohortError.code);
    return { ok: false, error: "unexpected" };
  }

  if (!cohort) {
    return { ok: false, error: "not_found" };
  }

  // Verify the lesson belongs to the cohort's course.
  const { data: lesson, error: lessonError } = await supabase
    .from("lessons")
    .select("id")
    .eq("id", parsed.data.lessonId)
    .eq("course_id", cohort.course_id)
    .maybeSingle();

  if (lessonError) {
    console.error("saveSession: failed to read lesson", lessonError.code);
    return { ok: false, error: "unexpected" };
  }

  if (!lesson) {
    return { ok: false, error: "not_found" };
  }

  if (parsed.data.id) {
    const { data, error } = await supabase
      .from("sessions")
      .update({
        lesson_id: parsed.data.lessonId,
        starts_at: startsAtUtc,
        ends_at: endsAtUtc,
        meet_url: normalizedMeetUrl,
      })
      .eq("id", parsed.data.id)
      .eq("cohort_id", parsed.data.cohortId)
      .select("id")
      .maybeSingle();

    if (error) {
      if (error.code === "23505") {
        return { ok: false, error: "lesson_already_scheduled" };
      }
      console.error("saveSession: update failed", error.code);
      return { ok: false, error: "unexpected" };
    }

    if (!data) {
      return { ok: false, error: "not_found" };
    }

    revalidatePath(`/admin/cohorts/${parsed.data.cohortId}`);
    revalidatePath("/admin");
    return { ok: true, data: { id: data.id } };
  }

  const { data, error } = await supabase
    .from("sessions")
    .insert({
      cohort_id: parsed.data.cohortId,
      lesson_id: parsed.data.lessonId,
      starts_at: startsAtUtc,
      ends_at: endsAtUtc,
      meet_url: normalizedMeetUrl,
    })
    .select("id")
    .single();

  if (error || !data) {
    if (error?.code === "23505") {
      return { ok: false, error: "lesson_already_scheduled" };
    }
    if (error?.code === "42501") {
      return { ok: false, error: "not_found" };
    }
    console.error("saveSession: insert failed", error?.code);
    return { ok: false, error: "unexpected" };
  }

  revalidatePath(`/admin/cohorts/${parsed.data.cohortId}`);
  revalidatePath("/admin");
  return { ok: true, data: { id: data.id } };
}
