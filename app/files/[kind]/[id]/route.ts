import { handleFileDownload } from "@/lib/file-download";
import { createClient } from "@/lib/supabase/server";

export async function GET(_request: Request, ctx: RouteContext<"/files/[kind]/[id]">) {
  const { kind, id } = await ctx.params;
  return handleFileDownload(await createClient(), kind, id);
}
