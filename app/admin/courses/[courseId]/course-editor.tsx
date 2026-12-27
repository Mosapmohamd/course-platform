"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { Check, ChevronDown } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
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
import { defaultOpenLesson, lessonState, type SessionState } from "@/lib/session-state";
import { AR, countLabel } from "@/lib/strings.ar";
import { formatCairoClock, formatCairoDay } from "@/lib/time";
import { cn } from "@/lib/utils";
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
    <Card id="course-details">
      <CardHeader>
        <CardTitle>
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

export type CourseSession = {
  id: string;
  lessonId: string;
  cohortId: string;
  startsAt: string;
  endsAt: string;
};

function StateNode({ number, state }: { number: number; state: SessionState | "unscheduled" }) {
  return (
    <span
      aria-hidden="true"
      data-state={state}
      className={cn(
        "relative z-10 flex size-11 shrink-0 items-center justify-center rounded-full border-4 bg-background font-heading font-bold",
        state === "finished" && "border-primary bg-primary text-primary-foreground animate-[pop_0.3s_var(--ease)]",
        state === "running" && "border-live text-live-text",
        state === "upcoming" && "border-primary text-primary",
        state === "unscheduled" && "border-border text-muted-foreground"
      )}
    >
      {state === "finished" ? <Check className="size-5" strokeWidth={3} /> : number}
    </span>
  );
}

function StateTag({ state }: { state: ReturnType<typeof lessonState<CourseSession>> }) {
  if (state.kind === "finished") {
    return <span className="font-semibold text-done">{AR.spine.finished}</span>;
  }
  if (state.kind === "running") {
    return (
      <span className="flex items-center gap-2 font-semibold text-live-text">
        <span aria-hidden="true" className="live-dot" />
        {AR.spine.running}
      </span>
    );
  }
  if (state.kind === "upcoming") {
    return (
      <span className="font-semibold text-primary">
        {formatCairoDay(state.session.startsAt)}، {formatCairoClock(state.session.startsAt)}
      </span>
    );
  }
  return <span className="text-muted-foreground">{AR.spine.noDate}</span>;
}

/** When the lesson is taught: one line for each cohort of the course. */
function LessonDates({
  sessions,
  cohorts,
}: {
  sessions: CourseSession[];
  cohorts: CourseCohortItem[];
}) {
  if (cohorts.length === 0) {
    return (
      <a href="#cohorts" className={buttonVariants({ variant: "link" })}>
        {AR.spine.noDate}
      </a>
    );
  }
  return (
    <ul className="space-y-3">
      {cohorts.map((cohort) => {
        const session = sessions.find((s) => s.cohortId === cohort.id);
        return (
          <li key={cohort.id} data-testid="lesson-date" className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              {cohorts.length > 1 && (
                <p dir={textDirection(cohort.name)} className="text-right font-semibold [overflow-wrap:anywhere]">
                  {cohort.name}
                </p>
              )}
              {session && (
                <>
                  <p className="font-bold">{formatCairoDay(session.startsAt)}</p>
                  <p className="text-sm text-muted-foreground">
                    {AR.admin.sessionFrom} {formatCairoClock(session.startsAt)} {AR.admin.sessionTo}{" "}
                    {formatCairoClock(session.endsAt)}
                  </p>
                </>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {session ? (
                <>
                  <Link href={`/admin/sessions/${session.id}`} className={buttonVariants()}>
                    {AR.spine.openSession}
                  </Link>
                  <Link href={`/admin/cohorts/${cohort.id}`} className={cn(buttonVariants({ variant: "outline" }))}>
                    {AR.spine.editDate}
                  </Link>
                </>
              ) : (
                <Link href={`/admin/cohorts/${cohort.id}`} className={cn(buttonVariants({ variant: "outline" }))}>
                  {AR.spine.noDate}
                </Link>
              )}
            </div>
          </li>
        );
      })}
    </ul>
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
  cohorts,
  sessions,
  now,
}: {
  courseId: string;
  lessons: LessonItem[];
  loadError?: boolean;
  materials: Record<string, MaterialItem[]>;
  materialsError: boolean;
  activities: Record<string, ActivityItem[]>;
  activitiesError: boolean;
  cohorts: CourseCohortItem[];
  /** null: the dates could not be read. */
  sessions: CourseSession[] | null;
  /** The server's time when the page was rendered. */
  now: number;
}) {
  const [newTitle, setNewTitle] = useState("");
  const [error, setError] = useState<ErrorCode | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");
  const [isPending, startTransition] = useTransition();
  // Chosen once, so a save or a refresh never moves the open row.
  const [openId, setOpenId] = useState(() => defaultOpenLesson(sessions ?? [], now));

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
    <section className="min-w-0 space-y-4">
      <h2 className="text-xl font-bold">{AR.admin.lessonsHeading}</h2>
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
          {sessions === null && (
            <Alert variant="destructive">
              <AlertDescription>{AR.admin.loadSessionsError}</AlertDescription>
            </Alert>
          )}

          {lessons.length === 0 ? (
            <p className="text-muted-foreground">{AR.admin.lessonsEmpty}</p>
          ) : (
            <ol className="relative">
              {/* The one line every lesson sits on. */}
              <span aria-hidden="true" className="absolute inset-y-6 start-5 w-1 bg-border" />
              {lessons.map((lesson, idx) => {
                const own = sessions?.filter((s) => s.lessonId === lesson.id) ?? [];
                const state = lessonState(own, now);
                const open = openId === lesson.id;
                const panel = `lesson-panel-${lesson.id}`;
                const counts = [
                  materialsError ? null : countLabel(AR.spine.files, materials[lesson.id]?.length ?? 0),
                  activitiesError ? null : countLabel(AR.spine.exercises, activities[lesson.id]?.length ?? 0),
                ].filter(Boolean);
                return (
                  <li key={lesson.id} data-testid="lesson-row" className="min-w-0">
                    <button
                      type="button"
                      aria-expanded={open}
                      aria-controls={panel}
                      onClick={() => setOpenId(open ? null : lesson.id)}
                      className="flex min-h-20 w-full items-center gap-4 border-b py-3 text-start"
                    >
                      <StateNode number={idx + 1} state={sessions === null ? "unscheduled" : state.kind} />
                      <span className="flex min-w-0 flex-1 flex-col gap-x-4 sm:flex-row sm:items-center sm:justify-between">
                        <span className="min-w-0">
                          <span
                            dir={textDirection(lesson.title)}
                            className={cn(
                              "block text-right font-heading text-lg font-bold [overflow-wrap:anywhere]",
                              open && "text-primary"
                            )}
                          >
                            {lesson.title}
                          </span>
                          <span className="block text-sm text-muted-foreground">{counts.join("، ")}</span>
                        </span>
                        {sessions !== null && (
                          <span data-testid="lesson-state" className="shrink-0 text-sm">
                            <StateTag state={state} />
                          </span>
                        )}
                      </span>
                      <ChevronDown
                        aria-hidden="true"
                        className={cn(
                          "size-6 shrink-0 text-primary transition-transform duration-300",
                          open && "rotate-180"
                        )}
                      />
                    </button>

                    <div id={panel} className="fold" data-open={open || undefined} inert={!open}>
                      <div>
                        <div className="relative z-10 my-3 min-w-0 space-y-5 rounded-2xl bg-muted p-4 sm:ms-15 sm:p-5">
                          {sessions !== null && <LessonDates sessions={own} cohorts={cohorts} />}
                          <div className="grid min-w-0 gap-6 lg:grid-cols-[1.35fr_1fr]">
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

                          {editingId === lesson.id ? (
                            <div className="flex flex-wrap items-center gap-2 border-t border-input pt-4">
                              <Input
                                aria-label={AR.admin.lessonTitleLabel}
                                dir="auto"
                                value={editingTitle}
                                onChange={(e) => setEditingTitle(e.target.value)}
                                disabled={isPending}
                                className="min-w-0 flex-1 bg-background"
                              />
                              <Button type="button" disabled={isPending} onClick={() => handleRename(lesson)}>
                                {AR.admin.saveLessonSubmit}
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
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
                            <div className="flex flex-wrap gap-2 border-t border-input pt-4">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  setEditingId(lesson.id);
                                  setEditingTitle(lesson.title);
                                }}
                                disabled={isPending}
                              >
                                {AR.admin.renameLesson}
                              </Button>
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
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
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
        </>
      )}
    </section>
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
    <Card id="cohorts">
      <CardHeader>
        <CardTitle>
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
