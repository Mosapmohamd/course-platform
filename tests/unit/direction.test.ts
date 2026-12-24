import { describe, expect, it } from "vitest";
import { proseText, textDirection } from "../../lib/direction";

const SENTENCE =
  "`reviews.csv` (30 review، عمودين `text` و `label`؛ الـ 1 إيجابي والـ 0 سلبي)، و `TextDataset` جاهزة.";

describe("textDirection", () => {
  it("is rtl when there is any Arabic letter, whatever comes first", () => {
    expect(textDirection(SENTENCE)).toBe("rtl");
    expect(textDirection("TextDataset جاهزة")).toBe("rtl");
    expect(textDirection("a long English sentence with one حرف")).toBe("rtl");
  });
  it("is ltr for Latin letters with no Arabic", () => {
    expect(textDirection("Load the data (30 rows).")).toBe("ltr");
    expect(textDirection("https://colab.research.google.com/x")).toBe("ltr");
  });
  it("inherits with neither", () => {
    for (const text of ["", "123 + 4 = 127", "؟ ، ؛ ١٢٣", "✅"]) {
      expect(textDirection(text)).toBeUndefined();
    }
  });
});

describe("proseText", () => {
  const text = (value: string) => ({ type: "text", value });
  const el = (tagName: string, ...children: object[]) => ({ type: "element", tagName, children });

  it("leaves inline code out", () => {
    const item = el("li", el("code", text("TextDataset")), text(" جاهزة"));
    expect(proseText(item)).toBe(" جاهزة");
  });
  it("gives no direction to a block that is only code", () => {
    const item = el("li", el("code", text("pip install torch")));
    expect(textDirection(proseText(item))).toBeUndefined();
  });
  it("reads nested formatting and links", () => {
    const paragraph = el("p", el("strong", text("Run")), text(" "), el("a", text("this")));
    expect(proseText(paragraph)).toBe("Run this");
  });
});
