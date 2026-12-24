"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import type { ActionResult } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

const uuidSchema = z.string().trim().uuid();

const saveCourseSchema = z.object({
  id: uuidSchema.optional(),
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000),
});

const saveLessonSchema = z.object({
  id: uuidSchema.optional(),
  courseId: uuidSchema,
  title: z.string().trim().min(1).max(200),
  position: z.number().int().min(0).max(10_000),
});

const moveLessonSchema = z.object({
  courseId: uuidSchema,
  lessonId: uuidSchema,
  direction: z.enum(["up", "down"]),
});

export async function saveCourse(input: {
  id?: string;
  title: string;
  description: string;
}): Promise<ActionResult<{ id: string }>> {
  const admin = await requireAdmin();

  const parsed = saveCourseSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "invalid_input" };
  }

  const supabase = await createClient();

  if (parsed.data.id) {
    const { data, error } = await supabase
      .from("courses")
      .update({
        title: parsed.data.title,
        description: parsed.data.description,
      })
      .eq("id", parsed.data.id)
      .select("id")
      .maybeSingle();

    if (error) {
      console.error("saveCourse: update failed", error.code);
      return { ok: false, error: "unexpected" };
    }

    if (!data) {
      return { ok: false, error: "not_found" };
    }

    revalidatePath("/admin");
    revalidatePath(`/admin/courses/${data.id}`);
    return { ok: true, data: { id: data.id } };
  }

  const { data, error } = await supabase
    .from("courses")
    .insert({
      owner_id: admin.id,
      title: parsed.data.title,
      description: parsed.data.description,
    })
    .select("id")
    .single();

  if (error || !data) {
    console.error("saveCourse: insert failed", error?.code);
    return { ok: false, error: "unexpected" };
  }

  revalidatePath("/admin");
  return { ok: true, data: { id: data.id } };
}

export async function saveLesson(input: {
  id?: string;
  courseId: string;
  title: string;
  position: number;
}): Promise<ActionResult<{ id: string }>> {
  const admin = await requireAdmin();

  const parsed = saveLessonSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "invalid_input" };
  }

  const supabase = await createClient();

  if (parsed.data.id) {
    const { data, error } = await supabase
      .from("lessons")
      .update({
        title: parsed.data.title,
        position: parsed.data.position,
      })
      .eq("id", parsed.data.id)
      .eq("course_id", parsed.data.courseId)
      .select("id")
      .maybeSingle();

    if (error) {
      console.error("saveLesson: update failed", error.code);
      return { ok: false, error: "unexpected" };
    }

    if (!data) {
      return { ok: false, error: "not_found" };
    }

    revalidatePath(`/admin/courses/${parsed.data.courseId}`);
    revalidatePath("/admin");
    return { ok: true, data: { id: data.id } };
  }

  // Confirm the caller owns the course before inserting.
  const { data: course, error: courseError } = await supabase
    .from("courses")
    .select("id")
    .eq("id", parsed.data.courseId)
    .eq("owner_id", admin.id)
    .maybeSingle();

  if (courseError) {
    console.error("saveLesson: failed to read course", courseError.code);
    return { ok: false, error: "unexpected" };
  }

  if (!course) {
    return { ok: false, error: "not_found" };
  }

  const { data, error } = await supabase
    .from("lessons")
    .insert({
      course_id: parsed.data.courseId,
      title: parsed.data.title,
      position: parsed.data.position,
    })
    .select("id")
    .single();

  if (error || !data) {
    if (error?.code === "42501") {
      return { ok: false, error: "not_found" };
    }
    console.error("saveLesson: insert failed", error?.code);
    return { ok: false, error: "unexpected" };
  }

  revalidatePath(`/admin/courses/${parsed.data.courseId}`);
  revalidatePath("/admin");
  return { ok: true, data: { id: data.id } };
}

export async function moveLesson(input: {
  courseId: string;
  lessonId: string;
  direction: "up" | "down";
}): Promise<ActionResult> {
  const admin = await requireAdmin();

  const parsed = moveLessonSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "invalid_input" };
  }

  const supabase = await createClient();

  const { data: course, error: courseError } = await supabase
    .from("courses")
    .select("id")
    .eq("id", parsed.data.courseId)
    .eq("owner_id", admin.id)
    .maybeSingle();

  if (courseError) {
    console.error("moveLesson: failed to read course", courseError.code);
    return { ok: false, error: "unexpected" };
  }

  if (!course) {
    return { ok: false, error: "not_found" };
  }

  const { data: lessons, error: listError } = await supabase
    .from("lessons")
    .select("id, position")
    .eq("course_id", parsed.data.courseId)
    .order("position", { ascending: true })
    .order("created_at", { ascending: true })
    .order("id", { ascending: true });

  if (listError || !lessons) {
    console.error("moveLesson: failed to list lessons", listError?.code);
    return { ok: false, error: "unexpected" };
  }

  const index = lessons.findIndex((l) => l.id === parsed.data.lessonId);
  if (index === -1) {
    return { ok: false, error: "not_found" };
  }

  const targetIndex = parsed.data.direction === "up" ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= lessons.length) {
    return { ok: true, data: undefined };
  }

  const reordered = [...lessons];
  const [moved] = reordered.splice(index, 1);
  reordered.splice(targetIndex, 0, moved);

  // Normalize positions sequentially (1..n) so duplicate positions never block moves.
  for (let i = 0; i < reordered.length; i++) {
    const expectedPos = i + 1;
    if (reordered[i].position !== expectedPos) {
      const { data: updated, error: updateError } = await supabase
        .from("lessons")
        .update({ position: expectedPos })
        .eq("id", reordered[i].id)
        .eq("course_id", parsed.data.courseId)
        .select("id")
        .maybeSingle();

      if (updateError) {
        console.error("moveLesson: update failed", updateError.code);
        return { ok: false, error: "unexpected" };
      }
      if (!updated) {
        return { ok: false, error: "not_found" };
      }
    }
  }

  revalidatePath(`/admin/courses/${parsed.data.courseId}`);
  return { ok: true, data: undefined };
}
