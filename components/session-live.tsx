"use client";

import { useRouter } from "next/navigation";
import { useSessionLive } from "@/lib/use-session-live";

/** Re-renders the page when the session changes; typed text and choices stay. */
export function SessionLive({
  sessionId,
  renderedHash,
}: {
  sessionId: string;
  renderedHash: string | null;
}) {
  const router = useRouter();
  useSessionLive(sessionId, renderedHash, () => router.refresh());
  return null;
}
