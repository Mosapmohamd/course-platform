import { PageHeader } from "@/components/page-header";
import type { Metadata } from "next";
import { Suspense } from "react";
import { ResetForm } from "./reset-form";
import { AR } from "@/lib/strings.ar";

export const metadata: Metadata = {
  referrer: "no-referrer",
};

async function ResetContent({
  searchParams,
}: {
  searchParams: Promise<{ token_hash?: string | string[] }>;
}) {
  const params = await searchParams;
  const tokenHash =
    typeof params.token_hash === "string" ? params.token_hash : undefined;

  return <ResetForm tokenHash={tokenHash} />;
}

export default function ResetPage({
  searchParams,
}: {
  searchParams: Promise<{ token_hash?: string | string[] }>;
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
          <ResetContent searchParams={searchParams} />
        </Suspense>
      </main>
    </>
  );
}
