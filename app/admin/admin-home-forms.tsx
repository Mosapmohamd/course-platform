"use client";

import { useEffect, useState, useTransition } from "react";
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
import { saveCourse } from "@/lib/actions/courses";
import type { ErrorCode } from "@/lib/errors";
import { AR } from "@/lib/strings.ar";

export function CreateCourseForm() {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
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
      const result = await saveCourse({ title, description });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setTitle("");
      setDescription("");
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{AR.admin.addCourseHeading}</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{AR.errors[error]}</AlertDescription>
            </Alert>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="new-course-title">
                {AR.admin.courseTitleLabel}
              </Label>
              <Input
                id="new-course-title"
                name="title"
                type="text"
                placeholder={AR.admin.courseTitlePlaceholder}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                disabled={isPending}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="new-course-description">
                {AR.admin.courseDescriptionLabel}
              </Label>
              <Input
                id="new-course-description"
                name="description"
                type="text"
                placeholder={AR.admin.courseDescriptionPlaceholder}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                disabled={isPending}
              />
            </div>
          </div>

          <Button type="submit" disabled={isPending}>
            {isPending ? AR.admin.addingCourse : AR.admin.addCourseSubmit}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

export function InlineAddCohortForm({ courseId }: { courseId: string }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [meetUrl, setMeetUrl] = useState("");
  const [error, setError] = useState<ErrorCode | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    return () => {
      setOpen(false);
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
      setOpen(false);
    });
  }

  if (!open) {
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
      >
        {AR.admin.addCohortSubmit}
      </Button>
    );
  }

  const nameId = `cohort-name-${courseId}`;
  const meetId = `cohort-meet-${courseId}`;

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="space-y-3 rounded-lg border bg-muted/30 p-3"
    >
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{AR.errors[error]}</AlertDescription>
        </Alert>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={nameId}>{AR.admin.cohortNameLabel}</Label>
          <Input
            id={nameId}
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
          <Label htmlFor={meetId}>{AR.admin.meetUrlLabel}</Label>
          <Input
            id={meetId}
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

      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={isPending}>
          {isPending ? AR.admin.addingCohort : AR.admin.addCohortSubmit}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={isPending}
          onClick={() => {
            setOpen(false);
            setError(null);
          }}
        >
          {AR.admin.cancel}
        </Button>
      </div>
    </form>
  );
}
