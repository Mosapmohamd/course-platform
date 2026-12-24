import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "./database.types";
import type { ActionResult, ErrorCode } from "./errors";
import { checkCourseFile, isInsideFolder, isWebUrl } from "./files";

// The logic behind the material Server Actions. The caller has already run
// requireAdmin; every function here still checks that the lesson is this admin's.

type Client = SupabaseClient<Database>;

const BUCKET = "materials";

const saveSchema = z.object({
  id: z.guid().optional(),
  lessonId: z.guid(),
  title: z.string().trim().min(1).max(200),
  position: z.number().int().min(0).max(10_000),
  visibility: z.enum(["always", "after_session", "admin_only"]),
  source: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("link"), url: z.string().trim().max(2000) }),
    z.object({
      kind: z.literal("file"),
      path: z.string().max(500),
      name: z.string().min(1).max(255),
      mimeType: z.string().min(1).max(200),
    }),
  ]),
});

export type SaveMaterialInput = z.infer<typeof saveSchema>;

const fail = (error: ErrorCode) => ({ ok: false as const, error });

async function ownedLesson(supabase: Client, adminId: string, lessonId: string) {
  const { data, error } = await supabase
    .from("lessons")
    .select("id, course_id, courses!inner(owner_id)")
    .eq("id", lessonId)
    .eq("courses.owner_id", adminId)
    .maybeSingle();
  if (error) console.error("materials: failed to read lesson", error.code);
  return { lesson: data, error };
}

/** Cleanup never fails the main action: it is logged and left behind. */
async function removeObject(supabase: Client, path: string) {
  const { data, error } = await supabase.storage.from(BUCKET).remove([path]);
  if (error || !data?.length) {
    console.error("materials: could not remove object", path, error?.message ?? "not removed");
  }
}

async function removeIfUnused(supabase: Client, path: string) {
  const { data, error } = await supabase
    .from("materials")
    .select("id")
    .eq("storage_path", path)
    .limit(1);
  if (error) {
    console.error("materials: could not check object use", path, error.code);
    return;
  }
  if (!data?.length) await removeObject(supabase, path);
}

export async function saveMaterialRow(
  supabase: Client,
  adminId: string,
  input: SaveMaterialInput
): Promise<ActionResult<{ id: string }>> {
  const parsed = saveSchema.safeParse(input);
  if (!parsed.success) return fail("invalid_input");
  const { id, lessonId, title, position, visibility, source } = parsed.data;

  const { lesson, error: lessonError } = await ownedLesson(supabase, adminId, lessonId);
  if (lessonError) return fail("unexpected");
  if (!lesson) return fail("not_found");

  let oldPath: string | null = null;
  if (id) {
    const { data, error } = await supabase
      .from("materials")
      .select("id, storage_path")
      .eq("id", id)
      .eq("lesson_id", lessonId)
      .maybeSingle();
    if (error) {
      console.error("materials: failed to read material", error.code);
      return fail("unexpected");
    }
    if (!data) return fail("not_found");
    oldPath = data.storage_path;
  }

  let columns;
  if (source.kind === "link") {
    if (!isWebUrl(source.url)) return fail("bad_url");
    columns = { kind: "link", url: source.url, storage_path: null, file_name: null, mime_type: null };
  } else {
    if (!isInsideFolder(source.path, `${lesson.course_id}/${lessonId}`)) {
      return fail("invalid_input");
    }
    const badFile = checkCourseFile({ name: source.name, size: 0 });
    if (badFile) {
      if (source.path !== oldPath) await removeIfUnused(supabase, source.path);
      return fail(badFile);
    }
    const { data: object, error } = await supabase.storage.from(BUCKET).info(source.path);
    if (error || !object) return fail("missing_file");
    columns = {
      kind: "file",
      url: null,
      storage_path: source.path,
      file_name: source.name,
      mime_type: source.mimeType,
    };
  }

  const row = { title, position, visibility, ...columns };
  const written = id
    ? await supabase
        .from("materials")
        .update(row)
        .eq("id", id)
        .eq("lesson_id", lessonId)
        .select("id")
        .maybeSingle()
    : await supabase
        .from("materials")
        .insert({ ...row, lesson_id: lessonId })
        .select("id")
        .single();

  if (written.error || !written.data) {
    console.error("materials: save failed", written.error?.code);
    if (columns.storage_path && columns.storage_path !== oldPath) {
      await removeIfUnused(supabase, columns.storage_path);
    }
    return fail("unexpected");
  }

  if (oldPath && oldPath !== columns.storage_path) await removeObject(supabase, oldPath);
  return { ok: true, data: { id: written.data.id } };
}

/** The material with its lesson, only if this admin owns it. */
async function ownedMaterial(supabase: Client, adminId: string, id: string) {
  if (!z.guid().safeParse(id).success) return fail("invalid_input");
  const { data: material, error } = await supabase
    .from("materials")
    .select("id, lesson_id, storage_path")
    .eq("id", id)
    .maybeSingle();
  if (error) {
    console.error("materials: failed to read material", error.code);
    return fail("unexpected");
  }
  if (!material) return fail("not_found");
  const { lesson, error: lessonError } = await ownedLesson(supabase, adminId, material.lesson_id);
  if (lessonError) return fail("unexpected");
  if (!lesson) return fail("not_found");
  return { ok: true as const, data: { ...material, courseId: lesson.course_id } };
}

export async function deleteMaterialRow(
  supabase: Client,
  adminId: string,
  id: string
): Promise<ActionResult<{ courseId: string }>> {
  const found = await ownedMaterial(supabase, adminId, id);
  if (!found.ok) return found;

  const { data, error } = await supabase.from("materials").delete().eq("id", id).select("id");
  if (error || !data?.length) {
    console.error("materials: delete failed", error?.code);
    return fail("unexpected");
  }
  if (found.data.storage_path) await removeObject(supabase, found.data.storage_path);
  return { ok: true, data: { courseId: found.data.courseId } };
}

export async function moveMaterialRow(
  supabase: Client,
  adminId: string,
  id: string,
  direction: "up" | "down"
): Promise<ActionResult<{ courseId: string }>> {
  if (direction !== "up" && direction !== "down") return fail("invalid_input");
  const found = await ownedMaterial(supabase, adminId, id);
  if (!found.ok) return found;

  const { data: list, error } = await supabase
    .from("materials")
    .select("id, position")
    .eq("lesson_id", found.data.lesson_id)
    .order("position")
    .order("created_at")
    .order("id");
  if (error || !list) {
    console.error("materials: failed to list", error?.code);
    return fail("unexpected");
  }

  const from = list.findIndex((m) => m.id === id);
  const to = direction === "up" ? from - 1 : from + 1;
  if (from !== -1 && to >= 0 && to < list.length) {
    const next = [...list];
    [next[from], next[to]] = [next[to], next[from]];
    // Renumber 1..n so equal positions never block a move.
    for (const [index, material] of next.entries()) {
      if (material.position === index + 1) continue;
      const { error: updateError } = await supabase
        .from("materials")
        .update({ position: index + 1 })
        .eq("id", material.id);
      if (updateError) {
        console.error("materials: move failed", updateError.code);
        return fail("unexpected");
      }
    }
  }
  return { ok: true, data: { courseId: found.data.courseId } };
}
