/**
 * Inside the sandboxed srcDoc frame, history.replaceState and pushState throw a
 * SecurityError. Decks call them on every slide change, so make them harmless
 * before any deck script runs.
 */
export const HISTORY_GUARD =
  '<script>(function(){var h=history;["replaceState","pushState"].forEach(function(n){var o=h[n].bind(h);h[n]=function(){try{return o.apply(null,arguments)}catch(e){}}})})();</script>';

// One thing that may appear before <head>: a comment, a doctype, a tag or blank space.
const TOKEN_RE =
  /\s+|<!--[\s\S]*?(?:-->|$)|<![^>]*>|<\?[^>]*>|<([A-Za-z][^\s/>]*)(?:[^>"']|"[^"]*"|'[^']*')*>/y;

function insertionPoint(html: string): number {
  let afterDoctype = 0;
  TOKEN_RE.lastIndex = html.charCodeAt(0) === 0xfeff ? 1 : 0;
  for (;;) {
    const match = TOKEN_RE.exec(html);
    if (!match) break;
    const [token, tagName] = match;
    if (tagName) {
      const name = tagName.toLowerCase();
      if (name === "head") return TOKEN_RE.lastIndex;
      // Any other element means the document has no head tag of its own.
      if (name !== "html") break;
    } else if (/^<!doctype/i.test(token)) {
      afterDoctype = TOKEN_RE.lastIndex;
    }
  }
  return afterDoctype;
}

export function patchDeckHtml(html: string): string {
  const at = insertionPoint(html);
  return html.slice(0, at) + HISTORY_GUARD + html.slice(at);
}
