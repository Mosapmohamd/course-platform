import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getOptionalUser } from "@/lib/auth";
import { AR } from "@/lib/strings.ar";

async function HomeRedirect(): Promise<null> {
  const user = await getOptionalUser();
  if (!user) {
    redirect("/login");
  }
  redirect(user.role === "admin" ? "/admin" : "/courses");
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <main className="flex flex-1 items-center justify-center p-4 text-sm text-muted-foreground">
          {AR.app.loading}
        </main>
      }
    >
      <HomeRedirect />
    </Suspense>
  );
}
