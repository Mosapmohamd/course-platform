import { describe, expect, it, vi } from "vitest";
import { handleFileDownload } from "../../lib/file-download";

const ID = "0f8fad5b-d9cb-469f-a165-70867728950e";

function fakeClient(options: {
  signedIn?: boolean;
  row?: Record<string, unknown> | null;
  error?: { code: string } | null;
  signError?: { message: string; statusCode?: string } | null;
}) {
  const createSignedUrl = vi.fn(async () =>
    options.signError
      ? { data: null, error: options.signError }
      : { data: { signedUrl: "https://storage.test/signed" }, error: null }
  );
  const from = vi.fn(() => ({
    select: () => ({
      eq: () => ({
        maybeSingle: async () => ({
          data: options.row ?? null,
          error: options.error ?? null,
        }),
      }),
    }),
  }));
  const bucket = vi.fn(() => ({ createSignedUrl }));
  const client = {
    auth: {
      getClaims: async () => ({
        data: options.signedIn === false ? null : { claims: { sub: "u" } },
        error: null,
      }),
    },
    from,
    storage: { from: bucket },
  };
  return { client: client as never, createSignedUrl, bucket, from };
}

describe("handleFileDownload", () => {
  it("redirects to a 60 second signed download link with the original name", async () => {
    const fake = fakeClient({
      row: { storage_path: "c/l/x.pdf", file_name: "محاضرة 2.pdf" },
    });
    const res = await handleFileDownload(fake.client, "material", ID);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("https://storage.test/signed");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(fake.bucket).toHaveBeenCalledWith("materials");
    expect(fake.createSignedUrl).toHaveBeenCalledWith("c/l/x.pdf", 60, {
      download: "محاضرة 2.pdf",
    });
  });

  it("uses the submissions bucket for a submission file", async () => {
    const fake = fakeClient({ row: { storage_path: "a/b/x.py", name: "حل.py" } });
    await handleFileDownload(fake.client, "submission", ID);
    expect(fake.from).toHaveBeenCalledWith("submission_files");
    expect(fake.bucket).toHaveBeenCalledWith("submissions");
  });

  it("sends a signed out visitor to login with next", async () => {
    const res = await handleFileDownload(fakeClient({ signedIn: false }).client, "material", ID);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      `/login?next=${encodeURIComponent(`/files/material/${ID}`)}`
    );
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("answers 404 for a hidden row, a bad id and an unknown kind", async () => {
    for (const [kind, id] of [["material", ID], ["material", "abc"], ["other", ID]]) {
      const res = await handleFileDownload(fakeClient({ row: null }).client, kind, id);
      expect(res.status, `${kind} ${id}`).toBe(404);
      expect(res.headers.get("cache-control")).toBe("no-store");
    }
  });

  it("answers 5xx, not 404, when the database fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await handleFileDownload(
      fakeClient({ error: { code: "57014" } }).client,
      "material",
      ID
    );
    expect(res.status).toBe(500);
    vi.restoreAllMocks();
  });
});
