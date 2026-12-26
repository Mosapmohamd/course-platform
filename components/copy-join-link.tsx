"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { AR } from "@/lib/strings.ar";

export function CopyJoinLink({ url }: { url: string }) {
  const [state, setState] = useState<"copied" | "refused" | null>(null);
  // Next.js keeps a page left by a link alive, but runs this.
  useEffect(() => () => setState(null), []);

  return (
    <>
      <Button
        type="button"
        variant="white"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            setState("copied");
          } catch {
            setState("refused");
          }
        }}
      >
        {AR.spine.copyJoin}
      </Button>
      {state === "copied" && (
        <p role="status" className="self-center text-sm">
          {AR.admin.copied}
        </p>
      )}
      {state === "refused" && (
        <p role="status" className="w-full text-sm [overflow-wrap:anywhere]">
          {AR.messages.copyManually} <bdi dir="ltr" className="select-all">{url}</bdi>
        </p>
      )}
    </>
  );
}
