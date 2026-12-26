"use client";

import { useCountdown, type Clock } from "@/components/countdown";
import { buttonVariants } from "@/components/ui/button";
import { AR } from "@/lib/strings.ar";
import { cn } from "@/lib/utils";

/** White before the session; coral while it is happening. */
export function JoinMeet({ href, testId, ...clock }: Clock & { href: string; testId?: string }) {
  const running = useCountdown(clock).phase === "running";
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      data-testid={testId}
      data-live={running || undefined}
      className={cn(buttonVariants({ variant: running ? "live" : "white", size: "lg" }), "w-full sm:w-auto sm:min-w-56")}
    >
      {AR.live.join}
    </a>
  );
}
