import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { isUuid } from "./files";
import { previewKind } from "./preview";
import { AR } from "./strings.ar";

const SIGNED_LINK_SECONDS = 60;
const NO_STORE = { "Cache-Control": "no-store" };
// Sec-Fetch-Dest values that would let the browser render a file as a page.
const AS_A_PAGE = ["document", "iframe", "frame", "object", "embed"];

function text(message: string, status: number): Response {
  return new Response(message, {
    status,
    headers: { ...NO_STORE, "Content-Type": "text/plain; charset=utf-8" },
  });
}

function redirectTo(location: string): Response {
  return new Response(null, { status: 307, headers: { ...NO_STORE, Location: location } });
}

/**
 * Reads the row as the signed-in user, so row-level security decides access, then
 * redirects to a short-lived link that downloads under the original name.
 *
 * With `view`, a submission file of a type the page can show gets the link without
 * the download option. A student chooses the stored content type, so a link opened
 * as a page of its own still downloads.
 */
export async function handleFileDownload(
  supabase: SupabaseClient<Database>,
  kind: string,
  id: string,
  { view = false, destination = null }: { view?: boolean; destination?: string | null } = {}
): Promise<Response> {
  if (kind !== "material" && kind !== "submission") return text(AR.notFound.heading, 404);

  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims?.sub) {
    return redirectTo(`/login?next=${encodeURIComponent(`/files/${kind}/${id}`)}`);
  }
  if (!isUuid(id)) return text(AR.notFound.heading, 404);

  let file: { path: string; name: string } | null = null;
  if (kind === "material") {
    const { data, error } = await supabase
      .from("materials")
      .select("storage_path, file_name")
      .eq("id", id)
      .maybeSingle();
    if (error) {
      console.error("file download: failed to read material", error.code);
      return text(AR.errors.unexpected, 500);
    }
    if (data?.storage_path && data.file_name) {
      file = { path: data.storage_path, name: data.file_name };
    }
  } else {
    const { data, error } = await supabase
      .from("submission_files")
      .select("storage_path, name")
      .eq("id", id)
      .maybeSingle();
    if (error) {
      console.error("file download: failed to read submission file", error.code);
      return text(AR.errors.unexpected, 500);
    }
    if (data) file = { path: data.storage_path, name: data.name };
  }
  if (!file) return text(AR.notFound.heading, 404);

  const shown =
    view &&
    kind === "submission" &&
    previewKind(file.name) !== "other" &&
    !AS_A_PAGE.includes(destination ?? "");
  const { data: signed, error: signError } = await supabase.storage
    .from(kind === "material" ? "materials" : "submissions")
    .createSignedUrl(file.path, SIGNED_LINK_SECONDS, shown ? {} : { download: file.name });
  if (signError || !signed) {
    console.error("file download: failed to sign", signError?.message);
    return /not found/i.test(signError?.message ?? "")
      ? text(AR.notFound.heading, 404)
      : text(AR.errors.unexpected, 500);
  }
  return redirectTo(signed.signedUrl);
}
