"use server";

import { revalidatePath } from "next/cache";
import {
  closeActivityRow,
  deleteActivityRow,
  moveActivityRow,
  openActivityRow,
  saveActivityRow,
  type OpenActivityInput,
  type SaveActivityInput,
} from "@/lib/activity-service";
import { requireAdmin } from "@/lib/auth";
import type { ActionResult } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

async function asAdmin<T>(
  run: (supabase: Awaited<ReturnType<typeof createClient>>, adminId: string) => Promise<ActionResult<T>>
): Promise<ActionResult<T>> {
  const admin = await requireAdmin();
  const result = await run(await createClient(), admin.id);
  if (result.ok) {
    revalidatePath("/admin/courses/[courseId]", "page");
    revalidatePath("/admin/sessions/[sessionId]", "page");
  }
  return result;
}

export async function saveActivity(input: SaveActivityInput) {
  return asAdmin((db, id) => saveActivityRow(db, id, input));
}

export async function deleteActivity(activityId: string) {
  return asAdmin((db, id) => deleteActivityRow(db, id, activityId));
}

export async function moveActivity(activityId: string, direction: "up" | "down") {
  return asAdmin((db, id) => moveActivityRow(db, id, activityId, direction));
}

export async function openActivity(input: OpenActivityInput) {
  return asAdmin((db, id) => openActivityRow(db, id, input));
}

export async function closeActivity(sessionActivityId: string) {
  return asAdmin((db, id) => closeActivityRow(db, id, sessionActivityId));
}
