"use client";

import { useEffect, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { closeActivity, openActivity } from "@/lib/actions/activities";
import type { ErrorCode } from "@/lib/errors";
import { AR } from "@/lib/strings.ar";

export function ActivityControls({
  sessionId,
  activityId,
  sessionActivityId,
  isOpen,
  needsDeadline,
  previousDueLocal,
}: {
  sessionId: string;
  activityId: string;
  sessionActivityId: string | null;
  isOpen: boolean;
  needsDeadline: boolean;
  previousDueLocal: string;
}) {
  const [due, setDue] = useState(previousDueLocal);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    return () => setError(null);
  }, []);

  function run(action: () => Promise<{ ok: true } | { ok: false; error: ErrorCode }>) {
    setError(null);
    startTransition(async () => {
      try {
        const result = await action();
        if (!result.ok) setError(result.error);
      } catch {
        setError("unexpected");
      }
    });
  }

  return (
    <div className="space-y-2">
      {isOpen ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={isPending}
          onClick={() => run(() => closeActivity(sessionActivityId!))}
        >
          {AR.activities.close}
        </Button>
      ) : (
        <div className="flex flex-wrap items-end gap-2">
          {needsDeadline && (
            <div className="space-y-1">
              <Label htmlFor={`due-${activityId}`}>{AR.activities.deadlineCairo}</Label>
              <Input
                id={`due-${activityId}`}
                type="datetime-local"
                value={due}
                disabled={isPending}
                onChange={(e) => setDue(e.target.value)}
              />
            </div>
          )}
          <Button
            type="button"
            size="sm"
            disabled={isPending}
            onClick={() =>
              run(() => openActivity({ sessionId, activityId, dueAtLocal: due || undefined }))
            }
          >
            {AR.activities.open}
          </Button>
        </div>
      )}
      {error && <p className="text-sm text-destructive">{AR.errors[error]}</p>}
    </div>
  );
}
