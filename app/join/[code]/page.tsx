import { PageHeader } from "@/components/page-header";
import { Suspense } from "react";
import { JoinForm } from "./join-form";
import { AR } from "@/lib/strings.ar";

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
    <>
      <PageHeader />
      <main className="flex flex-1 items-center justify-center px-4 py-8">
        <Suspense
          fallback={
            <p className="text-sm text-muted-foreground">{AR.app.loading}</p>
          }
        >
          <JoinContent params={params} />
        </Suspense>
      </main>
    </>
  );
}
