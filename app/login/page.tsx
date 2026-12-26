import { PageHeader } from "@/components/page-header";
import { Suspense } from "react";
import { LoginForm } from "./login-form";
import { AR } from "@/lib/strings.ar";

async function LoginContent({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[]; reset?: string | string[] }>;
}) {
  const params = await searchParams;
  const next = typeof params.next === "string" ? params.next : undefined;
  const resetSuccess = params.reset === "1";

  return <LoginForm next={next} resetSuccess={resetSuccess} />;
}

export default function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[]; reset?: string | string[] }>;
}) {
  return (
    <>
      <PageHeader />
      <main className="flex flex-1 items-center justify-center px-4 py-8">
        <Suspense
          fallback={
            <p className="text-sm text-muted-foreground">{AR.app.loading}</p>
          }
        >
          <LoginContent searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}
