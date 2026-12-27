import type { Metadata } from "next";
import Link from "next/link";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { PageBody, PageHeader } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { resolveQueryState } from "@/lib/admin-access";
import { requireAdmin } from "@/lib/auth";
import { AR } from "@/lib/strings.ar";
import { createClient } from "@/lib/supabase/server";
import { CreateCourseForm, InlineAddCohortForm } from "./admin-home-forms";

export const metadata: Metadata = { title: AR.titles.admin };

export const instant = false;

export default async function AdminPage() {
  const admin = await requireAdmin("/admin");
  const supabase = await createClient();

  const { data: courses, error: coursesError } = await supabase
    .from("courses")
    .select("id, title, description, cohorts(id, name, join_open, created_at)")
    .eq("owner_id", admin.id)
    .order("created_at", { ascending: true });

  if (coursesError) {
    console.error("AdminPage: failed to load courses", coursesError.code);
  }

  const coursesState = resolveQueryState(courses, coursesError);

  return (
    <>
      <PageHeader
        userName={admin.fullName}
        home={{ href: "/admin", label: AR.admin.heading }}
        title={AR.admin.coursesHeading}
      />
      <PageBody>
      <CreateCourseForm />

      {coursesState.kind === "error" ? (
        <Alert variant="destructive">
          <AlertDescription>{AR.admin.loadCoursesError}</AlertDescription>
        </Alert>
      ) : coursesState.kind === "empty" ? (
        <Card>
          <CardContent className="py-8 text-center text-sm text-muted-foreground">
            {AR.admin.coursesEmpty}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {coursesState.data.map((course) => {
            const cohorts = [...(course.cohorts ?? [])].sort((a, b) =>
              a.created_at.localeCompare(b.created_at)
            );
            return (
              <Card key={course.id}>
                <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 space-y-1">
                    <CardTitle className="text-lg">
                      <Link
                        href={`/admin/courses/${course.id}`}
                        className="inline-flex min-h-11 items-center hover:underline"
                      >
                        {course.title}
                      </Link>
                    </CardTitle>
                    {course.description && (
                      <CardDescription>{course.description}</CardDescription>
                    )}
                  </div>
                  <Link href={`/admin/courses/${course.id}`} className={buttonVariants({ variant: "outline" })}>
                    {AR.admin.openCourse}
                  </Link>
                </CardHeader>

                <CardContent className="space-y-3">
                  {cohorts.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      {AR.admin.cohortsEmpty}
                    </p>
                  ) : (
                    <ul className="divide-y rounded-lg border">
                      {cohorts.map((cohort) => (
                        <li
                          key={cohort.id}
                          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
                        >
                          <Link
                            href={`/admin/cohorts/${cohort.id}`}
                            className="inline-flex min-h-11 items-center font-semibold hover:underline"
                          >
                            {cohort.name}
                          </Link>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-sm font-medium ${
                              cohort.join_open
                                ? "bg-muted text-primary"
                                : "border text-muted-foreground"
                            }`}
                          >
                            {cohort.join_open
                              ? AR.admin.joinOpenBadge
                              : AR.admin.joinClosedBadge}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}

                  <InlineAddCohortForm courseId={course.id} />
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
      </PageBody>
    </>
  );
}
