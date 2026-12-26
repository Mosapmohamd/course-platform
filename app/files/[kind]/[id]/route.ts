import { handleFileDownload } from "@/lib/file-download";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request, ctx: RouteContext<"/files/[kind]/[id]">) {
  const { kind, id } = await ctx.params;
  return handleFileDownload(await createClient(), kind, id, {
    view: new URL(request.url).searchParams.get("view") === "1",
    destination: request.headers.get("sec-fetch-dest"),
  });
}
