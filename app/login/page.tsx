import type { Metadata } from "next";
import { AuthShell } from "@/components/auth-shell";
import { Suspense } from "react";
import { LoginForm } from "./login-form";
import { AR } from "@/lib/strings.ar";

export const metadata: Metadata = { title: AR.titles.login };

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
    <AuthShell>
      <Suspense
        fallback={
          <p className="text-sm text-muted-foreground">{AR.app.loading}</p>
        }
      >
        <LoginContent searchParams={searchParams} />
      </Suspense>
      <p data-testid="forgot-password" className="rounded-xl bg-muted px-4 py-3 text-[0.95rem]">
        <b>{AR.app.forgotPassword}</b> {AR.app.forgotPasswordHow}
      </p>
    </AuthShell>
  );
}
