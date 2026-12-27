import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { PageBody, PageHeader } from "@/components/page-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { requireAdmin } from "@/lib/auth";
import { getSiteUrl } from "@/lib/site-url";
import { AR } from "@/lib/strings.ar";
import { createClient } from "@/lib/supabase/server";
import { formatCairo, utcToCairoLocal } from "@/lib/time";
import {
  CohortDetailsForm,
  JoinLinkCard,
  SessionsSection,
  StudentsSection,
  type CohortSessionItem,
  type CohortStudentItem,
} from "./cohort-manager";

export const metadata: Metadata = { title: AR.titles.cohort };

export const instant = false;

const uuidSchema = z.string().uuid();

export default async function AdminCohortPage({
  params,
}: {
  params: Promise<{ cohortId: string }>;
}) {
  const { cohortId } = await params;
  const admin = await requireAdmin(`/admin/cohorts/${cohortId}`);

  if (!uuidSchema.safeParse(cohortId).success) {
    notFound();
  }

  const header = {
    userName: admin.fullName,
    home: { href: "/admin", label: AR.admin.heading },
  };
  const crumb = "inline-flex min-h-11 items-center hover:underline";

  const supabase = await createClient();
  const { data: cohort, error: cohortError } = await supabase
    .from("cohorts")
    .select(
      "id, course_id, name, meet_url, join_code, join_open, courses!inner(id, title, owner_id)"
    )
    .eq("id", cohortId)
    .eq("courses.owner_id", admin.id)
    .maybeSingle();

  if (cohortError) {
    console.error("AdminCohortPage: failed to load cohort", cohortError.code);
    return (
      <>
        <PageHeader
          {...header}
          eyebrow={
            <Link href="/admin" className={`${crumb} text-sm`}>
              ← {AR.admin.backToAdmin}
            </Link>
          }
        />
        <PageBody>
          <Alert variant="destructive">
            <AlertDescription>{AR.admin.loadCohortError}</AlertDescription>
          </Alert>
        </PageBody>
      </>
    );
  }

  if (!cohort) {
    notFound();
  }

  const [
    { data: lessons, error: lessonsError },
    { data: sessions, error: sessionsError },
    { data: enrollments, error: enrollmentsError },
  ] = await Promise.all([
    supabase
      .from("lessons")
      .select("id, title, position")
      .eq("course_id", cohort.course_id)
      .order("position", { ascending: true })
      .order("created_at", { ascending: true })
      .order("id", { ascending: true }),
    supabase
      .from("sessions")
      .select("id, lesson_id, starts_at, ends_at, meet_url")
      .eq("cohort_id", cohort.id)
      .order("starts_at", { ascending: true }),
    supabase
      .from("enrollments")
      .select("user_id, status, joined_at, profiles!inner(id, full_name, email)")
      .eq("cohort_id", cohort.id)
      .order("joined_at", { ascending: true }),
  ]);

  if (lessonsError) {
    console.error("AdminCohortPage: failed to load lessons", lessonsError.code);
  }
  if (sessionsError) {
    console.error(
      "AdminCohortPage: failed to load sessions",
      sessionsError.code
    );
  }
  if (enrollmentsError) {
    console.error(
      "AdminCohortPage: failed to load enrollments",
      enrollmentsError.code
    );
  }

  const lessonList = lessonsError ? [] : (lessons ?? []);
  const lessonTitleById = new Map(lessonList.map((l) => [l.id, l.title]));

  const sessionItems: CohortSessionItem[] = sessionsError
    ? []
    : (sessions ?? []).map((s) => ({
        id: s.id,
        lessonId: s.lesson_id,
        lessonTitle: lessonTitleById.get(s.lesson_id) ?? "",
        startsAtFormatted: formatCairo(s.starts_at),
        endsAtFormatted: formatCairo(s.ends_at),
        startsAtLocal: utcToCairoLocal(s.starts_at),
        endsAtLocal: utcToCairoLocal(s.ends_at),
        meetUrl: s.meet_url,
        effectiveMeetUrl: s.meet_url ?? cohort.meet_url,
      }));

  const studentItems: CohortStudentItem[] = enrollmentsError
    ? []
    : (enrollments ?? []).map((e) => {
        const profile = Array.isArray(e.profiles) ? e.profiles[0] : e.profiles;
        return {
          userId: e.user_id,
          fullName: profile?.full_name ?? "",
          email: profile?.email ?? "",
          status: e.status === "removed" ? "removed" : "active",
        };
      });

  const siteUrl = getSiteUrl();
  if (!siteUrl) {
    console.error("AdminCohortPage: SITE_URL is missing in production");
  }
  const joinUrl = siteUrl ? `${siteUrl}/join/${cohort.join_code}` : null;
  const course = Array.isArray(cohort.courses)
    ? cohort.courses[0]
    : cohort.courses;

  return (
    <>
      <PageHeader
        {...header}
        eyebrow={
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Link href="/admin" className={crumb}>
              {AR.admin.backToAdmin}
            </Link>
            <span aria-hidden="true">/</span>
            <Link href={`/admin/courses/${cohort.course_id}`} className={crumb}>
              {course?.title ?? AR.admin.backToCourse}
            </Link>
          </div>
        }
        title={cohort.name}
      />
      <PageBody>
      <CohortDetailsForm
        cohortId={cohort.id}
        courseId={cohort.course_id}
        initialName={cohort.name}
        initialMeetUrl={cohort.meet_url}
      />

      <JoinLinkCard
        cohortId={cohort.id}
        joinOpen={cohort.join_open}
        joinUrl={joinUrl}
      />

      <SessionsSection
        cohortId={cohort.id}
        lessons={lessonList}
        sessions={sessionItems}
        lessonsLoadError={Boolean(lessonsError)}
        sessionsLoadError={Boolean(sessionsError)}
      />

      <StudentsSection
        cohortId={cohort.id}
        students={studentItems}
        loadError={Boolean(enrollmentsError)}
      />
      </PageBody>
    </>
  );
}
