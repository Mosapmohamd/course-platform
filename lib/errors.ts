export type ErrorCode =
  | "invalid_credentials"
  | "email_taken"
  | "bad_code"
  | "joining_closed"
  | "removed"
  | "password_too_short"
  | "link_used"
  | "forbidden"
  | "invalid_input"
  | "unexpected";

export type ActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; error: ErrorCode };
