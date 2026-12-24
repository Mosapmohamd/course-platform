import { describe, expect, it } from "vitest";
import { splitLinks } from "../../lib/linkify";

const links = (text: string) => splitLinks(text).filter((p) => p.href).map((p) => p.href);

describe("splitLinks", () => {
  it("keeps plain text as one part", () => {
    expect(splitLinks("مفيش روابط <b>هنا</b>")).toEqual([{ text: "مفيش روابط <b>هنا</b>" }]);
  });

  it("finds a Colab link and keeps the text around it", () => {
    const url = "https://colab.research.google.com/drive/1AbC-_x?usp=sharing#scrollTo=2";
    expect(splitLinks(`الحل: ${url}\nشكراً`)).toEqual([
      { text: "الحل: " },
      { text: url, href: url },
      { text: "\nشكراً" },
    ]);
  });

  it("leaves trailing punctuation outside the link", () => {
    expect(links("شوف http://a.com/x، و(https://b.com/y). تمام؟ https://c.com/z؟")).toEqual([
      "http://a.com/x",
      "https://b.com/y",
      "https://c.com/z",
    ]);
  });

  it("keeps balanced brackets that belong to the address", () => {
    expect(links("https://en.wikipedia.org/wiki/Set_(maths)")).toEqual([
      "https://en.wikipedia.org/wiki/Set_(maths)",
    ]);
  });

  it("never links other schemes", () => {
    expect(links("javascript:alert(1) data:text/html,x ftp://a.com")).toEqual([]);
  });

  it("stops at characters that would start markup", () => {
    expect(links('https://a.com/"><script>')).toEqual(["https://a.com/"]);
  });
});
