import type { Metadata } from "next";
import { AuthShell } from "@/components/auth-shell";
import { Suspense } from "react";
import { JoinForm } from "./join-form";
import { AR } from "@/lib/strings.ar";

export const metadata: Metadata = { title: AR.titles.join };

async function JoinContent({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  return <JoinForm code={code} />;
}

export default function JoinPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  return (
    <AuthShell>
      <Suspense
        fallback={
          <p className="text-sm text-muted-foreground">{AR.app.loading}</p>
        }
      >
        <JoinContent params={params} />
      </Suspense>
    </AuthShell>
  );
}
