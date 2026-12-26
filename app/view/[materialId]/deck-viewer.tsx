"use client";

import Link from "next/link";
import { useRef } from "react";
import { HtmlDeck } from "@/components/deck/html-deck";
import { PdfDeck } from "@/components/deck/pdf-deck";
import { PresentButton } from "@/components/deck/present-button";
import { OutlineLink } from "@/components/outline-link";
import { textDirection } from "@/lib/direction";
import { AR } from "@/lib/strings.ar";

export function DeckViewer({
  materialId,
  title,
  kind,
  backHref,
}: {
  materialId: string;
  title: string;
  kind: "html" | "pdf";
  backHref: string;
}) {
  const container = useRef<HTMLDivElement>(null);
  const fileUrl = `/files/material/${materialId}`;

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-3 px-3 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <Link href={backHref} className="text-sm text-muted-foreground hover:underline">
            ← {AR.viewer.back}
          </Link>
          <h1 dir={textDirection(title)} className="truncate text-lg font-semibold">
            {title}
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <OutlineLink href={fileUrl} size="default">
            {AR.materials.download}
          </OutlineLink>
          <PresentButton container={container} />
        </div>
      </div>
      <div
        ref={container}
        data-testid="deck-container"
        className="flex h-[75dvh] w-full flex-col overflow-hidden rounded-lg border bg-background fullscreen:h-screen fullscreen:rounded-none fullscreen:border-0"
      >
        {kind === "html" ? <HtmlDeck fileUrl={fileUrl} /> : <PdfDeck fileUrl={fileUrl} />}
      </div>
    </main>
  );
}
