import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/lib/database.types";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function rewriteNotFound(
  request: NextRequest,
  supabaseResponse: NextResponse
): NextResponse {
  const notFoundResponse = NextResponse.rewrite(
    new URL("/not-found", request.url),
    { status: 404 }
  );
  supabaseResponse.cookies.getAll().forEach((cookie) => {
    notFoundResponse.cookies.set(cookie);
  });
  return notFoundResponse;
}

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) => {
            request.cookies.set(name, value);
          });
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => {
            supabaseResponse.cookies.set(name, value, options);
          });
          if (headers) {
            Object.entries(headers).forEach(([key, value]) => {
              supabaseResponse.headers.set(key, value);
            });
          }
        },
      },
    }
  );

  // Refresh the session via getClaims() (never getSession()).
  const { data } = await supabase.auth.getClaims();

  const pathname = request.nextUrl.pathname;
  if (
    (pathname === "/admin" || pathname.startsWith("/admin/")) &&
    data?.claims?.sub
  ) {
    const userId = data.claims.sub;
    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", userId)
      .maybeSingle();

    if (profile?.role !== "admin") {
      return rewriteNotFound(request, supabaseResponse);
    }

    const courseMatch = /^\/admin\/courses\/([^/]+)$/.exec(pathname);
    if (courseMatch) {
      const courseId = courseMatch[1];
      if (!UUID_RE.test(courseId)) {
        return rewriteNotFound(request, supabaseResponse);
      }
      const { data: course } = await supabase
        .from("courses")
        .select("id")
        .eq("id", courseId)
        .eq("owner_id", userId)
        .maybeSingle();
      if (!course) {
        return rewriteNotFound(request, supabaseResponse);
      }
    }

    const cohortMatch = /^\/admin\/cohorts\/([^/]+)$/.exec(pathname);
    if (cohortMatch) {
      const cohortId = cohortMatch[1];
      if (!UUID_RE.test(cohortId)) {
        return rewriteNotFound(request, supabaseResponse);
      }
      const { data: cohort } = await supabase
        .from("cohorts")
        .select("id, courses!inner(owner_id)")
        .eq("id", cohortId)
        .eq("courses.owner_id", userId)
        .maybeSingle();
      if (!cohort) {
        return rewriteNotFound(request, supabaseResponse);
      }
    }
  }

  if (pathname === "/reset") {
    supabaseResponse.headers.set("Referrer-Policy", "no-referrer");
  }

  return supabaseResponse;
}
