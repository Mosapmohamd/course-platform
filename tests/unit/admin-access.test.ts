import { describe, expect, it } from "vitest";
import {
  decideAdminProfileAccess,
  decideOwnedResourceAccess,
  resolveQueryState,
} from "../../lib/admin-access";

describe("decideAdminProfileAccess", () => {
  it("returns passthrough when the profile query errors so it never becomes a 404", () => {
    expect(
      decideAdminProfileAccess(null, { code: "PGRST301" })
    ).toBe("passthrough");
    expect(
      decideAdminProfileAccess({ role: "admin" }, { code: "08006" })
    ).toBe("passthrough");
  });

  it("returns not_found when the query succeeds and user is missing or not admin", () => {
    expect(decideAdminProfileAccess(null, null)).toBe("not_found");
    expect(decideAdminProfileAccess({ role: "student" }, null)).toBe("not_found");
  });

  it("returns allow when the query succeeds and user is an admin", () => {
    expect(decideAdminProfileAccess({ role: "admin" }, null)).toBe("allow");
  });
});

describe("decideOwnedResourceAccess", () => {
  it("returns passthrough when the lookup query errors instead of 404", () => {
    expect(
      decideOwnedResourceAccess(null, { code: "57014" })
    ).toBe("passthrough");
  });

  it("returns not_found only when the query succeeds with no row", () => {
    expect(decideOwnedResourceAccess(null, null)).toBe("not_found");
  });

  it("returns allow when the query succeeds with a row", () => {
    expect(decideOwnedResourceAccess({ id: "abc" }, null)).toBe("allow");
  });
});

describe("resolveQueryState", () => {
  it("distinguishes error from empty and ready states", () => {
    expect(resolveQueryState(null, { code: "08006" })).toEqual({
      kind: "error",
      code: "08006",
    });
    expect(resolveQueryState([], { code: "57014" })).toEqual({
      kind: "error",
      code: "57014",
    });
    expect(resolveQueryState([], null)).toEqual({
      kind: "empty",
    });
    expect(resolveQueryState(null, null)).toEqual({
      kind: "empty",
    });
    expect(resolveQueryState([{ id: "1" }], null)).toEqual({
      kind: "ready",
      data: [{ id: "1" }],
    });
  });
});
