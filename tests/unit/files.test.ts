import { describe, expect, it } from "vitest";
import {
  checkCourseFile,
  isInsideFolder,
  isLargeFile,
  isWebUrl,
  storagePath,
  storedMimeType,
  viewerKind,
} from "../../lib/files";

const MB = 1024 * 1024;

describe("storagePath", () => {
  it("keeps the extension and drops the Arabic name", () => {
    expect(storagePath("a/b", "محاضرة 2.pdf")).toMatch(/^a\/b\/[0-9a-f-]{36}\.pdf$/);
  });

  it("uses bin when there is no usable extension", () => {
    expect(storagePath("a", "ملف")).toMatch(/^a\/[0-9a-f-]{36}\.bin$/);
    expect(storagePath("a", "x.ملف")).toMatch(/^a\/[0-9a-f-]{36}\.bin$/);
  });

  it("lowercases the extension", () => {
    expect(storagePath("a", "Deck.HTML")).toMatch(/\.html$/);
  });
});

describe("checkCourseFile", () => {
  it("accepts the course file types", () => {
    for (const name of [
      "n.ipynb", "d.csv", "r.md", "s.html", "p.pdf", "i.png", "i.JPG",
      "w.docx", "x.xlsx", "p.pptx",
    ]) {
      expect(checkCourseFile({ name, size: 10 }), name).toBeNull();
    }
  });

  it("refuses other types", () => {
    expect(checkCourseFile({ name: "run.exe", size: 10 })).toBe("bad_file_type");
    expect(checkCourseFile({ name: "noextension", size: 10 })).toBe("bad_file_type");
  });

  it("refuses a file over 50 MB and accepts exactly 50 MB", () => {
    expect(checkCourseFile({ name: "a.pdf", size: 50 * MB })).toBeNull();
    expect(checkCourseFile({ name: "a.pdf", size: 50 * MB + 1 })).toBe("file_too_large");
  });

  it("warns above 20 MB only", () => {
    expect(isLargeFile(20 * MB)).toBe(false);
    expect(isLargeFile(20 * MB + 1)).toBe(true);
  });
});

describe("storedMimeType", () => {
  it("stores application/octet-stream for an empty browser type", () => {
    expect(storedMimeType("")).toBe("application/octet-stream");
    expect(storedMimeType("text/csv")).toBe("text/csv");
  });
});

describe("viewerKind", () => {
  it("needs both the extension and the MIME type to agree", () => {
    expect(viewerKind("a.html", "text/html")).toBe("html");
    expect(viewerKind("a.htm", "application/octet-stream")).toBe("html");
    expect(viewerKind("a.pdf", "application/pdf")).toBe("pdf");
    expect(viewerKind("a.pdf", "application/octet-stream")).toBe("pdf");
    expect(viewerKind("a.pdf", "text/html")).toBeNull();
    expect(viewerKind("a.ipynb", "text/html")).toBeNull();
    expect(viewerKind("a.svg", "image/svg+xml")).toBeNull();
    expect(viewerKind(null, null)).toBeNull();
  });
});

describe("isInsideFolder", () => {
  const folder = "c/l";
  const file = "0f8fad5b-d9cb-469f-a165-70867728950e.pdf";

  it("accepts only a generated name directly inside the folder", () => {
    expect(isInsideFolder(`${folder}/${file}`, folder)).toBe(true);
    expect(isInsideFolder(`c/other/${file}`, folder)).toBe(false);
    expect(isInsideFolder(`${folder}/sub/${file}`, folder)).toBe(false);
    expect(isInsideFolder(`${folder}/../other/${file}`, folder)).toBe(false);
    expect(isInsideFolder(`${folder}/name.pdf`, folder)).toBe(false);
  });
});

describe("isWebUrl", () => {
  it("accepts http and https only", () => {
    expect(isWebUrl("https://colab.research.google.com/x")).toBe(true);
    expect(isWebUrl("http://example.com")).toBe(true);
    expect(isWebUrl("javascript:alert(1)")).toBe(false);
    expect(isWebUrl("data:text/html,x")).toBe(false);
    expect(isWebUrl("ftp://example.com")).toBe(false);
    expect(isWebUrl("example.com")).toBe(false);
  });
});
