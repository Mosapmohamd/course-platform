import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  decideAdminProfileAccess,
  decideOwnedResourceAccess,
} from "@/lib/admin-access";
import type { Database } from "@/lib/database.types";
import { AR } from "@/lib/strings.ar";
import { decideViewAccess } from "@/lib/view-access";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function withCookies(response: NextResponse, source: NextResponse): NextResponse {
  source.cookies.getAll().forEach((cookie) => {
    response.cookies.set(cookie);
  });
  return response;
}

function rewriteNotFound(
  request: NextRequest,
  supabaseResponse: NextResponse
): NextResponse {
  return withCookies(
    NextResponse.rewrite(new URL("/not-found", request.url), { status: 404 }),
    supabaseResponse
  );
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
    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", userId)
      .maybeSingle();

    const profileDecision = decideAdminProfileAccess(profile, profileError);
    if (profileDecision === "not_found") {
      return rewriteNotFound(request, supabaseResponse);
    }

    if (profileDecision === "passthrough") {
      console.error("proxy: failed to read profile", profileError?.code);
    } else {
      const courseMatch = /^\/admin\/courses\/([^/]+)$/.exec(pathname);
      if (courseMatch) {
        const courseId = courseMatch[1];
        if (!UUID_RE.test(courseId)) {
          return rewriteNotFound(request, supabaseResponse);
        }
        const { data: course, error: courseError } = await supabase
          .from("courses")
          .select("id")
          .eq("id", courseId)
          .eq("owner_id", userId)
          .maybeSingle();
        const courseDecision = decideOwnedResourceAccess(course, courseError);
        if (courseDecision === "not_found") {
          return rewriteNotFound(request, supabaseResponse);
        }
        if (courseDecision === "passthrough") {
          console.error("proxy: failed to read course", courseError?.code);
        }
      }

      const cohortMatch = /^\/admin\/cohorts\/([^/]+)$/.exec(pathname);
      if (cohortMatch) {
        const cohortId = cohortMatch[1];
        if (!UUID_RE.test(cohortId)) {
          return rewriteNotFound(request, supabaseResponse);
        }
        const { data: cohort, error: cohortError } = await supabase
          .from("cohorts")
          .select("id, courses!inner(owner_id)")
          .eq("id", cohortId)
          .eq("courses.owner_id", userId)
          .maybeSingle();
        const cohortDecision = decideOwnedResourceAccess(cohort, cohortError);
        if (cohortDecision === "not_found") {
          return rewriteNotFound(request, supabaseResponse);
        }
        if (cohortDecision === "passthrough") {
          console.error("proxy: failed to read cohort", cohortError?.code);
        }
      }
    }
  }

  // A page that has started streaming cannot change its status, so /view is
  // decided here: a real redirect, 404 or 503.
  const viewMatch = /^\/view\/([^/]+)$/.exec(pathname);
  if (viewMatch) {
    const materialId = viewMatch[1];
    if (!data?.claims?.sub) {
      const login = new URL("/login", request.url);
      login.searchParams.set("next", pathname);
      return withCookies(NextResponse.redirect(login), supabaseResponse);
    }
    if (!UUID_RE.test(materialId)) {
      return rewriteNotFound(request, supabaseResponse);
    }
    const { data: material, error: materialError } = await supabase
      .from("materials")
      .select("kind, file_name, mime_type")
      .eq("id", materialId)
      .maybeSingle();
    const viewDecision = decideViewAccess(material, materialError);
    if (viewDecision === "not_found") {
      return rewriteNotFound(request, supabaseResponse);
    }
    if (viewDecision === "error") {
      console.error("proxy: failed to read material", materialError?.code);
      return withCookies(
        new NextResponse(AR.errors.unexpected, {
          status: 503,
          headers: {
            "Cache-Control": "no-store",
            "Content-Type": "text/plain; charset=utf-8",
          },
        }),
        supabaseResponse
      );
    }
  }

  if (pathname === "/reset") {
    supabaseResponse.headers.set("Referrer-Policy", "no-referrer");
  }

  return supabaseResponse;
}
