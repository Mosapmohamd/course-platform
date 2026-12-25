"use server";

// Every change of account returns where to go. The browser then loads a new
// document, so nothing from the previous account stays in memory.

import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import {
  isPasswordTooLong,
  isRateLimitError,
  isSamePasswordError,
  mapCreateUserError,
  mapSignInError,
  mapVerifyOtpError,
} from "@/lib/auth-errors";
import type { ActionResult, ErrorCode } from "@/lib/errors";
import { safeNextPath } from "@/lib/safe-next";
import { getSiteUrl } from "@/lib/site-url";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const emailSchema = z.string().trim().toLowerCase().email();

const signUpSchema = z.object({
  code: z.string().trim().min(1).max(128),
  fullName: z.string().trim().min(1).max(200),
  email: emailSchema,
  password: z.string(),
});

const signInAndJoinSchema = z.object({
  code: z.string().trim().min(1).max(128),
  email: emailSchema,
  password: z.string().min(1),
});

const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1),
  next: z.string().optional(),
});

const uuidSchema = z.string().trim().uuid();

const resetPasswordSchema = z.object({
  tokenHash: z.string().trim().min(1),
  password: z.string(),
});

function mapJoinError(message: string | undefined): ErrorCode {
  switch (message) {
    case "bad_code":
      return "bad_code";
    case "joining_closed":
      return "joining_closed";
    case "removed":
      return "removed";
    default:
      return "unexpected";
  }
}

export async function signUpAndJoin(
  code: string,
  form: { fullName: string; email: string; password: string }
): Promise<ActionResult<{ cohortId: string }>> {
  const parsed = signUpSchema.safeParse({ code, ...form });
  if (!parsed.success) {
    return { ok: false, error: "invalid_input" };
  }

  if (parsed.data.password.length < 8) {
    return { ok: false, error: "password_too_short" };
  }

  if (isPasswordTooLong(parsed.data.password)) {
    return { ok: false, error: "password_too_long" };
  }

  const admin = createAdminClient();
  const { data: cohort, error: cohortError } = await admin
    .from("cohorts")
    .select("id, join_open")
    .eq("join_code", parsed.data.code)
    .maybeSingle();

  if (cohortError) {
    console.error("signUpAndJoin: failed to check cohort join code", cohortError.code);
    return { ok: false, error: "unexpected" };
  }

  if (!cohort) {
    return { ok: false, error: "bad_code" };
  }

  if (!cohort.join_open) {
    return { ok: false, error: "joining_closed" };
  }

  const { error: createError } = await admin.auth.admin.createUser({
    email: parsed.data.email,
    password: parsed.data.password,
    email_confirm: true,
    user_metadata: { full_name: parsed.data.fullName },
  });

  if (createError) {
    const mapped = mapCreateUserError(createError);
    if (mapped === "unexpected") {
      console.error("signUpAndJoin: failed to create user", createError.code);
    }
    return { ok: false, error: mapped };
  }

  const supabase = await createClient();
  const { error: signInError } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (signInError) {
    if (isRateLimitError(signInError)) {
      return { ok: false, error: "rate_limited" };
    }
    console.error("signUpAndJoin: sign-in after create failed", signInError.code);
    return { ok: false, error: "account_created" };
  }

  const { data: cohortId, error: joinError } = await supabase.rpc("join_cohort", {
    p_code: parsed.data.code,
  });

  if (joinError || !cohortId) {
    const mapped = mapJoinError(joinError?.message);
    if (mapped === "unexpected") {
      console.error("signUpAndJoin: join_cohort failed", joinError?.code);
    }
    return { ok: false, error: mapped };
  }

  return { ok: true, data: { cohortId } };
}

export async function signInAndJoin(
  code: string,
  form: { email: string; password: string }
): Promise<ActionResult<{ cohortId: string }>> {
  const parsed = signInAndJoinSchema.safeParse({ code, ...form });
  if (!parsed.success) {
    return { ok: false, error: "invalid_input" };
  }

  const supabase = await createClient();
  const { error: signInError } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (signInError) {
    const mapped = mapSignInError(signInError);
    if (mapped === "unexpected") {
      console.error("signInAndJoin: sign-in failed", signInError.code);
    }
    return { ok: false, error: mapped };
  }

  const { data: cohortId, error: joinError } = await supabase.rpc("join_cohort", {
    p_code: parsed.data.code,
  });

  if (joinError || !cohortId) {
    const mapped = mapJoinError(joinError?.message);
    if (mapped === "unexpected") {
      console.error("signInAndJoin: join_cohort failed", joinError?.code);
    }
    return { ok: false, error: mapped };
  }

  return { ok: true, data: { cohortId } };
}

export async function signIn(
  form: { email: string; password: string },
  next?: string
): Promise<ActionResult<{ to: string }>> {
  const parsed = signInSchema.safeParse({ ...form, next });
  if (!parsed.success) {
    return { ok: false, error: "invalid_credentials" };
  }

  const supabase = await createClient();
  const { data: authData, error: signInError } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (signInError || !authData.user) {
    const mapped = signInError ? mapSignInError(signInError) : "unexpected";
    if (mapped === "unexpected") {
      console.error("signIn: sign-in failed", signInError?.code);
    }
    return { ok: false, error: mapped };
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", authData.user.id)
    .maybeSingle();

  if (profileError || !profile) {
    console.error("signIn: failed to read profile", profileError?.code);
    return { ok: false, error: "unexpected" };
  }

  const role = profile.role === "admin" ? "admin" : "student";
  return { ok: true, data: { to: safeNextPath(parsed.data.next, role) } };
}

export async function signOut(): Promise<ActionResult<{ to: string }>> {
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut();
  if (error) {
    console.error("signOut: failed", error.code);
    return { ok: false, error: "unexpected" };
  }
  return { ok: true, data: { to: "/login" } };
}

export async function createResetLink(
  userId: string
): Promise<ActionResult<{ url: string }>> {
  await requireAdmin();

  const parsed = uuidSchema.safeParse(userId);
  if (!parsed.success) {
    return { ok: false, error: "invalid_input" };
  }

  // Read the target student through the admin's own RLS-scoped client.
  const supabase = await createClient();
  const { data: student, error: readError } = await supabase
    .from("profiles")
    .select("id, email, role")
    .eq("id", parsed.data)
    .maybeSingle();

  if (readError) {
    console.error("createResetLink: failed to read student profile", readError.code);
    return { ok: false, error: "unexpected" };
  }

  if (!student || student.role !== "student") {
    return { ok: false, error: "forbidden" };
  }

  const siteUrl = getSiteUrl();
  if (!siteUrl) {
    console.error("createResetLink: SITE_URL is missing in production");
    return { ok: false, error: "unexpected" };
  }

  const admin = createAdminClient();
  const { data: linkData, error: linkError } = await admin.auth.admin.generateLink({
    type: "recovery",
    email: student.email,
  });

  const tokenHash = linkData?.properties?.hashed_token;
  if (linkError || !tokenHash) {
    console.error("createResetLink: failed to generate recovery link", linkError?.code);
    return { ok: false, error: "unexpected" };
  }

  const url = `${siteUrl}/reset?token_hash=${encodeURIComponent(tokenHash)}`;

  return { ok: true, data: { url } };
}

export async function resetPassword(
  tokenHash: string,
  password: string
): Promise<ActionResult<{ to: string }>> {
  const parsed = resetPasswordSchema.safeParse({ tokenHash, password });
  if (!parsed.success) {
    return { ok: false, error: "link_used" };
  }

  // Validate password length before spending the one-time token.
  if (parsed.data.password.length < 8) {
    return { ok: false, error: "password_too_short" };
  }

  if (isPasswordTooLong(parsed.data.password)) {
    return { ok: false, error: "password_too_long" };
  }

  const supabase = await createClient();
  const { error: verifyError } = await supabase.auth.verifyOtp({
    token_hash: parsed.data.tokenHash,
    type: "recovery",
  });

  if (verifyError) {
    const mapped = mapVerifyOtpError(verifyError);
    if (mapped === "unexpected") {
      console.error("resetPassword: verifyOtp failed", verifyError.code);
    }
    return { ok: false, error: mapped };
  }

  const { error: updateError } = await supabase.auth.updateUser({
    password: parsed.data.password,
  });

  if (updateError && !isSamePasswordError(updateError)) {
    await supabase.auth.signOut();
    if (isRateLimitError(updateError)) {
      return { ok: false, error: "rate_limited" };
    }
    console.error("resetPassword: failed to update password", updateError.code);
    return { ok: false, error: "unexpected" };
  }

  await supabase.auth.signOut();
  return { ok: true, data: { to: "/login?reset=1" } };
}
