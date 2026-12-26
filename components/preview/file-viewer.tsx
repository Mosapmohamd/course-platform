"use client";

import { Download, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { FileContent } from "@/components/preview/file-content";
import { downloadUrl, type SubmittedFile } from "@/components/preview/submitted-files";
import { Button, buttonVariants } from "@/components/ui/button";
import { previewKind } from "@/lib/preview";
import { AR } from "@/lib/strings.ar";
import { cn } from "@/lib/utils";

// Where the arrow keys already have a job.
const OWN_ARROWS = "video, audio, input, textarea, select, [data-scrollbox]";

export function FileViewer({
  studentName,
  files,
  file,
  onChange,
  onClose,
}: {
  studentName: string;
  files: SubmittedFile[];
  file: SubmittedFile;
  onChange: (file: SubmittedFile) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const index = files.findIndex((other) => other.id === file.id);
  const previous = files[index - 1];
  const next = files[index + 1];

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    closeButton.current?.focus();
    return () => element.close();
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      if (event.target instanceof Element && event.target.closest(OWN_ARROWS)) return;
      // Right to left, like the decks: the left arrow goes forward.
      const to = event.key === "ArrowLeft" ? next : event.key === "ArrowRight" ? previous : undefined;
      if (!to) return;
      event.preventDefault();
      onChange(to);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [previous, next, onChange]);

  return (
    <dialog
      ref={dialog}
      aria-label={file.name}
      // Also fired late, after a close that was followed by reopening.
      onClose={() => {
        if (!dialog.current?.open) onClose();
      }}
      className="m-auto h-dvh max-h-none w-full max-w-none flex-col overflow-hidden bg-background text-foreground backdrop:bg-foreground/70 open:flex sm:h-[92dvh] sm:w-[min(72rem,94vw)] sm:rounded-2xl"
    >
      <header className="flex flex-wrap items-center gap-2 border-b p-2 sm:px-4">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-semibold">
            <bdi>{file.name}</bdi>
          </h2>
          <p className="truncate text-sm text-muted-foreground">
            <bdi>{studentName}</bdi>
          </p>
        </div>
        {/* On a phone these take a row of their own, under the name and the close button. */}
        {files.length > 1 && (
          <div className="order-last flex w-full justify-center gap-2 sm:order-none sm:w-auto">
            <Button type="button" size="sm" variant="outline" disabled={!previous} onClick={() => onChange(previous)}>
              {AR.preview.previous}
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={!next} onClick={() => onChange(next)}>
              {AR.preview.next}
            </Button>
          </div>
        )}
        {/* A file that cannot be shown has its download button in the middle. */}
        {previewKind(file.name) !== "other" && (
          <a
            href={downloadUrl(file)}
            aria-label={`${AR.preview.download} ${file.name}`}
            className={cn(buttonVariants({ variant: "ghost", size: "icon" }))}
          >
            <Download aria-hidden="true" />
          </a>
        )}
        {/* Closed before it is removed: nothing outside an open modal can take the focus back. */}
        <Button
          ref={closeButton}
          type="button"
          size="icon"
          variant="ghost"
          aria-label={AR.preview.close}
          onClick={() => dialog.current?.close()}
        >
          <X aria-hidden="true" />
        </Button>
      </header>
      <div data-testid="view-body" className="flex min-h-0 flex-1 flex-col">
        <FileContent key={file.id} file={file} />
      </div>
    </dialog>
  );
}
