"use client";

import { useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { AR } from "@/lib/strings.ar";

/** Copies a ready message. If the browser refuses, shows it to be selected. */
export function CopyMessage({ label, text }: { label: string; text: string }) {
  const id = useId();
  const [state, setState] = useState<"idle" | "copied" | "refused">("idle");

  useEffect(() => {
    if (state !== "copied") return;
    const timer = setTimeout(() => setState("idle"), 2000);
    return () => clearTimeout(timer);
  }, [state]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("refused");
    }
  }

  return (
    <div className="space-y-1">
      <Button type="button" size="sm" variant="outline" onClick={copy}>
        {label}
      </Button>
      {state === "copied" && (
        <span role="status" className="ms-2 text-sm text-muted-foreground">
          {AR.admin.copied}
        </span>
      )}
      {state === "refused" && (
        <div className="space-y-1">
          <label htmlFor={id} className="block text-sm">
            {AR.messages.copyManually}
          </label>
          <textarea
            id={id}
            readOnly
            dir="auto"
            rows={text.split("\n").length + 1}
            value={text}
            onFocus={(e) => e.target.select()}
            className="w-full min-w-0 rounded-[10px] border-2 border-input bg-background p-2"
          />
        </div>
      )}
    </div>
  );
}
