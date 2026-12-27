"use client";

import { OutlineLink } from "@/components/outline-link";
import { textDirection } from "@/lib/direction";
import { useEffect, useState, useTransition } from "react";
import { KindBadge } from "@/components/kind-badge";
import { MoreButton, MorePanel } from "@/components/row-more";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { deleteMaterial, moveMaterial, saveMaterial } from "@/lib/actions/materials";
import type { ErrorCode } from "@/lib/errors";
import {
  checkCourseFile,
  COURSE_FILE_ACCEPT,
  isLargeFile,
  storagePath,
  storedMimeType,
  viewerKind,
} from "@/lib/files";
import { AR } from "@/lib/strings.ar";
import { createClient } from "@/lib/supabase/client";
import { uploadWithProgress } from "@/lib/upload";

type Visibility = "always" | "after_session" | "admin_only";

export type MaterialItem = {
  id: string;
  title: string;
  position: number;
  visibility: Visibility;
  url: string | null;
  storagePath: string | null;
  fileName: string | null;
  mimeType: string | null;
  size: number | null;
};

const VISIBILITIES: Visibility[] = ["always", "after_session", "admin_only"];

/** What is already saved, in the shape saveMaterial expects. */
function sourceOf(material: MaterialItem) {
  return material.url !== null
    ? { kind: "link" as const, url: material.url }
    : {
        kind: "file" as const,
        path: material.storagePath!,
        name: material.fileName!,
        mimeType: material.mimeType ?? "application/octet-stream",
      };
}

/**
 * Uploads the file, then saves the row. A refused save leaves no object behind.
 * If the save call itself is lost, its outcome is unknown, so nothing is removed.
 */
async function uploadAndSave(
  courseId: string,
  file: File,
  row: { id?: string; lessonId: string; title: string; position: number; visibility: Visibility },
  onProgress: (percent: number) => void
): Promise<ErrorCode | null> {
  const path = storagePath(`${courseId}/${row.lessonId}`, file.name);
  const mimeType = storedMimeType(file.type);
  if (!(await uploadWithProgress("materials", path, file, mimeType, onProgress))) {
    return "unexpected";
  }
  const result = await saveMaterial({
    ...row,
    source: { kind: "file", path, name: file.name, mimeType },
  });
  if (result.ok) return null;
  await createClient().storage.from("materials").remove([path]);
  return result.error;
}

function ErrorAlert({ error }: { error: ErrorCode | null }) {
  if (!error) return null;
  return (
    <Alert variant="destructive">
      <AlertDescription>{AR.errors[error]}</AlertDescription>
    </Alert>
  );
}

function Progress({ percent }: { percent: number }) {
  return (
    <div className="flex items-center gap-2">
      <div
        role="progressbar"
        aria-label={AR.materials.uploading}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-2 flex-1 overflow-hidden rounded-full bg-border"
      >
        <div className="h-full bg-primary" style={{ width: `${percent}%` }} />
      </div>
      <span dir="ltr" className="text-sm tabular-nums">
        {percent}%
      </span>
    </div>
  );
}

function VisibilitySelect({
  id,
  value,
  onChange,
  disabled,
  compact = false,
}: {
  id: string;
  value: Visibility;
  onChange: (value: Visibility) => void;
  disabled: boolean;
  /** In a file's row: the label is for screen readers only. */
  compact?: boolean;
}) {
  return (
    <div className={compact ? "shrink-0" : "flex flex-wrap items-center gap-2"}>
      <Label htmlFor={id} className={compact ? "sr-only" : undefined}>
        {AR.materials.visibilityLabel}
      </Label>
      <select
        id={id}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value as Visibility)}
        className={`rounded-[10px] border-2 border-input bg-background ${compact ? "w-28 px-1 sm:w-auto sm:px-2" : "max-w-full px-2"}`}
      >
        {VISIBILITIES.map((option) => (
          <option key={option} value={option}>
            {AR.materials.visibility[option]}
          </option>
        ))}
      </select>
    </div>
  );
}

function AddForm({
  courseId,
  lessonId,
  kind,
  position,
  onDone,
}: {
  courseId: string;
  lessonId: string;
  kind: "file" | "link";
  position: number;
  onDone: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [visibility, setVisibility] = useState<Visibility>("always");
  const [error, setError] = useState<ErrorCode | null>(null);
  const [percent, setPercent] = useState<number | null>(null);
  const [isPending, startTransition] = useTransition();
  const fileError = file ? checkCourseFile(file) : null;
  const id = `add-${kind}-${lessonId}`;

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    if (!title.trim() || (kind === "file" && (!file || fileError))) {
      setError("invalid_input");
      return;
    }
    // Outside the transition, or the bar would not show until the upload ends.
    if (kind === "file") setPercent(0);
    startTransition(async () => {
      const row = { lessonId, title, position, visibility };
      try {
        let failure: ErrorCode | null;
        if (kind === "file") {
          failure = await uploadAndSave(courseId, file!, row, setPercent);
        } else {
          const result = await saveMaterial({ ...row, source: { kind: "link", url } });
          failure = result.ok ? null : result.error;
        }
        if (failure) setError(failure);
        else onDone();
      } catch {
        setError("unexpected");
      } finally {
        setPercent(null);
      }
    });
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-3 rounded-xl border bg-background p-3">
      <ErrorAlert error={fileError ?? error} />
      {kind === "file" ? (
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-file`}>{AR.materials.fileLabel}</Label>
          <Input
            id={`${id}-file`}
            type="file"
            accept={COURSE_FILE_ACCEPT}
            disabled={isPending}
            onChange={(e) => {
              const chosen = e.target.files?.[0] ?? null;
              setFile(chosen);
              setError(null);
              if (chosen) setTitle((t) => t || chosen.name.replace(/\.[^.]+$/, ""));
            }}
          />
          {file && !fileError && isLargeFile(file.size) && (
            <p className="text-sm text-warning">{AR.materials.largeFile}</p>
          )}
        </div>
      ) : (
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-url`}>{AR.materials.urlLabel}</Label>
          <Input
            id={`${id}-url`}
            type="url"
            dir="ltr"
            className="text-left"
            value={url}
            disabled={isPending}
            onChange={(e) => setUrl(e.target.value)}
          />
        </div>
      )}
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-title`}>{AR.materials.titleLabel}</Label>
        <Input
          id={`${id}-title`}
          dir="auto"
          value={title}
          disabled={isPending}
          onChange={(e) => setTitle(e.target.value)}
        />
      </div>
      <VisibilitySelect
        id={`${id}-visibility`}
        value={visibility}
        onChange={setVisibility}
        disabled={isPending}
      />
      {percent !== null && <Progress percent={percent} />}
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={isPending || Boolean(fileError)}>
          {kind === "link"
            ? AR.materials.saveLink
            : isPending
              ? AR.materials.uploading
              : AR.materials.upload}
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={isPending} onClick={onDone}>
          {AR.admin.cancel}
        </Button>
      </div>
    </form>
  );
}

function MaterialRow({
  courseId,
  lessonId,
  material,
  isFirst,
  isLast,
}: {
  courseId: string;
  lessonId: string;
  material: MaterialItem;
  isFirst: boolean;
  isLast: boolean;
}) {
  const [mode, setMode] = useState<"view" | "rename" | "replace" | "delete">("view");
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(material.title);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [percent, setPercent] = useState<number | null>(null);
  const [isPending, startTransition] = useTransition();
  const fileError = file ? checkCourseFile(file) : null;
  const fileUrl = `/files/material/${material.id}`;
  const canView = viewerKind(material.fileName, material.mimeType) !== null;

  useEffect(() => {
    return () => {
      setMode("view");
      setFile(null);
      setError(null);
    };
  }, []);

  const base = {
    id: material.id,
    lessonId,
    title: material.title,
    position: material.position,
    visibility: material.visibility,
  };

  function run(action: () => Promise<ErrorCode | null>) {
    setError(null);
    startTransition(async () => {
      try {
        const failure = await action();
        if (failure) setError(failure);
        else {
          setMode("view");
          setFile(null);
        }
      } catch {
        setError("unexpected");
      } finally {
        setPercent(null);
      }
    });
  }

  const save = (changes: Partial<{ title: string; visibility: Visibility }>) =>
    run(async () => {
      const result = await saveMaterial({ ...base, ...changes, source: sourceOf(material) });
      return result.ok ? null : result.error;
    });

  const move = (direction: "up" | "down") =>
    run(async () => {
      const result = await moveMaterial(material.id, direction);
      return result.ok ? null : result.error;
    });

  const panel = `more-${material.id}`;

  return (
    <li data-testid="material-row" className="min-w-0 border-t border-input py-2">
      <ErrorAlert error={fileError ?? error} />

      {/* One line, but on a phone the title has a line of its own. */}
      <div className="flex min-w-0 flex-wrap items-center gap-2 py-1 sm:flex-nowrap">
        <KindBadge fileName={material.url !== null ? null : material.fileName} />
        <p
          dir={textDirection(material.title)}
          className="min-w-0 flex-1 basis-[calc(100%-4rem)] text-right font-semibold text-foreground [overflow-wrap:anywhere] sm:basis-0"
        >
          {material.title}
        </p>
        <VisibilitySelect
          compact
          id={`visibility-${material.id}`}
          value={material.visibility}
          disabled={isPending}
          onChange={(visibility) => save({ visibility })}
        />
        <MoreButton open={open} onToggle={() => setOpen(!open)} title={material.title} panelId={panel} />
      </div>

      {/* Outside the panel: an upload is seen even when the row is closed. */}
      {percent !== null && <Progress percent={percent} />}

      <MorePanel id={panel} open={open}>
        <p dir="ltr" className="truncate text-right text-sm text-muted-foreground">
          {material.fileName ?? material.url}
        </p>
        {material.size !== null && isLargeFile(material.size) && (
          <p className="text-sm text-warning">{AR.materials.largeFile}</p>
        )}

        {mode === "rename" && (
          <div className="flex flex-wrap items-center gap-2">
            <Input
              aria-label={AR.materials.titleLabel}
              dir="auto"
              value={title}
              disabled={isPending}
              onChange={(e) => setTitle(e.target.value)}
              className="min-w-0 flex-1 bg-background"
            />
            <Button type="button" size="sm" disabled={isPending} onClick={() => save({ title })}>
              {AR.materials.saveTitle}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setMode("view")}>
              {AR.admin.cancel}
            </Button>
          </div>
        )}

      {mode === "replace" && (
        <div className="space-y-2">
          <Label htmlFor={`replace-${material.id}`}>{AR.materials.newFileLabel}</Label>
          <Input
            id={`replace-${material.id}`}
            type="file"
            accept={COURSE_FILE_ACCEPT}
            disabled={isPending}
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          {file && !fileError && isLargeFile(file.size) && (
            <p className="text-sm text-warning">{AR.materials.largeFile}</p>
          )}
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              disabled={isPending || !file || Boolean(fileError)}
              onClick={() => {
                setPercent(0);
                run(() => uploadAndSave(courseId, file!, base, setPercent));
              }}
            >
              {AR.materials.uploadReplacement}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={isPending}
              onClick={() => {
                setMode("view");
                setFile(null);
              }}
            >
              {AR.admin.cancel}
            </Button>
          </div>
        </div>
      )}

      {mode === "delete" ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm text-destructive">{AR.materials.removeConfirmText}</p>
          <Button
            type="button"
            size="sm"
            variant="destructive"
            disabled={isPending}
            onClick={() =>
              run(async () => {
                const result = await deleteMaterial(material.id);
                return result.ok ? null : result.error;
              })
            }
          >
            {AR.materials.removeConfirm}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setMode("view")}>
            {AR.admin.cancel}
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-1.5">
          {material.url !== null ? (
            <OutlineLink href={material.url} target="_blank" rel="noopener noreferrer">
              {AR.materials.openLink}
            </OutlineLink>
          ) : (
            <>
              {canView && (
                <OutlineLink href={`/view/${material.id}`}>
                  {AR.materials.view}
                </OutlineLink>
              )}
              <OutlineLink href={fileUrl}>
                {AR.materials.download}
              </OutlineLink>
              <Button type="button" size="sm" variant="ghost" onClick={() => setMode("replace")}>
                {AR.materials.replace}
              </Button>
            </>
          )}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              setTitle(material.title);
              setMode("rename");
            }}
          >
            {AR.materials.editTitle}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-label={AR.materials.moveUp}
            disabled={isPending || isFirst}
            onClick={() => move("up")}
          >
            ↑
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-label={AR.materials.moveDown}
            disabled={isPending || isLast}
            onClick={() => move("down")}
          >
            ↓
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setMode("delete")}>
            {AR.materials.remove}
          </Button>
        </div>
      )}
      </MorePanel>
    </li>
  );
}

export function LessonMaterials({
  courseId,
  lessonId,
  materials,
  loadError,
}: {
  courseId: string;
  lessonId: string;
  materials: MaterialItem[];
  loadError: boolean;
}) {
  const [adding, setAdding] = useState<"file" | "link" | null>(null);

  useEffect(() => {
    return () => setAdding(null);
  }, []);

  const nextPosition = materials.reduce((max, m) => Math.max(max, m.position), 0) + 1;

  return (
    <section data-testid="lesson-materials" className="min-w-0 space-y-2">
      <h3 className="font-bold">{AR.materials.heading}</h3>
      {loadError ? (
        <Alert variant="destructive">
          <AlertDescription>{AR.materials.loadError}</AlertDescription>
        </Alert>
      ) : (
        <>
          {materials.length === 0 ? (
            <p>{AR.materials.empty}</p>
          ) : (
            <ul>
              {materials.map((material, index) => (
                <MaterialRow
                  key={material.id}
                  courseId={courseId}
                  lessonId={lessonId}
                  material={material}
                  isFirst={index === 0}
                  isLast={index === materials.length - 1}
                />
              ))}
            </ul>
          )}
          {adding ? (
            <AddForm
              key={adding}
              courseId={courseId}
              lessonId={lessonId}
              kind={adding}
              position={nextPosition}
              onDone={() => setAdding(null)}
            />
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="outline" onClick={() => setAdding("file")}>
                {AR.materials.addFile}
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => setAdding("link")}>
                {AR.materials.addLink}
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
