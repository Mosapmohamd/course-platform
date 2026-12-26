export type Countdown =
  | { phase: "before"; days: number; hours: number; minutes: number; seconds: number }
  | { phase: "running" }
  | { phase: "over" };

/**
 * The names the two counts are kept under. They carry the session's real times,
 * so a moved session is a new count, not the old one carried on.
 */
export function countdownKeys(sessionId: string, startsAt: string, endsAt: string) {
  return {
    start: `start:${sessionId}:${Date.parse(startsAt)}`,
    end: `end:${sessionId}:${Date.parse(endsAt)}`,
  };
}

/** From the milliseconds to the start and to the end, by the server's clock. */
export function countdown(msToStart: number, msToEnd: number): Countdown {
  if (msToEnd <= 0) return { phase: "over" };
  if (msToStart <= 0) return { phase: "running" };
  // Rounded up, so it reaches zero exactly at the start.
  const total = Math.ceil(msToStart / 1000);
  return {
    phase: "before",
    days: Math.floor(total / 86_400),
    hours: Math.floor(total / 3_600) % 24,
    minutes: Math.floor(total / 60) % 60,
    seconds: total % 60,
  };
}
