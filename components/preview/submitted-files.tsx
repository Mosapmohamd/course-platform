"use client";

import { Download } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { KindBadge } from "@/components/kind-badge";
import { FileViewer } from "@/components/preview/file-viewer";
import { Button, buttonVariants } from "@/components/ui/button";
import { previewKind } from "@/lib/preview";
import { AR } from "@/lib/strings.ar";
import { cn } from "@/lib/utils";

export type SubmittedFile = { id: string; name: string; size?: number | null };

export const downloadUrl = (file: SubmittedFile) => `/files/submission/${file.id}`;
export const viewUrl = (file: SubmittedFile) => `${downloadUrl(file)}?view=1`;

/**
 * One answer's files: pictures as thumbnails, the rest as rows, and the view
 * over the page. Nothing is asked for while the list sits in a closed row.
 */
export function SubmittedFiles({
  files,
  studentName,
  action,
}: {
  files: SubmittedFile[];
  studentName: string;
  /** Something more to do with a file, shown at the end of its row. */
  action?: (file: SubmittedFile) => ReactNode;
}) {
  const list = useRef<HTMLUListElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [shown, setShown] = useState(false);
  // Kept as it was opened, so a refresh of the list leaves the view alone.
  const [open, setOpen] = useState<{ file: SubmittedFile; files: SubmittedFile[] } | null>(null);
  const [broken, setBroken] = useState<string[]>([]);

  useEffect(() => {
    const row = list.current?.closest("details");
    const look = () => setShown(!row || row.open);
    look();
    row?.addEventListener("toggle", look);
    return () => {
      row?.removeEventListener("toggle", look);
      // A page left by a link stays mounted: it must not keep a modal open.
      setOpen(null);
    };
  }, []);

  function show(file: SubmittedFile, button: HTMLElement) {
    opener.current = button;
    setOpen({ file, files });
  }

  return (
    <>
      <ul ref={list} className="flex flex-wrap items-start gap-2 empty:hidden">
        {files.map((file) => {
          const thumbnail = previewKind(file.name) === "image" && !broken.includes(file.id);
          return thumbnail ? (
            <li key={file.id} className="flex max-w-full flex-col items-center gap-1">
              <button
                type="button"
                aria-label={`${AR.preview.view} ${file.name}`}
                onClick={(event) => show(file, event.currentTarget)}
                className="flex h-24 min-w-24 max-w-full items-center justify-center overflow-hidden rounded-[10px] border bg-muted"
              >
                {shown && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={viewUrl(file)}
                    alt=""
                    onError={() => setBroken((ids) => [...ids, file.id])}
                    className="h-full w-auto max-w-full object-contain"
                  />
                )}
              </button>
              {action?.(file)}
            </li>
          ) : (
            <li key={file.id} className="flex w-full min-w-0 flex-wrap items-center gap-2">
              <KindBadge fileName={file.name} />
              {/* The buttons drop to a line of their own before the name is squeezed. */}
              <span className="min-w-0 flex-1 basis-24 text-sm [overflow-wrap:anywhere]">
                <bdi>{file.name}</bdi>
              </span>
              <div className="ms-auto flex items-center gap-1">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  aria-label={`${AR.preview.view} ${file.name}`}
                  onClick={(event) => show(file, event.currentTarget)}
                >
                  {AR.preview.view}
                </Button>
                <a
                  href={downloadUrl(file)}
                  aria-label={`${AR.preview.download} ${file.name}`}
                  className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}
                >
                  <Download aria-hidden="true" className="sm:hidden" />
                  <span className="hidden sm:inline">{AR.preview.download}</span>
                </a>
                {action?.(file)}
              </div>
            </li>
          );
        })}
      </ul>
      {open && (
        <FileViewer
          studentName={studentName}
          files={open.files}
          file={open.file}
          onChange={(file) => setOpen({ file, files: open.files })}
          onClose={() => {
            setOpen(null);
            opener.current?.focus();
          }}
        />
      )}
    </>
  );
}
