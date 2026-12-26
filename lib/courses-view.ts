type Timed = { starts_at: string; ends_at: string };

/**
 * The running session, or else the next one, then the rest: upcoming soonest
 * first, past newest first.
 */
export function arrangeSessions<T extends Timed>(sessions: T[], now: number) {
  const start = (s: T) => Date.parse(s.starts_at);
  const upcoming = sessions
    .filter((s) => Date.parse(s.ends_at) > now)
    .sort((a, b) => start(a) - start(b));
  const past = sessions
    .filter((s) => Date.parse(s.ends_at) <= now)
    .sort((a, b) => start(b) - start(a));
  const first = upcoming[0];
  return {
    featured: first ? { session: first, running: start(first) <= now } : null,
    others: [...upcoming.slice(1), ...past],
  };
}
