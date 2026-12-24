import { afterEach, describe, expect, it, vi } from "vitest";
import { clearDraft, draftKey, readDraft, writeDraft } from "../../lib/draft";

afterEach(() => vi.unstubAllGlobals());

describe("answer draft", () => {
  it("has a separate key for each student and each activity", () => {
    expect(draftKey("u1", "a1")).toBe("draft:u1:a1");
    expect(draftKey("u2", "a1")).not.toBe(draftKey("u1", "a1"));
  });

  it("saves, reads and clears", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    });
    writeDraft("k", "");
    expect(readDraft("k")).toBe("");
    writeDraft("k", "نص");
    expect(readDraft("k")).toBe("نص");
    clearDraft("k");
    expect(readDraft("k")).toBeNull();
  });

  it("stays quiet when browser storage throws", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => { throw new Error("blocked"); },
      setItem: () => { throw new Error("full"); },
      removeItem: () => { throw new Error("blocked"); },
    });
    expect(readDraft("k")).toBeNull();
    expect(() => writeDraft("k", "x")).not.toThrow();
    expect(() => clearDraft("k")).not.toThrow();
  });
});
