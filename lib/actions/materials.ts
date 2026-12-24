"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import type { ActionResult } from "@/lib/errors";
import {
  deleteMaterialRow,
  moveMaterialRow,
  saveMaterialRow,
  type SaveMaterialInput,
} from "@/lib/material-service";
import { createClient } from "@/lib/supabase/server";

function refresh() {
  revalidatePath("/admin/courses/[courseId]", "page");
}

export async function saveMaterial(
  input: SaveMaterialInput
): Promise<ActionResult<{ id: string }>> {
  const admin = await requireAdmin();
  const result = await saveMaterialRow(await createClient(), admin.id, input);
  if (result.ok) refresh();
  return result;
}

export async function deleteMaterial(id: string): Promise<ActionResult> {
  const admin = await requireAdmin();
  const result = await deleteMaterialRow(await createClient(), admin.id, id);
  if (!result.ok) return result;
  refresh();
  return { ok: true, data: undefined };
}

export async function moveMaterial(
  id: string,
  direction: "up" | "down"
): Promise<ActionResult> {
  const admin = await requireAdmin();
  const result = await moveMaterialRow(await createClient(), admin.id, id, direction);
  if (!result.ok) return result;
  refresh();
  return { ok: true, data: undefined };
}
