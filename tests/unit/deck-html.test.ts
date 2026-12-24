import { describe, expect, it } from "vitest";
import { HISTORY_GUARD, patchDeckHtml } from "../../lib/deck-html";

describe("patchDeckHtml", () => {
  it("inserts right after a normal head and keeps the doctype first", () => {
    const html = "<!DOCTYPE html><html><head><script>a()</script></head></html>";
    expect(patchDeckHtml(html)).toBe(
      `<!DOCTYPE html><html><head>${HISTORY_GUARD}<script>a()</script></head></html>`
    );
  });

  it("handles a head with attributes, including a > inside a value", () => {
    const html = '<!doctype html><html><head data-x="a>b" lang=ar><title>t</title></head></html>';
    expect(patchDeckHtml(html)).toBe(
      `<!doctype html><html><head data-x="a>b" lang=ar>${HISTORY_GUARD}<title>t</title></head></html>`
    );
  });

  it("ignores <head> written inside a comment before html", () => {
    const comment = "<!-- copy this: <head> <script> -->";
    const html = `<!DOCTYPE html>\n${comment}\n<html>\n<head>\n</head></html>`;
    expect(patchDeckHtml(html)).toBe(
      `<!DOCTYPE html>\n${comment}\n<html>\n<head>${HISTORY_GUARD}\n</head></html>`
    );
  });

  it("inserts after the doctype when there is no head", () => {
    const html = '<!DOCTYPE html><html><body><script>var s="<head>"</script></body></html>';
    expect(patchDeckHtml(html)).toBe(
      `<!DOCTYPE html>${HISTORY_GUARD}<html><body><script>var s="<head>"</script></body></html>`
    );
  });

  it("does not mistake <header> for head", () => {
    const html = "<!DOCTYPE html><header>x</header>";
    expect(patchDeckHtml(html)).toBe(`<!DOCTYPE html>${HISTORY_GUARD}<header>x</header>`);
  });

  it("inserts at the start when there is no doctype and no head", () => {
    expect(patchDeckHtml("<p>x</p>")).toBe(`${HISTORY_GUARD}<p>x</p>`);
  });

  it("finds the head without a doctype", () => {
    expect(patchDeckHtml("<html><HEAD></HEAD></html>")).toBe(
      `<html><HEAD>${HISTORY_GUARD}</HEAD></html>`
    );
  });

  it("is exactly the guard that keeps history calls from throwing", () => {
    expect(HISTORY_GUARD).toBe(
      '<script>(function(){var h=history;["replaceState","pushState"].forEach(function(n){var o=h[n].bind(h);h[n]=function(){try{return o.apply(null,arguments)}catch(e){}}})})();</script>'
    );
  });
});
