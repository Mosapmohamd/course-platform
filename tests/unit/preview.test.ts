import { describe, expect, it } from "vitest";
import { parseCsv, previewKind } from "../../lib/preview";

describe("previewKind", () => {
  it.each([
    ["image", "jpg jpeg png webp gif"],
    ["video", "mp4 webm mov m4v"],
    ["audio", "mp3 m4a wav ogg"],
    ["pdf", "pdf"],
    ["notebook", "ipynb"],
    ["text", "py txt md csv json js ts sql yaml yml log html htm svg xml"],
    ["other", "zip docx xlsx heic exe"],
  ])("%s: %s", (kind, extensions) => {
    for (const extension of extensions.split(" ")) {
      expect(previewKind(`حل.${extension}`), extension).toBe(kind);
      expect(previewKind(`SOLVED.${extension.toUpperCase()}`), extension).toBe(kind);
    }
  });

  it("is 'other' with no extension, and goes by the last one", () => {
    for (const name of ["Makefile", "png", "notes.", "", "a.png.zip"]) {
      expect(previewKind(name), name).toBe("other");
    }
    expect(previewKind("a.zip.png")).toBe("image");
  });
});

describe("parseCsv", () => {
  it("reads quotes, commas and line breaks inside a field", () => {
    expect(parseCsv('a,b\r\n"x, y","say ""hi"""\n"two\nlines",\n', 200)).toEqual({
      rows: [["a", "b"], ["x, y", 'say "hi"'], ["two\nlines", ""]],
      partial: false,
    });
  });

  it("stops at the row limit and says so", () => {
    const text = Array.from({ length: 300 }, (_, i) => `${i},x`).join("\n");
    const read = parseCsv(text, 200);
    expect(read.rows).toHaveLength(200);
    expect(read.partial).toBe(true);
    expect(parseCsv("a\nb\n", 2)).toEqual({ rows: [["a"], ["b"]], partial: false });
  });

  it("caps a row with a huge number of columns", () => {
    const read = parseCsv(",".repeat(100_000), 200);
    expect(read.rows[0]).toHaveLength(100);
    expect(read.partial).toBe(true);
  });
});
