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

export const instant = false;

const uuidSchema = z.string().uuid();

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
      />

      <CourseCohortsSection
        courseId={course.id}
        cohorts={cohorts ?? []}
        loadError={Boolean(cohortsError)}
      />
    </div>
  );
}
