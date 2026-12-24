import "server-only";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";

export type CurrentUser = {
  id: string;
  role: "admin" | "student";
  fullName: string;
};

export async function getOptionalUser(): Promise<CurrentUser | null> {
  await connection();
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims?.sub) {
    return null;
  }

  const userId = data.claims.sub;
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("id, role, full_name")
    .eq("id", userId)
    .maybeSingle();

  if (profileError || !profile) {
    return null;
  }

  const role = profile.role === "admin" ? "admin" : "student";
  return {
    id: profile.id,
    role,
    fullName: profile.full_name,
  };
}

export async function requireUser(next?: string): Promise<CurrentUser> {
  const user = await getOptionalUser();
  if (!user) {
    const loginUrl = next ? `/login?next=${encodeURIComponent(next)}` : "/login";
    redirect(loginUrl);
  }
  return user;
}

export async function requireAdmin(
  next?: string
): Promise<{ id: string; fullName: string }> {
  const user = await requireUser(next);
  if (user.role !== "admin") {
    notFound();
  }
  return { id: user.id, fullName: user.fullName };
}
