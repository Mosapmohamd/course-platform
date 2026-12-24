import type { ErrorCode } from "./errors";

export type AuthErrorLike = {
  code?: string;
  status?: number;
  message?: string;
};

export function isPasswordTooLong(password: string): boolean {
  return new TextEncoder().encode(password).length > 72;
}

export function isRateLimitError(
  error: AuthErrorLike | null | undefined
): boolean {
  if (!error) return false;
  return error.code === "over_request_rate_limit" || error.status === 429;
}

export function isSamePasswordError(
  error: AuthErrorLike | null | undefined
): boolean {
  if (!error) return false;
  if (error.code === "same_password") return true;
  const msg = (error.message || "").toLowerCase();
  return msg.includes("different from the old password");
}

export function mapSignInError(error: AuthErrorLike): ErrorCode {
  if (isRateLimitError(error)) {
    return "rate_limited";
  }
  if (error.code === "invalid_credentials") {
    return "invalid_credentials";
  }
  return "unexpected";
}

export function mapCreateUserError(error: AuthErrorLike): ErrorCode {
  if (isRateLimitError(error)) {
    return "rate_limited";
  }
  if (error.code === "email_exists" || error.code === "user_already_exists") {
    return "email_taken";
  }
  const msg = (error.message || "").toLowerCase();
  if (msg.includes("already been registered") || msg.includes("already exists")) {
    return "email_taken";
  }
  return "unexpected";
}

export function mapVerifyOtpError(error: AuthErrorLike): ErrorCode {
  if (isRateLimitError(error)) {
    return "rate_limited";
  }
  if (error.code === "otp_expired" || error.code === "otp_disabled") {
    return "link_used";
  }
  const msg = (error.message || "").toLowerCase();
  if (
    msg.includes("expired") ||
    msg.includes("invalid") ||
    msg.includes("otp")
  ) {
    return "link_used";
  }
  return "unexpected";
}
