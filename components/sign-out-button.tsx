"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { signOut } from "@/lib/actions/auth";
import { loadDocument } from "@/lib/leave";
import { AR } from "@/lib/strings.ar";

export function SignOutButton() {
  const [isSending, startTransition] = useTransition();
  const [leaving, setLeaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const isPending = isSending || leaving;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {failed && (
        <p role="alert" className="rounded-md bg-background px-2 py-1 text-sm text-destructive">
          {AR.errors.unexpected}
        </p>
      )}
      <Button
        type="button"
        variant="deep"
        size="sm"
        disabled={isPending}
        onClick={() => {
          setFailed(false);
          startTransition(async () => {
            try {
              const result = await signOut();
              if (!result.ok) {
                setFailed(true);
                return;
              }
              setLeaving(true);
              loadDocument(result.data.to);
            } catch {
              setFailed(true);
            }
          });
        }}
      >
        {isPending ? AR.app.signingOut : AR.app.signOut}
      </Button>
    </div>
  );
}
