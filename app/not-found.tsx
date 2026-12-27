import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { AR } from "@/lib/strings.ar";

export const metadata: Metadata = { title: AR.titles.notFound };

export default function NotFound() {
  return (
    <>
      <PageHeader />
      <main className="flex flex-1 flex-col items-center justify-center gap-2 px-4 py-12 text-center">
        <p className="font-heading text-6xl font-bold text-primary">{AR.notFound.code}</p>
        <h1 className="text-2xl font-bold">{AR.notFound.heading}</h1>
        <p className="text-muted-foreground">{AR.notFound.description}</p>
      </main>
    </>
  );
}
