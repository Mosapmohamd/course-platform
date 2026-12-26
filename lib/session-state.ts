export type Timing = { startsAt: string; endsAt: string };
export type SessionState = "finished" | "running" | "upcoming";

/** Running from the exact start, finished from the exact end. */
export function sessionState(session: Timing, now: number): SessionState {
  if (Date.parse(session.endsAt) <= now) return "finished";
  return Date.parse(session.startsAt) <= now ? "running" : "upcoming";
}

const byStart = (a: Timing, b: Timing) => Date.parse(a.startsAt) - Date.parse(b.startsAt);

/**
 * What a lesson's row shows when several cohorts have a session for it: the
 * running one, else the nearest coming one, else the last finished one.
 */
export function lessonState<T extends Timing>(
  sessions: T[],
  now: number
): { kind: SessionState; session: T } | { kind: "unscheduled"; session: null } {
  const ordered = [...sessions].sort(byStart);
  for (const kind of ["running", "upcoming"] as const) {
    const session = ordered.find((s) => sessionState(s, now) === kind);
    if (session) return { kind, session };
  }
  const last = ordered.at(-1);
  return last ? { kind: "finished", session: last } : { kind: "unscheduled", session: null };
}

/** The row open when the course page loads: the running lesson, else the next one. */
export function defaultOpenLesson<T extends Timing & { lessonId: string }>(sessions: T[], now: number) {
  const state = lessonState(sessions, now);
  return state.kind === "running" || state.kind === "upcoming" ? state.session.lessonId : null;
}
