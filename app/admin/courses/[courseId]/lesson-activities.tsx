"use client";

import { useEffect, useState, useTransition } from "react";
import { Markdown } from "@/components/markdown";
import { MoreButton, MorePanel } from "@/components/row-more";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { deleteActivity, moveActivity, saveActivity } from "@/lib/actions/activities";
import type { ErrorCode } from "@/lib/errors";
import { textDirection } from "@/lib/direction";
import { AR } from "@/lib/strings.ar";

export type ActivityItem = {
  id: string;
  kind: "exercise" | "task";
  title: string;
  instructions: string;
  position: number;
  maxPoints: number;
  acceptsText: boolean;
  acceptsFiles: boolean;
};

type Result = { ok: true } | { ok: false; error: ErrorCode };

function useAction() {
  const [error, setError] = useState<ErrorCode | null>(null);
  const [isPending, startTransition] = useTransition();

  function run(action: () => Promise<Result>, done?: () => void) {
    setError(null);
    startTransition(async () => {
      try {
        const result = await action();
        if (result.ok) done?.();
        else setError(result.error);
      } catch {
        setError("unexpected");
      }
    });
  }

  return { error, setError, isPending, run };
}

function ErrorAlert({ error }: { error: ErrorCode | null }) {
  if (!error) return null;
  return (
    <Alert variant="destructive">
      <AlertDescription>{AR.errors[error]}</AlertDescription>
    </Alert>
  );
}

function ActivityForm({
  lessonId,
  activity,
  position,
  onDone,
}: {
  lessonId: string;
  activity?: ActivityItem;
  position: number;
  onDone: () => void;
}) {
  const [kind, setKind] = useState<ActivityItem["kind"]>(activity?.kind ?? "exercise");
  const [title, setTitle] = useState(activity?.title ?? "");
  const [instructions, setInstructions] = useState(activity?.instructions ?? "");
  const [maxPoints, setMaxPoints] = useState(String(activity?.maxPoints ?? 10));
  const [acceptsText, setAcceptsText] = useState(activity?.acceptsText ?? true);
  const [acceptsFiles, setAcceptsFiles] = useState(activity?.acceptsFiles ?? true);
  const { error, isPending, run } = useAction();
  const id = `activity-${activity?.id ?? lessonId}`;

  function submit(event: React.FormEvent) {
    event.preventDefault();
    run(
      () =>
        saveActivity({
          id: activity?.id,
          lessonId,
          kind,
          title,
          instructions,
          position: activity?.position ?? position,
          maxPoints: Number(maxPoints),
          acceptsText,
          acceptsFiles,
        }),
      onDone
    );
  }

  return (
    <form onSubmit={submit} noValidate className="min-w-0 space-y-3 rounded-xl border bg-background p-3">
      <ErrorAlert error={error} />
      <div className="flex flex-wrap items-center gap-2">
        <Label htmlFor={`${id}-kind`}>{AR.activities.kindLabel}</Label>
        <select
          id={`${id}-kind`}
          value={kind}
          onChange={(e) => setKind(e.target.value as ActivityItem["kind"])}
          className="rounded-[10px] border-2 border-input bg-background px-2"
        >
          <option value="exercise">{AR.activities.kinds.exercise}</option>
          <option value="task">{AR.activities.kinds.task}</option>
        </select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-title`}>{AR.activities.titleLabel}</Label>
        <Input id={`${id}-title`} dir="auto" value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-instructions`}>{AR.activities.instructionsLabel}</Label>
        <textarea
          id={`${id}-instructions`}
          dir="auto"
          rows={6}
          value={instructions}
          onChange={(e) => setInstructions(e.target.value)}
          className="w-full min-w-0 rounded-[10px] border-2 border-input bg-background p-2"
        />
      </div>
      <div className="min-w-0 space-y-1 rounded-[10px] border border-dashed border-input p-2">
        <p className="text-sm">{AR.activities.preview}</p>
        <div data-testid="markdown-preview" className="min-w-0 text-foreground">
          <Markdown source={instructions} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Label htmlFor={`${id}-points`}>{AR.activities.points}</Label>
        <Input
          id={`${id}-points`}
          type="number"
          min={1}
          dir="ltr"
          className="w-24"
          value={maxPoints}
          onChange={(e) => setMaxPoints(e.target.value)}
        />
      </div>
      <div className="flex flex-wrap gap-4">
        <label className="flex min-h-11 items-center gap-2">
          <input type="checkbox" className="size-5 accent-primary" checked={acceptsText} onChange={(e) => setAcceptsText(e.target.checked)} />
          {AR.activities.acceptsText}
        </label>
        <label className="flex min-h-11 items-center gap-2">
          <input type="checkbox" className="size-5 accent-primary" checked={acceptsFiles} onChange={(e) => setAcceptsFiles(e.target.checked)} />
          {AR.activities.acceptsFiles}
        </label>
      </div>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={isPending}>{AR.activities.save}</Button>
        <Button type="button" size="sm" variant="ghost" disabled={isPending} onClick={onDone}>
          {AR.admin.cancel}
        </Button>
      </div>
    </form>
  );
}

function ActivityRow({
  lessonId,
  activity,
  isFirst,
  isLast,
}: {
  lessonId: string;
  activity: ActivityItem;
  isFirst: boolean;
  isLast: boolean;
}) {
  const [mode, setMode] = useState<"view" | "edit" | "delete">("view");
  const [open, setOpen] = useState(false);
  const { error, setError, isPending, run } = useAction();

  useEffect(() => {
    return () => {
      setMode("view");
      setError(null);
    };
  }, [setError]);

  const panel = `more-${activity.id}`;

  return (
    <li data-testid="activity-row" className="min-w-0 border-t border-input py-2">
      <ErrorAlert error={error} />
      {/* The closed row is this one line. */}
      <div className="flex min-w-0 items-center gap-2 py-1">
        <div className="min-w-0 flex-1">
          <p
            dir={textDirection(activity.title)}
            className="text-right font-semibold text-foreground [overflow-wrap:anywhere]"
          >
            {activity.title}
          </p>
          <p className="text-sm text-muted-foreground">{AR.activities.kinds[activity.kind]}</p>
        </div>
        <Button type="button" size="sm" variant="ghost" onClick={() => setMode("edit")}>
          {AR.admin.editButton}
        </Button>
        <MoreButton open={open} onToggle={() => setOpen(!open)} title={activity.title} panelId={panel} />
      </div>

      {mode === "edit" && (
        <ActivityForm
          lessonId={lessonId}
          activity={activity}
          position={activity.position}
          onDone={() => setMode("view")}
        />
      )}

      <MorePanel id={panel} open={open}>
        {mode === "delete" ? (
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm text-destructive">{AR.activities.removeConfirmText}</p>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              disabled={isPending}
              onClick={() => run(() => deleteActivity(activity.id))}
            >
              {AR.materials.removeConfirm}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setMode("view")}>
              {AR.admin.cancel}
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-label={AR.activities.moveUp}
              disabled={isPending || isFirst}
              onClick={() => run(() => moveActivity(activity.id, "up"))}
            >
              ↑
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-label={AR.activities.moveDown}
              disabled={isPending || isLast}
              onClick={() => run(() => moveActivity(activity.id, "down"))}
            >
              ↓
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setMode("delete")}>
              {AR.materials.remove}
            </Button>
          </div>
        )}
      </MorePanel>
    </li>
  );
}

export function LessonActivities({
  lessonId,
  activities,
  loadError,
}: {
  lessonId: string;
  activities: ActivityItem[];
  loadError: boolean;
}) {
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    return () => setAdding(false);
  }, []);

  const nextPosition = activities.reduce((max, a) => Math.max(max, a.position), 0) + 1;

  return (
    <section data-testid="lesson-activities" className="min-w-0 space-y-2">
      <h3 className="font-bold">{AR.activities.heading}</h3>
      {loadError ? (
        <Alert variant="destructive">
          <AlertDescription>{AR.activities.loadError}</AlertDescription>
        </Alert>
      ) : (
        <>
          {activities.length === 0 ? (
            <p>{AR.activities.noneInLesson}</p>
          ) : (
            <ul>
              {activities.map((activity, index) => (
                <ActivityRow
                  key={activity.id}
                  lessonId={lessonId}
                  activity={activity}
                  isFirst={index === 0}
                  isLast={index === activities.length - 1}
                />
              ))}
            </ul>
          )}
          {adding ? (
            <ActivityForm lessonId={lessonId} position={nextPosition} onDone={() => setAdding(false)} />
          ) : (
            <Button type="button" size="sm" variant="outline" onClick={() => setAdding(true)}>
              {AR.activities.add}
            </Button>
          )}
        </>
      )}
    </section>
  );
}
