export function safeNextPath(
  next: string | undefined,
  role: "admin" | "student"
): string {
  const fallback = role === "admin" ? "/admin" : "/courses";
  if (!next) return fallback;
  if (!next.startsWith("/")) return fallback;
  if (next.includes("//")) return fallback;
  if (next.includes("\\")) return fallback;
  if (/[\u0000-\u001f\u007f]/.test(next)) return fallback;
  return next;
}
