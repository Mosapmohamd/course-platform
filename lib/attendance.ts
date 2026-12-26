// Attendance logic that both the server and the browser use.

export const STATUSES = ["present", "late", "absent", "excused"] as const;
export type Status = (typeof STATUSES)[number];
export type Source = "code" | "manual";

/** How long a code stays open. */
export const OPEN_FOR_MS = 10 * 60_000;

/** Students are marked late this long after the start: mark_attendance decides it. */
export const LATE_AFTER_MS = 15 * 60_000;

/** A code copied from a chat: Arabic or Persian digits, spaces and direction marks. */
export function normalizeCode(input: string): string {
  return input
    .replace(/[\s\u00A0\u200B-\u200F\u202A-\u202E\u2066-\u2069\u061C]/g, "")
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

const REFUSALS = ["wrong_code", "code_expired", "not_enrolled", "not_authenticated"] as const;

export function markError(error: { code?: string; message: string }) {
  const refusal = REFUSALS.find((name) => error.message === name);
  if (refusal) return refusal;
  // supabase-js reports a request that got no answer with an empty code.
  return error.code === "" ? ("network" as const) : ("unexpected" as const);
}

const SLACK_MS = 2_000;

/**
 * When the time runs out, on this page's monotonic clock. It comes from the time
 * left as the server calculated it, never from the laptop's wall clock, and a
 * later render does not move it unless the server says clearly less.
 */
export function syncDeadline(previous: number | undefined, msLeft: number, now: number): number {
  const next = now + msLeft;
  return previous === undefined || next < previous - SLACK_MS ? next : previous;
}

export function formatLeft(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export type RosterRow = {
  userId: string;
  name: string;
  removed: boolean;
  status: Status | null;
  source: Source | null;
};

export function buildRoster(
  enrollments: { user_id: string; status: string; profiles: { full_name: string; email: string } }[],
  records: { user_id: string; status: string; source: string }[]
) {
  const byUser = new Map(records.map((record) => [record.user_id, record]));
  const counts = { present: 0, late: 0, absent: 0, excused: 0, none: 0 };
  const rows: RosterRow[] = [];
  for (const enrollment of enrollments) {
    const record = byUser.get(enrollment.user_id);
    const removed = enrollment.status !== "active";
    if (removed && !record) continue;
    const status = (record?.status ?? null) as Status | null;
    if (!removed) counts[status ?? "none"] += 1;
    rows.push({
      userId: enrollment.user_id,
      name: enrollment.profiles.full_name || enrollment.profiles.email,
      removed,
      status,
      source: (record?.source ?? null) as Source | null,
    });
  }
  return { rows, counts };
}
