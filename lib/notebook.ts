import { MAX_CELLS, MAX_TEXT_BYTES } from "./preview";

export type NotebookOutput =
  | { type: "text"; text: string }
  | { type: "image"; src: string }
  /** HTML, widgets and anything else that is not safe or not possible to show. */
  | { type: "hidden" };

export type NotebookCell =
  | { type: "markdown"; source: string }
  | { type: "code"; source: string; outputs: NotebookOutput[] };

const MAX_OUTPUTS = 50;
const COLOUR_CODES = /\u001b\[[0-9;?]*[ -/]*[@-~]/g;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
const DIV_LINE = /^\s*(<div(\s[^<>]*)?>|<\/div\s*>)\s*$/i;
const FENCE = /^\s*(`{3,}|~{3,})/;

/** Notebooks wrap Arabic text in a div; as markdown the two tags would show as text. */
function withoutDivLines(source: string): string {
  let fence = "";
  return source
    .split("\n")
    .filter((line) => {
      const mark = line.match(FENCE)?.[1];
      if (mark && !fence) fence = mark;
      else if (mark?.startsWith(fence)) fence = "";
      else if (!fence) return !DIV_LINE.test(line);
      return true;
    })
    .join("\n");
}

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** A notebook keeps text either as one string or as a list of lines. */
function joined(value: unknown): string {
  if (typeof value === "string") return value;
  if (!Array.isArray(value)) return "";
  return value.filter((line) => typeof line === "string").join("");
}

function picture(type: "png" | "jpeg", value: unknown): NotebookOutput | null {
  const data = joined(value).replace(/\s/g, "");
  return BASE64.test(data) ? { type: "image", src: `data:image/${type};base64,${data}` } : null;
}

/**
 * The parts of a v3 or v4 notebook that are safe to show, or null if the text is
 * not a notebook. At most 200 cells and 1 MB of text; `partial` says if it was cut.
 */
export function readNotebook(json: string): { cells: NotebookCell[]; partial: boolean } | null {
  let file: unknown;
  try {
    file = JSON.parse(json);
  } catch {
    return null;
  }
  if (!isObject(file)) return null;

  // v3 keeps its cells inside worksheets.
  const raw = Array.isArray(file.cells)
    ? file.cells
    : Array.isArray(file.worksheets)
      ? file.worksheets.flatMap((sheet) => (isObject(sheet) && Array.isArray(sheet.cells) ? sheet.cells : []))
      : null;
  if (!raw) return null;

  let budget = MAX_TEXT_BYTES;
  let partial = false;
  const take = (text: string) => {
    if (text.length > budget) partial = true;
    const shown = text.slice(0, budget);
    budget -= shown.length;
    return shown;
  };
  const plain = (value: unknown): NotebookOutput => ({
    type: "text",
    text: take(joined(value).replace(COLOUR_CODES, "")),
  });

  function readOutput(output: unknown): NotebookOutput[] {
    if (!isObject(output)) return [];
    const kind = output.output_type;
    if (kind === "stream") return [plain(output.text)];
    if (kind === "error" || kind === "pyerr") {
      const trace = Array.isArray(output.traceback)
        ? output.traceback.filter((line) => typeof line === "string").join("\n")
        : "";
      return [plain(trace || `${joined(output.ename)}: ${joined(output.evalue)}`)];
    }
    // v4 keys its results by media type, v3 by short names beside the rest.
    const data = isObject(output.data) ? output.data : output;
    const image = picture("png", data["image/png"] ?? data.png) ?? picture("jpeg", data["image/jpeg"] ?? data.jpeg);
    if (image) return [image];
    const text = data["text/plain"] ?? data.text;
    return [text === undefined ? { type: "hidden" } : plain(text)];
  }

  const cells: NotebookCell[] = [];
  for (const cell of raw) {
    if (!isObject(cell)) continue;
    if (cells.length === MAX_CELLS) {
      partial = true;
      break;
    }
    const source = joined(cell.source ?? cell.input);
    if (cell.cell_type === "markdown") cells.push({ type: "markdown", source: take(withoutDivLines(source)) });
    else if (cell.cell_type === "heading") {
      const level = typeof cell.level === "number" ? Math.min(6, Math.max(1, Math.trunc(cell.level) || 1)) : 1;
      cells.push({ type: "markdown", source: take(`${"#".repeat(level)} ${source}`) });
    } else {
      const outputs = cell.cell_type === "code" && Array.isArray(cell.outputs) ? cell.outputs : [];
      if (outputs.length > MAX_OUTPUTS) partial = true;
      cells.push({
        type: "code",
        source: take(source),
        outputs: outputs.slice(0, MAX_OUTPUTS).flatMap(readOutput),
      });
    }
  }
  return { cells, partial };
}
