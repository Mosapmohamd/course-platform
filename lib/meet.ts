/**
 * Validates a Google Meet link using the URL class:
 * must use https, host exactly meet.google.com, and a non-empty path.
 */
export function isValidMeetUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return false;
    if (parsed.host !== "meet.google.com") return false;
    if (parsed.username || parsed.password) return false;
    const pathContent = parsed.pathname.replace(/\//g, "").trim();
    return pathContent.length > 0;
  } catch {
    return false;
  }
}
