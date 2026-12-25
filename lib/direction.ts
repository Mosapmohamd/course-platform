// dir="auto" looks only at the first strong letter, so an Arabic sentence that
// starts with an English word comes out left to right. These decide by whether
// there is any Arabic at all.

export type Direction = "rtl" | "ltr" | undefined;

const ARABIC_LETTER = /(?=\p{Script=Arabic})\p{L}/u;
const LATIN_LETTER = /\p{Script=Latin}/u;

/** undefined means: inherit from the surrounding block. */
export function textDirection(text: string): Direction {
  if (ARABIC_LETTER.test(text)) return "rtl";
  if (LATIN_LETTER.test(text)) return "ltr";
  return undefined;
}

type TreeNode = { type: string; tagName?: string; value?: string; children?: unknown[] };

/** The text of a parsed Markdown block, leaving code out. */
export function proseText(node: unknown): string {
  const { type, tagName, value, children } = (node ?? {}) as TreeNode;
  if (type === "text") return value ?? "";
  if (tagName === "code") return "";
  return (children ?? []).map(proseText).join("");
}
