"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveCohort } from "@/lib/actions/cohorts";
import { moveLesson, saveCourse, saveLesson } from "@/lib/actions/courses";
import type { ErrorCode } from "@/lib/errors";
import { textDirection } from "@/lib/direction";
import { AR } from "@/lib/strings.ar";
import { LessonActivities, type ActivityItem } from "./lesson-activities";
import { LessonMaterials, type MaterialItem } from "./lesson-materials";

export type LessonItem = {
  id: string;
  title: string;
  position: number;
};

export type CourseCohortItem = {
  id: string;
  name: string;
  join_open: boolean;
};

export function CourseDetailsForm({
  courseId,
  initialTitle,
  initialDescription,
}: {
  courseId: string;
  initialTitle: string;
  initialDescription: string;
}) {
  const [title, setTitle] = useState(initialTitle);
  const [description, setDescription] = useState(initialDescription);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [saved, setSaved] = useState(false);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    return () => {
      setSaved(false);
      setError(null);
    };
  }, []);

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSaved(false);

    startTransition(async () => {
      const result = await saveCourse({ id: courseId, title, description });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setSaved(true);
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">
          {AR.admin.courseDetailsHeading}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{AR.errors[error]}</AlertDescription>
            </Alert>
          )}
          {saved && (
            <Alert>
              <AlertDescription>{AR.admin.saved}</AlertDescription>
            </Alert>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="edit-course-title">
                {AR.admin.courseTitleLabel}
              </Label>
              <Input
                id="edit-course-title"
                name="title"
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setSaved(false);
                }}
                disabled={isPending}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="edit-course-description">
                {AR.admin.courseDescriptionLabel}
              </Label>
              <Input
                id="edit-course-description"
                name="description"
                type="text"
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value);
                  setSaved(false);
                }}
                disabled={isPending}
              />
            </div>
          </div>

          <Button type="submit" disabled={isPending}>
            {isPending ? AR.admin.saving : AR.admin.saveCourseSubmit}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

export function LessonsManager({
  courseId,
  lessons,
  loadError = false,
  materials,
  materialsError,
  activities,
  activitiesError,
}: {
  courseId: string;
  lessons: LessonItem[];
  loadError?: boolean;
  materials: Record<string, MaterialItem[]>;
  materialsError: boolean;
  activities: Record<string, ActivityItem[]>;
  activitiesError: boolean;
}) {
  const [newTitle, setNewTitle] = useState("");
  const [error, setError] = useState<ErrorCode | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    return () => {
      setEditingId(null);
      setEditingTitle("");
      setError(null);
    };
  }, []);

  function handleAdd(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const nextPosition =
      lessons.length > 0
        ? Math.max(...lessons.map((l) => l.position)) + 1
        : 1;

    startTransition(async () => {
      const result = await saveLesson({
        courseId,
        title: newTitle,
        position: nextPosition,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setNewTitle("");
    });
  }

  function handleRename(lesson: LessonItem) {
    setError(null);
    startTransition(async () => {
      const result = await saveLesson({
        id: lesson.id,
        courseId,
        title: editingTitle,
        position: lesson.position,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setEditingId(null);
      setEditingTitle("");
    });
  }

  function handleMove(lessonId: string, direction: "up" | "down") {
    setError(null);
    startTransition(async () => {
      const result = await moveLesson({ courseId, lessonId, direction });
      if (!result.ok) {
        setError(result.error);
      }
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{AR.admin.lessonsHeading}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {loadError ? (
          <Alert variant="destructive">
            <AlertDescription>{AR.admin.loadLessonsError}</AlertDescription>
          </Alert>
        ) : (
          <>
            {error && (
              <Alert variant="destructive">
                <AlertDescription>{AR.errors[error]}</AlertDescription>
              </Alert>
            )}

            <form
              onSubmit={handleAdd}
              noValidate
              className="flex flex-col gap-3 sm:flex-row sm:items-end"
            >
              <div className="flex-1 space-y-2">
                <Label htmlFor="new-lesson-title">
                  {AR.admin.lessonTitleLabel}
                </Label>
                <Input
                  id="new-lesson-title"
                  name="title"
                  type="text"
                  placeholder={AR.admin.lessonTitlePlaceholder}
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  disabled={isPending}
                  required
                />
              </div>
              <Button type="submit" disabled={isPending}>
                {isPending ? AR.admin.addingLesson : AR.admin.addLessonSubmit}
              </Button>
            </form>

            {lessons.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                {AR.admin.lessonsEmpty}
              </p>
            ) : (
              <ol className="space-y-3">
                {lessons.map((lesson, idx) => (
                  <li
                    key={lesson.id}
                    data-testid="lesson-row"
                    className="space-y-3 rounded-lg border p-3"
                  >
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      {editingId === lesson.id ? (
                        <div className="flex flex-1 flex-wrap items-center gap-2">
                          <Input
                            aria-label={AR.admin.lessonTitleLabel}
                            value={editingTitle}
                            onChange={(e) => setEditingTitle(e.target.value)}
                            disabled={isPending}
                            className="min-w-0 flex-1"
                          />
                          <Button
                            type="button"
                            size="sm"
                            disabled={isPending}
                            onClick={() => handleRename(lesson)}
                          >
                            {AR.admin.saveLessonSubmit}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={isPending}
                            onClick={() => {
                              setEditingId(null);
                              setEditingTitle("");
                            }}
                          >
                            {AR.admin.cancel}
                          </Button>
                        </div>
                      ) : (
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium">
                            {idx + 1}
                          </span>
                          <span dir={textDirection(lesson.title)} className="truncate font-medium">
                            {lesson.title}
                          </span>
                        </div>
                      )}

                      {editingId !== lesson.id && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isPending || idx === 0}
                            onClick={() => handleMove(lesson.id, "up")}
                          >
                            {AR.admin.moveUp}
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isPending || idx === lessons.length - 1}
                            onClick={() => handleMove(lesson.id, "down")}
                          >
                            {AR.admin.moveDown}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={isPending}
                            onClick={() => {
                              setEditingId(lesson.id);
                              setEditingTitle(lesson.title);
                            }}
                          >
                            {AR.admin.renameLesson}
                          </Button>
                        </div>
                      )}
                    </div>

                    <div className="space-y-2 border-t pt-2.5 text-xs text-muted-foreground">
                      <LessonMaterials
                        courseId={courseId}
                        lessonId={lesson.id}
                        materials={materials[lesson.id] ?? []}
                        loadError={materialsError}
                      />
                      <LessonActivities
                        lessonId={lesson.id}
                        activities={activities[lesson.id] ?? []}
                        loadError={activitiesError}
                      />
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

export function CourseCohortsSection({
  courseId,
  cohorts,
  loadError = false,
}: {
  courseId: string;
  cohorts: CourseCohortItem[];
  loadError?: boolean;
}) {
  const [name, setName] = useState("");
  const [meetUrl, setMeetUrl] = useState("");
  const [error, setError] = useState<ErrorCode | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    return () => {
      setError(null);
    };
  }, []);

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    startTransition(async () => {
      const result = await saveCohort({ courseId, name, meetUrl });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setName("");
      setMeetUrl("");
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">
          {AR.admin.cohortsForCourseHeading}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {loadError ? (
          <Alert variant="destructive">
            <AlertDescription>{AR.admin.loadCohortsError}</AlertDescription>
          </Alert>
        ) : cohorts.length === 0 ? (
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
                  className="font-medium hover:underline"
                >
                  {cohort.name}
                </Link>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                    cohort.join_open
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-muted text-muted-foreground"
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

        {!loadError && (
          <form
            onSubmit={handleSubmit}
            noValidate
            className="space-y-3 border-t pt-4"
          >
            <h3 className="text-sm font-medium">{AR.admin.addCohortHeading}</h3>

            {error && (
              <Alert variant="destructive">
                <AlertDescription>{AR.errors[error]}</AlertDescription>
              </Alert>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="course-new-cohort-name">
                  {AR.admin.cohortNameLabel}
                </Label>
                <Input
                  id="course-new-cohort-name"
                  name="name"
                  type="text"
                  placeholder={AR.admin.cohortNamePlaceholder}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  disabled={isPending}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="course-new-cohort-meet">
                  {AR.admin.meetUrlLabel}
                </Label>
                <Input
                  id="course-new-cohort-meet"
                  name="meetUrl"
                  type="url"
                  dir="ltr"
                  placeholder={AR.admin.meetUrlPlaceholder}
                  value={meetUrl}
                  onChange={(e) => setMeetUrl(e.target.value)}
                  disabled={isPending}
                  className="text-left"
                  required
                />
              </div>
            </div>

            <Button type="submit" disabled={isPending}>
              {isPending ? AR.admin.addingCohort : AR.admin.addCohortSubmit}
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
