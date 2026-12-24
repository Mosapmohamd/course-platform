import { Suspense } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SignOutButton } from "@/components/sign-out-button";
import { requireUser } from "@/lib/auth";
import { AR } from "@/lib/strings.ar";
import { createClient } from "@/lib/supabase/server";

async function CoursesContent() {
  const user = await requireUser("/courses");
  const supabase = await createClient();
  const { data: cohorts, error } = await supabase
    .from("cohorts")
    .select("id, name")
    .order("created_at", { ascending: true });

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
