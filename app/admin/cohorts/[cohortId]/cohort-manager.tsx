"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createResetLink } from "@/lib/actions/auth";
import {
  removeStudent,
  replaceJoinCode,
  restoreStudent,
  saveCohort,
  saveSession,
  setJoinOpen,
} from "@/lib/actions/cohorts";
import type { ErrorCode } from "@/lib/errors";
import { textDirection } from "@/lib/direction";
import { AR } from "@/lib/strings.ar";

export type CohortLessonOption = {
  id: string;
  title: string;
  position: number;
};

export type CohortSessionItem = {
  id: string;
  lessonId: string;
  lessonTitle: string;
  startsAtFormatted: string;
  endsAtFormatted: string;
  startsAtLocal: string;
  endsAtLocal: string;
  meetUrl: string | null;
  effectiveMeetUrl: string;
};

export type CohortStudentItem = {
  userId: string;
  fullName: string;
  email: string;
  status: "active" | "removed";
};

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API may be unavailable in non-HTTPS contexts.
    }
  }

  return (
    <Button type="button" variant="outline" size="sm" onClick={handleCopy}>
      {copied ? AR.admin.copied : AR.admin.copyLink}
    </Button>
  );
}

export function CohortDetailsForm({
  cohortId,
  courseId,
  initialName,
  initialMeetUrl,
}: {
  cohortId: string;
  courseId: string;
  initialName: string;
  initialMeetUrl: string;
}) {
  const [name, setName] = useState(initialName);
  const [meetUrl, setMeetUrl] = useState(initialMeetUrl);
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
      const result = await saveCohort({
        id: cohortId,
        courseId,
        name,
        meetUrl,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setSaved(true);
    });
  }

  return (
    <Card>
      <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <CardTitle className="text-base">
          {AR.admin.cohortDetailsHeading}
        </CardTitle>
        <a
          href={initialMeetUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="text-sm font-medium text-primary underline underline-offset-4"
        >
          {AR.admin.openMeetLink}
        </a>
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
              <Label htmlFor="cohort-edit-name">{AR.admin.cohortNameLabel}</Label>
              <Input
                id="cohort-edit-name"
                name="name"
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setSaved(false);
                }}
                disabled={isPending}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="cohort-edit-meet">{AR.admin.meetUrlLabel}</Label>
              <Input
                id="cohort-edit-meet"
                name="meetUrl"
                type="url"
                dir="ltr"
                value={meetUrl}
                onChange={(e) => {
                  setMeetUrl(e.target.value);
                  setSaved(false);
                }}
                disabled={isPending}
                className="text-left"
                required
              />
            </div>
          </div>

          <Button type="submit" disabled={isPending}>
            {isPending ? AR.admin.saving : AR.admin.saveCohortSubmit}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

export function JoinLinkCard({
  cohortId,
  joinOpen,
  joinUrl,
}: {
  cohortId: string;
  joinOpen: boolean;
  joinUrl: string | null;
}) {
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    return () => {
      setConfirmReplace(false);
      setError(null);
    };
  }, []);

  function handleToggleOpen() {
    setError(null);
    startTransition(async () => {
      const result = await setJoinOpen(cohortId, !joinOpen);
      if (!result.ok) {
        setError(result.error);
      }
    });
  }

  function handleReplaceCode() {
    setError(null);
    startTransition(async () => {
      const result = await replaceJoinCode(cohortId);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setConfirmReplace(false);
    });
  }

  return (
    <Card>
      <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle className="text-base">{AR.admin.joinLinkHeading}</CardTitle>
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
              joinOpen
                ? "bg-emerald-100 text-emerald-800"
                : "bg-muted text-muted-foreground"
            }`}
          >
            {joinOpen ? AR.admin.joinOpenBadge : AR.admin.joinClosedBadge}
          </span>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={isPending}
          onClick={handleToggleOpen}
        >
          {joinOpen ? AR.admin.closeJoinButton : AR.admin.openJoinButton}
        </Button>
      </CardHeader>

      <CardContent className="space-y-4">
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{AR.errors[error]}</AlertDescription>
          </Alert>
        )}

        {joinUrl === null ? (
          <Alert variant="destructive">
            <AlertDescription>{AR.admin.siteUrlMissing}</AlertDescription>
          </Alert>
        ) : (
          <>
            <div className="space-y-2">
              <Label htmlFor="cohort-join-url">{AR.admin.joinLinkLabel}</Label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  id="cohort-join-url"
                  type="text"
                  dir="ltr"
                  readOnly
                  value={joinUrl}
                  className="flex-1 text-left font-mono text-xs sm:text-sm"
                />
                <CopyButton text={joinUrl} />
              </div>
            </div>

            {!confirmReplace ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isPending}
                onClick={() => setConfirmReplace(true)}
              >
                {AR.admin.replaceJoinCodeButton}
              </Button>
            ) : (
              <div className="space-y-3 rounded-lg border border-destructive/40 bg-destructive/5 p-3">
                <p className="text-sm">{AR.admin.replaceJoinCodeConfirmTitle}</p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    disabled={isPending}
                    onClick={handleReplaceCode}
                  >
                    {isPending
                      ? AR.admin.replacingJoinCode
                      : AR.admin.replaceJoinCodeConfirmButton}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={isPending}
                    onClick={() => setConfirmReplace(false)}
                  >
                    {AR.admin.cancel}
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

function SessionEditForm({
  cohortId,
  session,
  lessons,
  onDone,
}: {
  cohortId: string;
  session: CohortSessionItem;
  lessons: CohortLessonOption[];
  onDone: () => void;
}) {
  const [lessonId, setLessonId] = useState(session.lessonId);
  const [startsAtLocal, setStartsAtLocal] = useState(session.startsAtLocal);
  const [endsAtLocal, setEndsAtLocal] = useState(session.endsAtLocal);
  const [meetUrl, setMeetUrl] = useState(session.meetUrl ?? "");
  const [error, setError] = useState<ErrorCode | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    startTransition(async () => {
      const result = await saveSession({
        id: session.id,
        cohortId,
        lessonId,
        startsAtLocal,
        endsAtLocal,
        meetUrl,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      onDone();
    });
  }

  const lessonFieldId = `edit-session-lesson-${session.id}`;
  const startFieldId = `edit-session-start-${session.id}`;
  const endFieldId = `edit-session-end-${session.id}`;
  const meetFieldId = `edit-session-meet-${session.id}`;

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="space-y-3 border-t pt-3"
    >
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{AR.errors[error]}</AlertDescription>
        </Alert>
      )}

      <p className="text-xs text-muted-foreground">{AR.admin.cairoTimeNote}</p>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor={lessonFieldId}>{AR.admin.lessonSelectLabel}</Label>
          <select
            id={lessonFieldId}
            value={lessonId}
            onChange={(e) => setLessonId(e.target.value)}
            disabled={isPending}
            className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            {lessons.map((lesson) => (
              <option key={lesson.id} value={lesson.id} dir={textDirection(lesson.title)}>
                {lesson.title}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor={startFieldId}>{AR.admin.startsAtLabel}</Label>
          <Input
            id={startFieldId}
            type="datetime-local"
            dir="ltr"
            value={startsAtLocal}
            onChange={(e) => setStartsAtLocal(e.target.value)}
            disabled={isPending}
            className="text-left"
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor={endFieldId}>{AR.admin.endsAtLabel}</Label>
          <Input
            id={endFieldId}
            type="datetime-local"
            dir="ltr"
            value={endsAtLocal}
            onChange={(e) => setEndsAtLocal(e.target.value)}
            disabled={isPending}
            className="text-left"
            required
          />
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor={meetFieldId}>
            {AR.admin.sessionMeetOverrideLabel}
          </Label>
          <Input
            id={meetFieldId}
            type="url"
            dir="ltr"
            placeholder={AR.admin.meetUrlPlaceholder}
            value={meetUrl}
            onChange={(e) => setMeetUrl(e.target.value)}
            disabled={isPending}
            className="text-left"
          />
          <p className="text-xs text-muted-foreground">
            {AR.admin.sessionMeetDefaultHint}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={isPending}>
          {isPending ? AR.admin.saving : AR.admin.saveSessionSubmit}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={isPending}
          onClick={onDone}
        >
          {AR.admin.cancel}
        </Button>
      </div>
    </form>
  );
}

export function SessionsSection({
  cohortId,
  lessons,
  sessions,
  lessonsLoadError = false,
  sessionsLoadError = false,
}: {
  cohortId: string;
  lessons: CohortLessonOption[];
  sessions: CohortSessionItem[];
  lessonsLoadError?: boolean;
  sessionsLoadError?: boolean;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [selectedLessonId, setSelectedLessonId] = useState("");
  const [startsAtLocal, setStartsAtLocal] = useState("");
  const [endsAtLocal, setEndsAtLocal] = useState("");
  const [meetUrl, setMeetUrl] = useState("");
  const [error, setError] = useState<ErrorCode | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    return () => {
      setEditingId(null);
      setError(null);
    };
  }, []);

  // Derive the effective lesson choice during render so link navigations and newly added
  // lessons or sessions never leave a stale or already-scheduled lessonId selected.
  const scheduledLessonIds = new Set(sessions.map((s) => s.lessonId));
  const unscheduledLessons = lessons.filter(
    (l) => !scheduledLessonIds.has(l.id)
  );
  const effectiveLessonId = unscheduledLessons.some(
    (l) => l.id === selectedLessonId
  )
    ? selectedLessonId
    : (unscheduledLessons[0]?.id ?? "");

  function handleAdd(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    startTransition(async () => {
      const result = await saveSession({
        cohortId,
        lessonId: effectiveLessonId,
        startsAtLocal,
        endsAtLocal,
        meetUrl,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setStartsAtLocal("");
      setEndsAtLocal("");
      setMeetUrl("");
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{AR.admin.sessionsHeading}</CardTitle>
        <CardDescription>{AR.admin.cairoTimeNote}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {sessionsLoadError ? (
          <Alert variant="destructive">
            <AlertDescription>{AR.admin.loadSessionsError}</AlertDescription>
          </Alert>
        ) : sessions.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {AR.admin.sessionsEmpty}
          </p>
        ) : (
          <ul className="space-y-3">
            {sessions.map((session) => (
              <li
                key={session.id}
                data-testid="session-row"
                className="space-y-2 rounded-lg border p-3"
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 space-y-1">
                    <p dir={textDirection(session.lessonTitle)} className="font-medium">{session.lessonTitle}</p>
                    <p className="text-sm text-muted-foreground">
                      {AR.admin.sessionFrom} {session.startsAtFormatted} —{" "}
                      {AR.admin.sessionTo} {session.endsAtFormatted}
                    </p>
                    <a
                      href={session.effectiveMeetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      dir="ltr"
                      className="inline-block max-w-full truncate text-xs text-primary underline underline-offset-4"
                    >
                      {session.effectiveMeetUrl}
                    </a>
                    <Link
                      href={`/admin/sessions/${session.id}`}
                      className="block text-sm font-medium text-primary underline underline-offset-4"
                    >
                      {AR.activities.sessionLink}
                    </Link>
                  </div>

                  {!lessonsLoadError && editingId !== session.id && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setEditingId(session.id)}
                    >
                      {AR.admin.editButton}
                    </Button>
                  )}
                </div>

                {!lessonsLoadError && editingId === session.id && (
                  <SessionEditForm
                    cohortId={cohortId}
                    session={session}
                    lessons={lessons}
                    onDone={() => setEditingId(null)}
                  />
                )}
              </li>
            ))}
          </ul>
        )}

        <div className="space-y-3 border-t pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-medium">{AR.admin.addSessionHeading}</h3>
            <span className="text-xs text-muted-foreground">
              {AR.admin.cairoTimeNote}
            </span>
          </div>

          {lessonsLoadError ? (
            <Alert variant="destructive">
              <AlertDescription>{AR.admin.loadLessonsError}</AlertDescription>
            </Alert>
          ) : sessionsLoadError ? (
            <Alert variant="destructive">
              <AlertDescription>{AR.admin.loadSessionsError}</AlertDescription>
            </Alert>
          ) : lessons.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {AR.admin.noLessonsForSession}
            </p>
          ) : unscheduledLessons.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {AR.admin.allLessonsScheduled}
            </p>
          ) : (
            <form onSubmit={handleAdd} noValidate className="space-y-4">
              {error && (
                <Alert variant="destructive">
                  <AlertDescription>{AR.errors[error]}</AlertDescription>
                </Alert>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="new-session-lesson">
                    {AR.admin.lessonSelectLabel}
                  </Label>
                  <select
                    id="new-session-lesson"
                    value={effectiveLessonId}
                    onChange={(e) => setSelectedLessonId(e.target.value)}
                    disabled={isPending}
                    className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  >
                    {unscheduledLessons.map((lesson) => (
                      <option key={lesson.id} value={lesson.id} dir={textDirection(lesson.title)}>
                        {lesson.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="new-session-start">
                    {AR.admin.startsAtLabel}
                  </Label>
                  <Input
                    id="new-session-start"
                    type="datetime-local"
                    dir="ltr"
                    value={startsAtLocal}
                    onChange={(e) => setStartsAtLocal(e.target.value)}
                    disabled={isPending}
                    className="text-left"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="new-session-end">{AR.admin.endsAtLabel}</Label>
                  <Input
                    id="new-session-end"
                    type="datetime-local"
                    dir="ltr"
                    value={endsAtLocal}
                    onChange={(e) => setEndsAtLocal(e.target.value)}
                    disabled={isPending}
                    className="text-left"
                    required
                  />
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="new-session-meet">
                    {AR.admin.sessionMeetOverrideLabel}
                  </Label>
                  <Input
                    id="new-session-meet"
                    type="url"
                    dir="ltr"
                    placeholder={AR.admin.meetUrlPlaceholder}
                    value={meetUrl}
                    onChange={(e) => setMeetUrl(e.target.value)}
                    disabled={isPending}
                    className="text-left"
                  />
                  <p className="text-xs text-muted-foreground">
                    {AR.admin.sessionMeetDefaultHint}
                  </p>
                </div>
              </div>

              <Button type="submit" disabled={isPending}>
                {isPending ? AR.admin.addingSession : AR.admin.addSessionSubmit}
              </Button>
            </form>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function StudentRow({
  cohortId,
  student,
}: {
  cohortId: string;
  student: CohortStudentItem;
}) {
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [resetUrl, setResetUrl] = useState<string | null>(null);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    return () => {
      setConfirmRemove(false);
      setResetUrl(null);
      setError(null);
    };
  }, []);

  function handleRemove() {
    setError(null);
    startTransition(async () => {
      const result = await removeStudent(cohortId, student.userId);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setConfirmRemove(false);
      setResetUrl(null);
    });
  }

  function handleRestore() {
    setError(null);
    startTransition(async () => {
      const result = await restoreStudent(cohortId, student.userId);
      if (!result.ok) {
        setError(result.error);
      }
    });
  }

  function handleGenerateResetLink() {
    setError(null);
    setResetUrl(null);
    startTransition(async () => {
      const result = await createResetLink(student.userId);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setResetUrl(result.data.url);
    });
  }

  const resetInputId = `reset-url-${student.userId}`;

  return (
    <li
      data-testid="student-row"
      className="space-y-3 rounded-lg border p-3"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{student.fullName}</span>
            <span
              className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                student.status === "active"
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-destructive/10 text-destructive"
              }`}
            >
              {student.status === "active"
                ? AR.admin.studentActiveBadge
                : AR.admin.studentRemovedBadge}
            </span>
          </div>
          <p
            dir="ltr"
            className="truncate text-left text-sm text-muted-foreground sm:text-right"
          >
            {student.email}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {student.status === "active" ? (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isPending}
                onClick={handleGenerateResetLink}
              >
                {isPending && !confirmRemove
                  ? AR.admin.generatingResetLink
                  : AR.admin.generateResetLink}
              </Button>
              {!confirmRemove && (
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={isPending}
                  onClick={() => setConfirmRemove(true)}
                >
                  {AR.admin.removeStudentButton}
                </Button>
              )}
            </>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isPending}
              onClick={handleRestore}
            >
              {isPending
                ? AR.admin.restoringStudent
                : AR.admin.restoreStudentButton}
            </Button>
          )}
        </div>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{AR.errors[error]}</AlertDescription>
        </Alert>
      )}

      {confirmRemove && (
        <div className="space-y-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3">
          <p className="text-sm">{AR.admin.removeStudentConfirmText}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={isPending}
              onClick={handleRemove}
            >
              {isPending
                ? AR.admin.removingStudent
                : AR.admin.removeStudentConfirmButton}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={isPending}
              onClick={() => setConfirmRemove(false)}
            >
              {AR.admin.cancel}
            </Button>
          </div>
        </div>
      )}

      {resetUrl && (
        <div className="space-y-2 rounded-lg border bg-muted/40 p-3">
          <Label htmlFor={resetInputId}>{AR.admin.resetLinkLabel}</Label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              id={resetInputId}
              type="text"
              dir="ltr"
              readOnly
              value={resetUrl}
              className="flex-1 text-left font-mono text-xs sm:text-sm"
            />
            <CopyButton text={resetUrl} />
          </div>
          <p className="text-xs text-muted-foreground">
            {AR.admin.resetLinkNotice}
          </p>
        </div>
      )}
    </li>
  );
}

export function StudentsSection({
  cohortId,
  students,
  loadError = false,
}: {
  cohortId: string;
  students: CohortStudentItem[];
  loadError?: boolean;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{AR.admin.studentsHeading}</CardTitle>
      </CardHeader>
      <CardContent>
        {loadError ? (
          <Alert variant="destructive">
            <AlertDescription>{AR.admin.loadStudentsError}</AlertDescription>
          </Alert>
        ) : students.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {AR.admin.studentsEmpty}
          </p>
        ) : (
          <ul className="space-y-3">
            {students.map((student) => (
              <StudentRow
                key={student.userId}
                cohortId={cohortId}
                student={student}
              />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
