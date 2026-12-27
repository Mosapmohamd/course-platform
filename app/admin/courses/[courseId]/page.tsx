import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { CopyJoinLink } from "@/components/copy-join-link";
import { Countdown } from "@/components/countdown";
import { PageBody, PageHeader } from "@/components/page-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { requireAdmin } from "@/lib/auth";
import { lessonState } from "@/lib/session-state";
import { getSiteUrl } from "@/lib/site-url";
import { AR } from "@/lib/strings.ar";
import { createClient } from "@/lib/supabase/server";
import { formatCairoClock } from "@/lib/time";
import {
  CourseCohortsSection,
  CourseDetailsForm,
  LessonsManager,
  type CourseSession,
} from "./course-editor";
import type { ActivityItem } from "./lesson-activities";
import type { MaterialItem } from "./lesson-materials";

export const metadata: Metadata = { title: AR.titles.course };

export const instant = false;

const uuidSchema = z.string().uuid();

/** This course's sessions only. null: they could not be read. */
async function loadSessions(
  supabase: Awaited<ReturnType<typeof createClient>>,
  courseId: string
): Promise<CourseSession[] | null> {
  const { data, error } = await supabase
    .from("sessions")
    .select("id, lesson_id, cohort_id, starts_at, ends_at, lessons!inner(course_id)")
    .eq("lessons.course_id", courseId)
    .order("starts_at");
  if (error) {
    console.error("AdminCoursePage: failed to load sessions", error.code);
    return null;
  }
  return data.map((row) => ({
    id: row.id,
    lessonId: row.lesson_id,
    cohortId: row.cohort_id,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
  }));
}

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

  const header = {
    userName: admin.fullName,
    home: { href: "/admin", label: AR.admin.heading },
  };
  const back = (
    <Link href="/admin" className="inline-flex min-h-11 items-center text-sm hover:underline">
      ← {AR.admin.backToAdmin}
    </Link>
  );

  if (courseError) {
    console.error("AdminCoursePage: failed to load course", courseError.code);
    return (
      <>
        <PageHeader {...header} eyebrow={back} />
        <PageBody>
          <Alert variant="destructive">
            <AlertDescription>{AR.admin.loadCourseError}</AlertDescription>
          </Alert>
        </PageBody>
      </>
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
      .select("id, name, join_open, join_code")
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

  const sessions = await loadSessions(supabase, course.id);
  const now = new Date().getTime();

  // The header counts to the session that is running or comes next.
  const state = lessonState(sessions ?? [], now);
  const clock = state.kind === "running" || state.kind === "upcoming" ? state.session : null;

  const open = (cohorts ?? []).filter((cohort) => cohort.join_open);
  const siteUrl = getSiteUrl();
  const joinUrl = siteUrl && open.length === 1 ? `${siteUrl}/join/${open[0].join_code}` : null;

  return (
    <>
      <PageHeader
        {...header}
        eyebrow={back}
        title={course.title}
        subtitle={course.description || undefined}
        aside={
          clock && (
            <Countdown
              sessionId={clock.id}
              startsAt={clock.startsAt}
              endsAt={clock.endsAt}
              msToStart={Date.parse(clock.startsAt) - now}
              msToEnd={Date.parse(clock.endsAt) - now}
              endsLabel={`${AR.countdown.endsAt} ${formatCairoClock(clock.endsAt)}`}
            />
          )
        }
      >
        {joinUrl && <CopyJoinLink url={joinUrl} />}
        <a href="#course-details" className={buttonVariants({ variant: "deep" })}>
          {AR.spine.editDetails}
        </a>
      </PageHeader>

      <PageBody>
        <LessonsManager
          courseId={course.id}
          lessons={lessons ?? []}
          loadError={Boolean(lessonsError)}
          materials={materials}
          materialsError={materialsError}
          activities={activities}
          activitiesError={activitiesError}
          cohorts={(cohorts ?? []).map(({ id, name, join_open }) => ({ id, name, join_open }))}
          sessions={cohortsError ? null : sessions}
          now={now}
        />

        <CourseDetailsForm
          courseId={course.id}
          initialTitle={course.title}
          initialDescription={course.description}
        />

        <CourseCohortsSection
          courseId={course.id}
          cohorts={(cohorts ?? []).map(({ id, name, join_open }) => ({ id, name, join_open }))}
          loadError={Boolean(cohortsError)}
        />
      </PageBody>
    </>
  );
}
