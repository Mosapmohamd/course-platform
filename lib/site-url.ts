import "server-only";

const LOCAL_FALLBACK_SITE_URL = "http://127.0.0.1:3000";

/**
 * Resolves the site base URL without trailing slashes.
 * In production, returns null when SITE_URL is unset so callers never emit 127.0.0.1 links.
 * In local development and tests, falls back to http://127.0.0.1:3000.
 */
export function getSiteUrl(
  env: { SITE_URL?: string; NODE_ENV?: string } = process.env
): string | null {
  const raw = env.SITE_URL?.trim();
  if (raw) {
    return raw.replace(/\/+$/, "");
  }
  if (env.NODE_ENV === "production") {
    return null;
  }
  return LOCAL_FALLBACK_SITE_URL;
}
