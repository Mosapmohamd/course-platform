/** A file's extension at a glance. Decoration: the name beside it says the same. */
export function KindBadge({ fileName }: { fileName: string | null }) {
  const extension = fileName?.includes(".") ? fileName.split(".").pop()!.slice(0, 5) : null;
  return (
    <span
      aria-hidden="true"
      dir="ltr"
      className="inline-flex h-8 min-w-9 shrink-0 sm:min-w-11 items-center justify-center rounded-lg bg-background px-1.5 text-xs font-bold text-primary uppercase ring-1 ring-border"
    >
      {fileName === null ? "URL" : (extension ?? "FILE")}
    </span>
  );
}
