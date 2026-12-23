import { describe, expect, it } from "vitest";
import {
  isPasswordTooLong,
  isSamePasswordError,
  mapCreateUserError,
  mapSignInError,
  mapVerifyOtpError,
} from "../../lib/auth-errors";
import { safeNextPath } from "../../lib/safe-next";

describe("safeNextPath", () => {
  it("allows safe internal paths", () => {
    expect(safeNextPath("/courses", "student")).toBe("/courses");
    expect(safeNextPath("/s/abc?x=1", "student")).toBe("/s/abc?x=1");
  });

  it("rejects protocol-relative, backslash, external URL, and newline paths", () => {
    expect(safeNextPath("//evil.example", "student")).toBe("/courses");
    expect(safeNextPath("/\\evil.example", "student")).toBe("/courses");
    expect(safeNextPath("https://evil.example", "student")).toBe("/courses");
    expect(safeNextPath("/courses\nfoo", "student")).toBe("/courses");
    expect(safeNextPath("//evil.example", "admin")).toBe("/admin");
  });
});

describe("auth error mapping", () => {
  it("maps rate limit errors (over_request_rate_limit and HTTP 429) to rate_limited", () => {
    expect(mapSignInError({ code: "over_request_rate_limit" })).toBe("rate_limited");
    expect(mapSignInError({ status: 429 })).toBe("rate_limited");
    expect(mapCreateUserError({ code: "over_request_rate_limit" })).toBe("rate_limited");
    expect(mapCreateUserError({ status: 429 })).toBe("rate_limited");
    expect(mapVerifyOtpError({ code: "over_request_rate_limit" })).toBe("rate_limited");
    expect(mapVerifyOtpError({ status: 429 })).toBe("rate_limited");
  });

  it("maps sign-in errors strictly: only invalid_credentials -> invalid_credentials", () => {
    expect(mapSignInError({ code: "invalid_credentials" })).toBe("invalid_credentials");
    expect(mapSignInError({ status: 500, message: "service unavailable" })).toBe("unexpected");
    expect(mapSignInError({ code: "unexpected_failure" })).toBe("unexpected");
  });

  it("maps verifyOtp errors strictly: only expired/invalid token -> link_used", () => {
    expect(mapVerifyOtpError({ code: "otp_expired" })).toBe("link_used");
    expect(mapVerifyOtpError({ message: "Token has expired or is invalid" })).toBe("link_used");
    expect(mapVerifyOtpError({ status: 503, message: "database down" })).toBe("unexpected");
  });

  it("maps createUser errors and same_password check", () => {
    expect(mapCreateUserError({ code: "email_exists" })).toBe("email_taken");
    expect(mapCreateUserError({ status: 500, message: "boom" })).toBe("unexpected");
    expect(isSamePasswordError({ code: "same_password" })).toBe(true);
    expect(isSamePasswordError({ code: "weak_password" })).toBe(false);
  });

  it("checks password length in UTF-8 bytes (max 72 bytes)", () => {
    expect(isPasswordTooLong("a".repeat(72))).toBe(false);
    expect(isPasswordTooLong("a".repeat(73))).toBe(true);
    // 37 two-byte Arabic letters = 74 UTF-8 bytes > 72
    expect(isPasswordTooLong("أ".repeat(37))).toBe(true);
    expect(isPasswordTooLong("أ".repeat(36))).toBe(false);
  });
});
