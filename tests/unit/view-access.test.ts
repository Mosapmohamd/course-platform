import { describe, expect, it } from "vitest";
import { decideViewAccess } from "../../lib/view-access";

const pdf = { kind: "file", file_name: "a.pdf", mime_type: "application/pdf" };

describe("decideViewAccess", () => {
  it("allows a visible deck", () => {
    expect(decideViewAccess(pdf, null)).toBe("allow");
  });

  it("is not found for a hidden row, a link and a file that only downloads", () => {
    expect(decideViewAccess(null, null)).toBe("not_found");
    expect(decideViewAccess({ kind: "link", file_name: null, mime_type: null }, null)).toBe("not_found");
    expect(
      decideViewAccess({ kind: "file", file_name: "a.ipynb", mime_type: "application/octet-stream" }, null)
    ).toBe("not_found");
  });

  it("is an error, not a 404, when the query fails", () => {
    expect(decideViewAccess(null, { code: "57014" })).toBe("error");
  });
});
