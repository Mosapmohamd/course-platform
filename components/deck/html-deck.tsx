"use client";

import { useEffect, useState } from "react";
import { focusIfPresenting } from "@/components/deck/present-button";
import { patchDeckHtml } from "@/lib/deck-html";
import { AR } from "@/lib/strings.ar";

// Never add allow-same-origin: the deck must not reach the signed-in account.
const SANDBOX = "allow-scripts allow-popups allow-popups-to-escape-sandbox";

/** Runs an uploaded HTML deck inside a sandboxed frame. No key handlers here. */
export function HtmlDeck({ fileUrl }: { fileUrl: string }) {
  const [html, setHtml] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const abort = new AbortController();
    (async () => {
      try {
        const response = await fetch(fileUrl, { signal: abort.signal, cache: "no-store" });
        if (!response.ok) throw new Error(String(response.status));
        // Storage serves HTML as plain text, so decode it here.
        const text = new TextDecoder("utf-8").decode(await response.arrayBuffer());
        setHtml(patchDeckHtml(text));
      } catch {
        if (!abort.signal.aborted) setFailed(true);
      }
    })();
    return () => abort.abort();
  }, [fileUrl]);

  if (failed) {
    return <p className="m-auto p-4 text-sm text-destructive">{AR.viewer.loadError}</p>;
  }
  if (html === null) {
    return <p className="m-auto p-4 text-sm text-muted-foreground">{AR.viewer.loading}</p>;
  }
  return (
    <iframe
      data-testid="html-deck-frame"
      data-deck-focus
      title={AR.viewer.deckTitle}
      sandbox={SANDBOX}
      allow="fullscreen"
      srcDoc={html}
      onLoad={(event) => focusIfPresenting(event.currentTarget)}
      className="h-full w-full flex-1 border-0 bg-background"
    />
  );
}
