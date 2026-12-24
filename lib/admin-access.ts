export type ProxyAccessDecision = "allow" | "not_found" | "passthrough";

export type QueryError = { code?: string } | null;

/**
 * Decides how proxy.ts handles an authenticated user's profile lookup on /admin routes.
 * A query failure passes through so the page's requireAdmin() still protects the route
 * without turning a transient database error into a false 404.
 */
export function decideAdminProfileAccess(
  profile: { role: string } | null,
  error: QueryError
): ProxyAccessDecision {
  if (error) {
    return "passthrough";
  }
  if (!profile || profile.role !== "admin") {
    return "not_found";
  }
  return "allow";
}

/**
 * Decides how proxy.ts handles a course or cohort ownership lookup.
 * Only a successful query with no matching row produces a 404; a failed query
 * passes through so the page can render a load error.
 */
export function decideOwnedResourceAccess(
  resource: { id: string } | null,
  error: QueryError
): ProxyAccessDecision {
  if (error) {
    return "passthrough";
  }
  if (!resource) {
    return "not_found";
  }
  return "allow";
}

export type QueryState<T> =
  | { kind: "error"; code?: string }
  | { kind: "empty" }
  | { kind: "ready"; data: T[] };

export function resolveQueryState<T>(
  data: T[] | null,
  error: QueryError
): QueryState<T> {
  if (error) {
    return { kind: "error", code: error.code };
  }
  if (!data || data.length === 0) {
    return { kind: "empty" };
  }
  return { kind: "ready", data };
}
