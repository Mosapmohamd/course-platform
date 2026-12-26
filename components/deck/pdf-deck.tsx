"use client";

import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { useEffect, useRef, useState } from "react";
import { focusIfPresenting } from "@/components/deck/present-button";
import { Button } from "@/components/ui/button";
import { AR } from "@/lib/strings.ar";

// Right to left, like the course's HTML decks: ArrowLeft goes forward.
const NEXT_KEYS = ["ArrowLeft", "PageDown", " "];
const PREVIOUS_KEYS = ["ArrowRight", "PageUp"];

/** Draws one PDF page at a time, sized to the space it has. */
export function PdfDeck({ fileUrl, arrowKeys = true }: { fileUrl: string; arrowKeys?: boolean }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [failed, setFailed] = useState(false);
  const pages = pdf?.numPages ?? 0;

  useEffect(() => {
    const abort = new AbortController();
    let close: (() => void) | undefined;
    (async () => {
      try {
        // The legacy build also runs on older phone browsers.
        const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
        pdfjs.GlobalWorkerOptions.workerSrc = new URL(
          "pdfjs-dist/legacy/build/pdf.worker.min.mjs",
          import.meta.url
        ).toString();
        const response = await fetch(fileUrl, { signal: abort.signal, cache: "no-store" });
        if (!response.ok) throw new Error(String(response.status));
        const task = pdfjs.getDocument({ data: await response.arrayBuffer() });
        close = () => void task.destroy();
        const document = await task.promise;
        if (!abort.signal.aborted) setPdf(document);
      } catch {
        if (!abort.signal.aborted) setFailed(true);
      }
    })();
    return () => {
      abort.abort();
      close?.();
      setPdf(null);
    };
  }, [fileUrl]);

  useEffect(() => {
    if (pdf && rootRef.current) focusIfPresenting(rootRef.current);
  }, [pdf]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const observer = new ResizeObserver(([entry]) => {
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!pdf || !canvas || !size.width || !size.height) return;
    let cancelled = false;
    let task: RenderTask | undefined;
    (async () => {
      const current = await pdf.getPage(page);
      if (cancelled) return;
      const base = current.getViewport({ scale: 1 });
      const scale = Math.min(size.width / base.width, size.height / base.height);
      const viewport = current.getViewport({ scale: scale * window.devicePixelRatio });
      // Draw off screen first: pdf.js cannot share a canvas between two renders.
      const buffer = window.document.createElement("canvas");
      buffer.width = Math.floor(viewport.width);
      buffer.height = Math.floor(viewport.height);
      task = current.render({ canvas: buffer, viewport });
      await task.promise;
      if (cancelled) return;
      canvas.width = buffer.width;
      canvas.height = buffer.height;
      canvas.style.width = `${Math.floor(base.width * scale)}px`;
      canvas.style.height = `${Math.floor(base.height * scale)}px`;
      canvas.getContext("2d")?.drawImage(buffer, 0, 0);
    })().catch((error: Error) => {
      if (!cancelled && error.name !== "RenderingCancelledException") setFailed(true);
    });
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [pdf, page, size]);

  useEffect(() => {
    if (!pages) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      // Where the arrows mean something else, and Space presses a button.
      if (!arrowKeys && !event.key.startsWith("Page")) return;
      const back = PREVIOUS_KEYS.includes(event.key) || (event.key === " " && event.shiftKey);
      if (!back && !NEXT_KEYS.includes(event.key)) return;
      // Also stops Space from pressing whichever button has focus.
      event.preventDefault();
      setPage((p) => Math.min(pages, Math.max(1, p + (back ? -1 : 1))));
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pages, arrowKeys]);

  return (
    <div
      ref={rootRef}
      data-deck-focus
      tabIndex={-1}
      className="flex min-h-0 w-full flex-1 flex-col outline-none"
    >
      <div ref={stageRef} className="relative min-h-0 flex-1 overflow-hidden">
        <div className="absolute inset-0 flex items-center justify-center">
          {failed ? (
            <p className="text-sm text-destructive">{AR.viewer.loadError}</p>
          ) : !pdf ? (
            <p className="text-sm text-muted-foreground">{AR.viewer.loading}</p>
          ) : null}
          <canvas ref={canvasRef} data-testid="pdf-canvas" className={pdf ? "" : "hidden"} />
        </div>
      </div>
      {pdf && (
        <div className="flex items-center justify-center gap-3 bg-background py-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={page === 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            {AR.viewer.previousPage}
          </Button>
          <span dir="ltr" data-testid="pdf-page-counter" className="text-sm tabular-nums">
            {page} / {pages}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={page === pages}
            onClick={() => setPage((p) => Math.min(pages, p + 1))}
          >
            {AR.viewer.nextPage}
          </Button>
        </div>
      )}
    </div>
  );
}
