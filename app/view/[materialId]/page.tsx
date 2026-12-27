import { AR } from "@/lib/strings.ar";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { isUuid, viewerKind } from "@/lib/files";
import { createClient } from "@/lib/supabase/server";
import { DeckViewer } from "./deck-viewer";

export const metadata: Metadata = { title: AR.titles.view };

export const instant = false;

export default async function ViewMaterialPage({
  params,
}: {
  params: Promise<{ materialId: string }>;
}) {
  const { materialId } = await params;
  const user = await requireUser(`/view/${materialId}`);
  if (!isUuid(materialId)) notFound();

  // proxy.ts has already answered 404 or 503; this repeats the check for safety.
  const supabase = await createClient();
  const { data: material, error } = await supabase
    .from("materials")
    .select("title, file_name, mime_type, lessons(course_id)")
    .eq("id", materialId)
    .maybeSingle();
  if (error) throw new Error(`view: failed to read material (${error.code})`);
  const kind = material && viewerKind(material.file_name, material.mime_type);
  if (!material || !kind) notFound();

  const backHref =
    user.role === "admin" && material.lessons
      ? `/admin/courses/${material.lessons.course_id}`
      : "/courses";

  return (
    <DeckViewer materialId={materialId} title={material.title} kind={kind} backHref={backHref} />
  );
}
