import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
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
  const { data: course } = await supabase
    .from("courses")
    .select("id, title, description")
    .eq("id", courseId)
    .eq("owner_id", admin.id)
    .maybeSingle();

  if (!course) {
    notFound();
  }

  const [{ data: lessons }, { data: cohorts }] = await Promise.all([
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

      <LessonsManager courseId={course.id} lessons={lessons ?? []} />

      <CourseCohortsSection courseId={course.id} cohorts={cohorts ?? []} />
    </div>
  );
}
