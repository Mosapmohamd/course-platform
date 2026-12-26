"use server";

import { revalidatePath } from "next/cache";
import type { Status } from "@/lib/attendance";
import {
  endAttendanceWindow,
  setAttendanceRow,
  startAttendanceWindow,
} from "@/lib/attendance-service";
import { requireAdmin } from "@/lib/auth";
import type { ActionResult } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

async function asAdmin<T>(
  run: (supabase: Awaited<ReturnType<typeof createClient>>, adminId: string) => Promise<ActionResult<T>>
): Promise<ActionResult<T>> {
  const admin = await requireAdmin();
  const result = await run(await createClient(), admin.id);
  if (result.ok) revalidatePath("/admin/sessions/[sessionId]", "page");
  return result;
}

export async function startAttendance(sessionId: string) {
  return asAdmin((db, id) => startAttendanceWindow(db, id, sessionId));
}

export async function endAttendance(sessionId: string) {
  return asAdmin((db, id) => endAttendanceWindow(db, id, sessionId));
}

export async function setAttendance(sessionId: string, userId: string, status: Status) {
  return asAdmin((db, id) => setAttendanceRow(db, id, sessionId, userId, status));
}
