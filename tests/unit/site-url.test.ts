import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { getSiteUrl } from "../../lib/site-url";

describe("getSiteUrl", () => {
  it("returns trimmed SITE_URL without trailing slashes in any environment", () => {
    expect(
      getSiteUrl({
        SITE_URL: "  https://courses.example.com///  ",
        NODE_ENV: "production",
      })
    ).toBe("https://courses.example.com");

    expect(
      getSiteUrl({
        SITE_URL: "http://localhost:3000/",
        NODE_ENV: "development",
      })
    ).toBe("http://localhost:3000");
  });

  it("falls back to http://127.0.0.1:3000 outside production", () => {
    expect(getSiteUrl({ SITE_URL: "", NODE_ENV: "development" })).toBe(
      "http://127.0.0.1:3000"
    );
    expect(getSiteUrl({ SITE_URL: undefined, NODE_ENV: "test" })).toBe(
      "http://127.0.0.1:3000"
    );
  });

  it("returns null in production when SITE_URL is missing or blank", () => {
    expect(getSiteUrl({ SITE_URL: undefined, NODE_ENV: "production" })).toBeNull();
    expect(getSiteUrl({ SITE_URL: "   ", NODE_ENV: "production" })).toBeNull();
  });
});
