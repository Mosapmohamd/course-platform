import { describe, expect, it } from "vitest";
import { readNotebook } from "../../lib/notebook";

const v4 = (cells: unknown[]) => JSON.stringify({ nbformat: 4, cells });
const code = (outputs: unknown, source: unknown = "x = 1") => ({ cell_type: "code", source, outputs });

describe("readNotebook", () => {
  it("reads a v4 file, with the source as a string or as a list", () => {
    const read = readNotebook(
      v4([
        { cell_type: "markdown", source: ["# Title\n", "text"] },
        { cell_type: "raw", source: "left as text" },
        code([{ output_type: "stream", text: ["a\n", "b\n"] }], ["print(1)\n", "print(2)"]),
      ]),
    );
    expect(read).toEqual({
      partial: false,
      cells: [
        { type: "markdown", source: "# Title\ntext" },
        { type: "code", source: "left as text", outputs: [] },
        { type: "code", source: "print(1)\nprint(2)", outputs: [{ type: "text", text: "a\nb\n" }] },
      ],
    });
  });

  it("reads a v3 file", () => {
    const read = readNotebook(
      JSON.stringify({
        nbformat: 3,
        worksheets: [
          {
            cells: [
              { cell_type: "heading", level: 2, source: "Part" },
              {
                cell_type: "code",
                input: ["1 + 1"],
                outputs: [
                  { output_type: "pyout", text: ["2"] },
                  { output_type: "pyerr", traceback: ["\u001b[0;31mNameError\u001b[0m: y"] },
                  { output_type: "display_data", png: "aGVsbG8=" },
                ],
              },
            ],
          },
        ],
      }),
    );
    expect(read?.cells).toEqual([
      { type: "markdown", source: "## Part" },
      {
        type: "code",
        source: "1 + 1",
        outputs: [
          { type: "text", text: "2" },
          { type: "text", text: "NameError: y" },
          { type: "image", src: "data:image/png;base64,aGVsbG8=" },
        ],
      },
    ]);
  });

  it("shows only text, errors and png or jpeg pictures", () => {
    const [cell] = readNotebook(
      v4([
        code([
          { output_type: "execute_result", data: { "text/plain": ["3"], "text/html": "<b>3</b>" } },
          { output_type: "display_data", data: { "image/jpeg": "aGk=\n" } },
          { output_type: "display_data", data: { "text/html": "<script>x</script>" } },
          { output_type: "display_data", data: { "application/vnd.jupyter.widget-view+json": {} } },
          { output_type: "display_data", data: { "image/svg+xml": "<svg/>" } },
          { output_type: "display_data", data: { "image/png": '"><script>' } },
          { output_type: "error", ename: "E", evalue: "bad", traceback: ["\u001b[31mE\u001b[39m: bad"] },
        ]),
      ]),
    )!.cells;
    expect(cell).toMatchObject({
      outputs: [
        { type: "text", text: "3" },
        { type: "image", src: "data:image/jpeg;base64,aGk=" },
        { type: "hidden" },
        { type: "hidden" },
        { type: "hidden" },
        { type: "hidden" },
        { type: "text", text: "E: bad" },
      ],
    });
  });

  it("copes with missing or odd outputs and sources", () => {
    const read = readNotebook(v4([{ cell_type: "code" }, code("nope", 7), null, "text"]));
    expect(read?.cells).toEqual([
      { type: "code", source: "", outputs: [] },
      { type: "code", source: "", outputs: [] },
    ]);
  });

  it("returns null for broken JSON and for anything that is not a notebook", () => {
    for (const text of ["{not json", "", "[]", "null", '{"a":1}', '{"cells":3}']) {
      expect(readNotebook(text), text).toBeNull();
    }
  });

  it("keeps the first 200 cells", () => {
    const read = readNotebook(v4(Array.from({ length: 201 }, () => code([]))));
    expect(read?.cells).toHaveLength(200);
    expect(read?.partial).toBe(true);
  });

  it("keeps the first 1 MB of text", () => {
    const big = "a".repeat(700_000);
    const read = readNotebook(v4([code([{ output_type: "stream", text: big }], big), code([], "after")]))!;
    const shown = JSON.stringify(read.cells).length;
    expect(shown).toBeLessThan(1_049_000);
    expect(read.partial).toBe(true);
  });
});

describe("readNotebook: lines that hold only a div tag", () => {
  const source = (text: string) => {
    const read = readNotebook(v4([{ cell_type: "markdown", source: text }]));
    return read!.cells[0].source;
  };

  it("drops opening and closing div lines, so they do not show as text", () => {
    expect(source('<div dir="rtl">\n\n# عنوان\n  </div>  \n<DIV>\nنص\n</Div>')).toBe("\n# عنوان\nنص");
  });

  it("keeps a div that shares its line with text, other tags, and fenced code", () => {
    const kept = 'a <div> b\n<div>x</div>\n<span>\n```html\n<div class="a">\n</div>\n```\n~~~\n</div>\n~~~';
    expect(source(kept)).toBe(kept);
  });

  it("leaves a code cell as it is", () => {
    const read = readNotebook(v4([code([], "<div>\n</div>")]));
    expect(read!.cells[0].source).toBe("<div>\n</div>");
  });
});
