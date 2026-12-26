export type Countdown =
  | { phase: "before"; days: number; hours: number; minutes: number; seconds: number }
  | { phase: "running" }
  | { phase: "over" };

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
