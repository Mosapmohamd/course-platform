import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { requireAdmin } from "@/lib/auth";
import { AR } from "@/lib/strings.ar";
import { createClient } from "@/lib/supabase/server";
import {
  CourseCohortsSection,
  CourseDetailsForm,
  LessonsManager,
} from "./course-editor";
import type { ActivityItem } from "./lesson-activities";
import type { MaterialItem } from "./lesson-materials";

export const instant = false;

const uuidSchema = z.string().uuid();

async function loadActivities(
  supabase: Awaited<ReturnType<typeof createClient>>,
  lessonIds: string[]
) {
  const activities: Record<string, ActivityItem[]> = {};
  if (lessonIds.length === 0) return { activities, activitiesError: false };

  const { data, error } = await supabase
    .from("activities")
    .select("id, lesson_id, kind, title, instructions, position, max_points, accepts_text, accepts_files")
    .in("lesson_id", lessonIds)
    .order("position")
    .order("created_at")
    .order("id");
  if (error) {
    console.error("AdminCoursePage: failed to load activities", error.code);
    return { activities, activitiesError: true };
  }
  for (const row of data) {
    (activities[row.lesson_id] ??= []).push({
      id: row.id,
      kind: row.kind as ActivityItem["kind"],
      title: row.title,
      instructions: row.instructions,
      position: row.position,
      maxPoints: Number(row.max_points),
      acceptsText: row.accepts_text,
      acceptsFiles: row.accepts_files,
    });
  }
  return { activities, activitiesError: false };
}

async function loadMaterials(
  supabase: Awaited<ReturnType<typeof createClient>>,
  courseId: string,
  lessonIds: string[]
) {
  const materials: Record<string, MaterialItem[]> = {};
  if (lessonIds.length === 0) return { materials, materialsError: false };

  const { data, error } = await supabase
    .from("materials")
    .select("id, lesson_id, title, position, visibility, url, storage_path, file_name, mime_type")
    .in("lesson_id", lessonIds)
    .order("position")
    .order("created_at")
    .order("id");
  if (error) {
    console.error("AdminCoursePage: failed to load materials", error.code);
    return { materials, materialsError: true };
  }

  // Sizes live in Storage. They only drive the large-file warning.
  const sizes = new Map<string, number>();
  const withFiles = new Set(data.filter((m) => m.storage_path).map((m) => m.lesson_id));
  await Promise.all(
    [...withFiles].map(async (lessonId) => {
      const folder = `${courseId}/${lessonId}`;
      const { data: objects, error: listError } = await supabase.storage
        .from("materials")
        .list(folder, { limit: 1000 });
      if (listError) {
        console.error("AdminCoursePage: failed to read file sizes", listError.message);
        return;
      }
      for (const object of objects) {
        sizes.set(`${folder}/${object.name}`, Number(object.metadata?.size ?? 0));
      }
    })
  );

  for (const row of data) {
    (materials[row.lesson_id] ??= []).push({
      id: row.id,
      title: row.title,
      position: row.position,
      visibility: row.visibility as MaterialItem["visibility"],
      url: row.url,
      storagePath: row.storage_path,
      fileName: row.file_name,
      mimeType: row.mime_type,
      size: row.storage_path ? (sizes.get(row.storage_path) ?? null) : null,
    });
  }
  return { materials, materialsError: false };
}

export default async function AdminCoursePage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const { courseId } = await params;
  const admin = await requireAdmin(`/admin/courses/${courseId}`);

  if (!uuidSchema.safeParse(courseId).success) {
    notFound();
  }

  const supabase = await createClient();
  const { data: course, error: courseError } = await supabase
    .from("courses")
    .select("id, title, description")
    .eq("id", courseId)
    .eq("owner_id", admin.id)
    .maybeSingle();

  if (courseError) {
    console.error("AdminCoursePage: failed to load course", courseError.code);
    return (
      <div className="space-y-4">
        <Link
          href="/admin"
          className="text-sm text-muted-foreground hover:underline"
        >
          ← {AR.admin.backToAdmin}
        </Link>
        <Alert variant="destructive">
          <AlertDescription>{AR.admin.loadCourseError}</AlertDescription>
        </Alert>
      </div>
    );
  }

  if (!course) {
    notFound();
  }

  const [
    { data: lessons, error: lessonsError },
    { data: cohorts, error: cohortsError },
  ] = await Promise.all([
    supabase
      .from("lessons")
      .select("id, title, position")
      .eq("course_id", course.id)
      .order("position", { ascending: true })
      .order("created_at", { ascending: true })
      .order("id", { ascending: true }),
    supabase
      .from("cohorts")
      .select("id, name, join_open")
      .eq("course_id", course.id)
      .order("created_at", { ascending: true }),
  ]);

  if (lessonsError) {
    console.error("AdminCoursePage: failed to load lessons", lessonsError.code);
  }
  if (cohortsError) {
    console.error("AdminCoursePage: failed to load cohorts", cohortsError.code);
  }

  const { materials, materialsError } = await loadMaterials(
    supabase,
    course.id,
    (lessons ?? []).map((lesson) => lesson.id)
  );

  const { activities, activitiesError } = await loadActivities(
    supabase,
    (lessons ?? []).map((lesson) => lesson.id)
  );

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <Link
          href="/admin"
          className="text-sm text-muted-foreground hover:underline"
        >
          ← {AR.admin.backToAdmin}
        </Link>
        <h1 className="text-2xl font-semibold">{course.title}</h1>
      </div>

      <CourseDetailsForm
        courseId={course.id}
        initialTitle={course.title}
        initialDescription={course.description}
      />

      <LessonsManager
        courseId={course.id}
        lessons={lessons ?? []}
        loadError={Boolean(lessonsError)}
        materials={materials}
        materialsError={materialsError}
        activities={activities}
        activitiesError={activitiesError}
      />

      <CourseCohortsSection
        courseId={course.id}
        cohorts={cohorts ?? []}
        loadError={Boolean(cohortsError)}
      />
    </div>
  );
}
