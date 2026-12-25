/** Loads a new document, dropping every page and state kept in this one. */
export function loadDocument(path: string): void {
  window.location.replace(path);
}
