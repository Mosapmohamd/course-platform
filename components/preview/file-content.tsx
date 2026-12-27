"use client";

import { useEffect, useRef, useState } from "react";
import { CopyMessage } from "@/components/copy-message";
import { PdfDeck } from "@/components/deck/pdf-deck";
import { KindBadge } from "@/components/kind-badge";
import { Markdown } from "@/components/markdown";
import { downloadUrl, viewUrl, type SubmittedFile } from "@/components/preview/submitted-files";
import { buttonVariants } from "@/components/ui/button";
import { readNotebook, type NotebookOutput } from "@/lib/notebook";
import { extensionName, MAX_CSV_ROWS, MAX_TEXT_BYTES, parseCsv, previewKind } from "@/lib/preview";
import { AR } from "@/lib/strings.ar";
import { cn } from "@/lib/utils";

// Markdown much longer than this takes seconds to lay out: it is shown as text.
const MAX_MARKDOWN = 100_000;

/** One file, loaded when this appears. Its content only ever goes in as text. */
export function FileContent({ file }: { file: SubmittedFile }) {
  switch (previewKind(file.name)) {
    case "image":
      return <Picture file={file} />;
    case "video":
    case "audio":
      return <Player file={file} />;
    case "pdf":
      return (
        <div className="flex min-h-0 flex-1 flex-col p-2">
          <PdfDeck fileUrl={viewUrl(file)} arrowKeys={false} />
        </div>
      );
    case "notebook":
    case "text":
      return <TextFile file={file} />;
    default:
      return <NoPreview file={file} />;
  }
}

function sizeText(bytes: number) {
  const megabytes = bytes / (1024 * 1024);
  return megabytes >= 1
    ? `${megabytes.toFixed(1)} ${AR.preview.megabytes}`
    : `${Math.max(1, Math.round(bytes / 1024))} ${AR.preview.kilobytes}`;
}

function NoPreview({ file }: { file: SubmittedFile }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 overflow-auto p-4 text-center">
      <KindBadge fileName={file.name} />
      <p dir="ltr" className="font-semibold [overflow-wrap:anywhere]">
        {file.name}
      </p>
      <p className="text-sm text-muted-foreground">
        {extensionName(file.name).toUpperCase()}
        {file.size != null && ` · ${sizeText(file.size)}`}
      </p>
      <p>{AR.preview.noPreview}</p>
      <a
        href={downloadUrl(file)}
        aria-label={`${AR.preview.download} ${file.name}`}
        className={cn(buttonVariants())}
      >
        {AR.preview.download}
      </a>
    </div>
  );
}

function Failed() {
  return (
    <p data-testid="view-failed" role="alert" className="m-auto max-w-md p-4 text-center">
      {AR.preview.failed}
    </p>
  );
}

function Picture({ file }: { file: SubmittedFile }) {
  const [full, setFull] = useState(false);
  const [failed, setFailed] = useState(false);
  if (failed) return <Failed />;
  return (
    <div
      dir="ltr"
      data-scrollbox={full ? "" : undefined}
      tabIndex={full ? 0 : undefined}
      className="min-h-0 flex-1 overflow-auto bg-muted"
    >
      <button
        type="button"
        aria-label={full ? AR.preview.fit : AR.preview.zoom}
        onClick={() => setFull((value) => !value)}
        className={cn(
          "flex items-center justify-center",
          full ? "min-h-full min-w-full cursor-zoom-out" : "size-full cursor-zoom-in",
        )}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          data-testid="view-picture"
          src={viewUrl(file)}
          alt={file.name}
          onError={() => setFailed(true)}
          className={full ? "max-w-none" : "max-h-full max-w-full object-contain"}
        />
      </button>
    </div>
  );
}

function Player({ file }: { file: SubmittedFile }) {
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  // Whether the current link ever gave the player anything, and where it was.
  const loaded = useRef(false);
  const resume = useRef<{ time: number; playing: boolean } | null>(null);
  const Tag = previewKind(file.name) === "video" ? "video" : "audio";
  if (failed) return <Failed />;

  return (
    <div className="flex min-h-0 flex-1 items-center justify-center bg-muted p-2">
      <Tag
        data-testid={`view-${Tag}`}
        controls
        playsInline
        preload="metadata"
        // A link lasts a minute: a new one carries on from the same second.
        src={attempt === 0 ? viewUrl(file) : `${viewUrl(file)}&again=${attempt}`}
        onLoadedMetadata={(event) => {
          loaded.current = true;
          const from = resume.current;
          resume.current = null;
          if (!from) return;
          event.currentTarget.currentTime = from.time;
          if (from.playing) void event.currentTarget.play().catch(() => {});
        }}
        onError={(event) => {
          // A new link that gives nothing means the browser cannot play the file.
          if (!loaded.current) return setFailed(true);
          loaded.current = false;
          resume.current = { time: event.currentTarget.currentTime, playing: !event.currentTarget.paused };
          setAttempt((n) => n + 1);
        }}
        className="max-h-full w-full max-w-4xl"
      />
    </div>
  );
}

/** At most the first `limit` bytes, and whether there was more. */
async function readStart(response: Response, limit: number) {
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let left = limit;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return { text: text + decoder.decode(), partial: false };
    if (value.length > left) {
      text += decoder.decode(value.subarray(0, left), { stream: true });
      void reader.cancel();
      return { text, partial: true };
    }
    left -= value.length;
    text += decoder.decode(value, { stream: true });
  }
}

function TextFile({ file }: { file: SubmittedFile }) {
  const notebook = previewKind(file.name) === "notebook";
  const [read, setRead] = useState<{ text: string; partial: boolean } | null>(null);
  const [failed, setFailed] = useState(false);
  const url = viewUrl(file);

  useEffect(() => {
    const abort = new AbortController();
    (async () => {
      try {
        const response = await fetch(url, { signal: abort.signal, cache: "no-store" });
        if (!response.ok) throw new Error(String(response.status));
        // Cut JSON cannot be read, so a notebook is read whole (10 MB at most).
        setRead(notebook ? { text: await response.text(), partial: false } : await readStart(response, MAX_TEXT_BYTES));
      } catch {
        if (!abort.signal.aborted) setFailed(true);
      }
    })();
    return () => abort.abort();
  }, [url, notebook]);

  if (failed) return <Failed />;
  if (!read) return <p className="m-auto p-4 text-muted-foreground">{AR.preview.loading}</p>;
  if (notebook) return <Notebook json={read.text} />;
  if (extensionName(file.name) === "csv") return <Table text={read.text} cut={read.partial} />;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 p-2 sm:p-4">
      {read.partial && <Partial />}
      <CopyMessage label={AR.preview.copy} text={read.text} />
      <pre
        data-testid="view-code"
        data-scrollbox=""
        tabIndex={0}
        dir="ltr"
        className="min-h-0 flex-1 overflow-auto rounded-[10px] bg-muted p-3 text-left font-mono text-sm"
      >
        {read.text}
      </pre>
    </div>
  );
}

function Partial() {
  return (
    <p data-testid="view-partial" role="status" className="rounded-[10px] bg-warning-surface p-2 text-sm text-warning">
      {AR.preview.partial}
    </p>
  );
}

function Table({ text, cut }: { text: string; cut: boolean }) {
  const { rows, partial } = parseCsv(text, MAX_CSV_ROWS);
  // The last row of a cut file is only part of a row.
  const whole = cut && !partial ? rows.slice(0, -1) : rows;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 p-2 sm:p-4">
      {(cut || partial) && <Partial />}
      <div data-scrollbox="" tabIndex={0} dir="ltr" className="min-h-0 flex-1 overflow-auto">
        <table data-testid="view-table" className="border-collapse text-sm">
          <tbody>
            {whole.map((row, i) => (
              <tr key={i} className={i === 0 ? "bg-muted font-semibold" : undefined}>
                {row.map((cell, j) => (
                  <td key={j} dir="auto" className="border px-2 py-1 whitespace-pre">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const BOX = "max-h-96 max-w-full overflow-auto rounded-[10px] p-3 text-left font-mono text-sm";

function Output({ output }: { output: NotebookOutput }) {
  return (
    <div data-testid="notebook-output">
      {output.type === "text" ? (
        <pre data-scrollbox="" tabIndex={0} dir="ltr" className={cn(BOX, "border")}>
          {output.text}
        </pre>
      ) : output.type === "image" ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={output.src} alt="" className="h-auto max-w-full" />
      ) : (
        <p className="text-sm text-muted-foreground">{AR.preview.hiddenOutput}</p>
      )}
    </div>
  );
}

function Notebook({ json }: { json: string }) {
  const [book] = useState(() => readNotebook(json));
  if (!book) return <Failed />;
  return (
    <div data-testid="view-notebook" className="min-h-0 flex-1 space-y-4 overflow-y-auto p-2 sm:p-4">
      {book.partial && <Partial />}
      {book.cells.map((cell, i) =>
        cell.type === "markdown" ? (
          cell.source.length > MAX_MARKDOWN ? (
            <pre key={i} dir="auto" className="text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">
              {cell.source}
            </pre>
          ) : (
            <Markdown key={i} source={cell.source} images={false} />
          )
        ) : (
          <div key={i} className="space-y-2">
            {cell.source && (
              <>
                <pre data-scrollbox="" tabIndex={0} dir="ltr" className={cn(BOX, "bg-muted")}>
                  {cell.source}
                </pre>
                <CopyMessage label={AR.preview.copy} text={cell.source} />
              </>
            )}
            {cell.outputs.map((output, j) => (
              <Output key={j} output={output} />
            ))}
          </div>
        ),
      )}
    </div>
  );
}
