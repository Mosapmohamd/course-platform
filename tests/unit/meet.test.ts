import { describe, expect, it } from "vitest";
import { isValidMeetUrl } from "../../lib/meet";

describe("isValidMeetUrl", () => {
  it("accepts valid https meet.google.com links with a non-empty path", () => {
    expect(isValidMeetUrl("https://meet.google.com/abc-defg-hij")).toBe(true);
    expect(isValidMeetUrl("  https://meet.google.com/abc-defg-hij  ")).toBe(true);
    expect(isValidMeetUrl("https://meet.google.com/lookup/abcd1234")).toBe(true);
  });

  it("rejects non-https, wrong host, port, empty path, or malformed URLs", () => {
    expect(isValidMeetUrl("http://meet.google.com/abc-defg-hij")).toBe(false);
    expect(isValidMeetUrl("https://meet.google.com/")).toBe(false);
    expect(isValidMeetUrl("https://meet.google.com///")).toBe(false);
    expect(isValidMeetUrl("https://meet.google.com")).toBe(false);
    expect(isValidMeetUrl("https://meet.google.com:8443/abc-defg-hij")).toBe(false);
    expect(isValidMeetUrl("https://meet.google.com.evil.com/abc-defg-hij")).toBe(false);
    expect(isValidMeetUrl("https://evil.com/meet.google.com/abc")).toBe(false);
    expect(isValidMeetUrl("https://user@meet.google.com/abc-defg-hij")).toBe(false);
    expect(isValidMeetUrl("not a url")).toBe(false);
    expect(isValidMeetUrl("")).toBe(false);
  });
});
