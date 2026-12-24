import Link from "next/link";
import { Suspense } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SignOutButton } from "@/components/sign-out-button";
import { requireUser } from "@/lib/auth";
import { textDirection } from "@/lib/direction";
import { AR } from "@/lib/strings.ar";
import { createClient } from "@/lib/supabase/server";
import { formatCairo } from "@/lib/time";

async function CoursesContent() {
  const user = await requireUser("/courses");
  const supabase = await createClient();
  const { data: cohorts, error } = await supabase
    .from("cohorts")
    .select("id, name, sessions(id, starts_at, lessons(title))")
    .order("created_at", { ascending: true })
    .order("starts_at", { referencedTable: "sessions", ascending: true });

  if (error) {
    console.error("CoursesPage: failed to load cohorts", error.code);
  }

  return (
    <div className="mx-auto w-full max-w-lg space-y-6 px-4 py-8">
      <header className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">{AR.courses.heading}</h1>
          <p className="text-sm text-muted-foreground">{user.fullName}</p>
        </div>
        <SignOutButton />
      </header>

      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{AR.courses.loadError}</AlertDescription>
        </Alert>
      ) : cohorts && cohorts.length > 0 ? (
        <ul className="space-y-3">
          {cohorts.map((cohort) => (
            <li key={cohort.id}>
              <Card>
                <CardHeader className="py-4">
                  <CardTitle className="text-base">{cohort.name}</CardTitle>
                </CardHeader>
                {cohort.sessions.length > 0 && (
                  <CardContent className="pb-4">
                    <ul className="space-y-2">
                      {cohort.sessions.map((session) => (
                        <li key={session.id} data-testid="session-link">
                          <Link
                            href={
                              user.role === "admin"
                                ? `/admin/sessions/${session.id}`
                                : `/s/${session.id}`
                            }
                            className="block rounded-md border p-2 text-sm hover:bg-muted"
                          >
                            <span
                              dir={textDirection(session.lessons?.title ?? "")}
                              className="block font-medium"
                            >
                              {session.lessons?.title}
                            </span>
                            <span className="text-muted-foreground">
                              {formatCairo(session.starts_at)}
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                )}
              </Card>
            </li>
          ))}
        </ul>
      ) : (
        <Card>
          <CardContent className="py-6 text-sm text-muted-foreground">
            {AR.courses.empty}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

export default function CoursesPage() {
  return (
    <main className="flex-1">
      <Suspense
        fallback={
          <p className="p-8 text-center text-sm text-muted-foreground">
            {AR.app.loading}
          </p>
        }
      >
        <CoursesContent />
      </Suspense>
    </main>
  );
}
