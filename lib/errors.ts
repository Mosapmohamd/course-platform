export type ErrorCode =
  | "invalid_credentials"
  | "email_taken"
  | "account_created"
  | "bad_code"
  | "joining_closed"
  | "removed"
  | "password_too_short"
  | "password_too_long"
  | "link_used"
  | "rate_limited"
  | "forbidden"
  | "invalid_input"
  | "not_found"
  | "bad_meet_url"
  | "bad_times"
  | "lesson_already_scheduled"
  | "bad_url"
  | "bad_file_type"
  | "file_too_large"
  | "missing_file"
  | "unexpected";

export type ActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; error: ErrorCode };
