/** How a submitted file can be shown inside the page, going by its name alone. */
export type PreviewKind = "image" | "video" | "audio" | "pdf" | "notebook" | "text" | "other";

const KINDS: Record<Exclude<PreviewKind, "other">, string> = {
  image: "jpg jpeg png webp gif",
  video: "mp4 webm mov m4v",
  audio: "mp3 m4a wav ogg",
  pdf: "pdf",
  notebook: "ipynb",
  // HTML, SVG and XML are shown as their source, never rendered.
  text: "py txt md csv json js ts sql yaml yml log html htm svg xml",
};

const BY_EXTENSION = new Map(
  Object.entries(KINDS).flatMap(([kind, list]) =>
    list.split(" ").map((extension) => [extension, kind as PreviewKind] as const),
  ),
);

export function extensionName(fileName: string): string {
  return /\.([A-Za-z0-9]{1,10})$/.exec(fileName)?.[1].toLowerCase() ?? "";
}

export function previewKind(fileName: string): PreviewKind {
  return BY_EXTENSION.get(extensionName(fileName)) ?? "other";
}

/** Past these a big file would freeze the page, so it is shown in part. */
export const MAX_TEXT_BYTES = 1024 * 1024;
export const MAX_CELLS = 200;
export const MAX_CSV_ROWS = 200;
const MAX_CSV_COLUMNS = 100;

/** The first rows of a CSV file: quoted fields may hold commas, quotes and line breaks. */
export function parseCsv(text: string, maxRows: number): { rows: string[][]; partial: boolean } {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let partial = false;

  const endField = () => {
    if (row.length < MAX_CSV_COLUMNS) row.push(field);
    else partial = true;
    field = "";
  };
  const endRow = () => {
    endField();
    rows.push(row);
    row = [];
  };

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') field += text[++i];
      else quoted = false;
    } else if (c === '"' && field === "") quoted = true;
    else if (c === ",") endField();
    else if (c === "\n") {
      endRow();
      if (rows.length === maxRows) return { rows, partial: partial || i + 1 < text.length };
    } else if (c !== "\r" || text[i + 1] !== "\n") field += c;
  }
  if (field !== "" || row.length > 0) endRow();
  return { rows, partial };
}
