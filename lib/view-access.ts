import { viewerKind } from "./files";

export type ViewDecision = "allow" | "not_found" | "error";

/** Decides what /view does with the row the signed-in user could read. */
export function decideViewAccess(
  material: { kind: string; file_name: string | null; mime_type: string | null } | null,
  error: { code?: string } | null
): ViewDecision {
  if (error) return "error";
  if (!material || material.kind !== "file") return "not_found";
  return viewerKind(material.file_name, material.mime_type) ? "allow" : "not_found";
}
