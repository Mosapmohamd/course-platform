// The unsent answer, kept in this browser. Storage may be blocked or full, and
// the page must work the same without it.

export function draftKey(userId: string, sessionActivityId: string): string {
  return `draft:${userId}:${sessionActivityId}`;
}

export function readDraft(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeDraft(key: string, text: string): void {
  try {
    localStorage.setItem(key, text);
  } catch {
    // Nothing to do: the text is still on the page.
  }
}

export function clearDraft(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Same as above.
  }
}
