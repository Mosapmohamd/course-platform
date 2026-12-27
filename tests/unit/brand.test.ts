import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { AR } from "../../lib/strings.ar";

const root = path.resolve(__dirname, "../..");
const read = (file: string) => fs.readFileSync(path.join(root, file), "utf8");

function sources(folder: string): string[] {
  return fs.readdirSync(path.join(root, folder), { withFileTypes: true }).flatMap((entry) => {
    const file = `${folder}/${entry.name}`;
    if (entry.isDirectory()) return sources(file);
    return /\.tsx?$/.test(entry.name) ? [file] : [];
  });
}

/** The variables of the `:root` block. */
const variables = Object.fromEntries(
  [...read("app/globals.css").match(/:root\s*\{([^}]*)\}/)![1].matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})\s*;/gi)].map(
    (match) => [match[1], match[2].toLowerCase()],
  ),
);

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string) {
  const [high, low] = [luminance(variables[a]), luminance(variables[b])].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

describe("colours", () => {
  it("uses the brand palette", () => {
    expect(variables).toMatchObject({
      background: "#ffffff",
      foreground: "#0b2226",
      primary: "#07565f",
      "primary-hover": "#043c44",
      secondary: "#e0f0f0",
      muted: "#e0f0f0",
      "muted-foreground": "#48636a",
      border: "#c9dfe0",
      live: "#ff7a2f",
      "live-text": "#a8420a",
      done: "#0a7d55",
    });
  });

  it.each([
    ["foreground", "background"],
    ["foreground", "muted"],
    ["muted-foreground", "background"],
    ["muted-foreground", "muted"],
    ["primary", "background"],
    ["primary", "muted"],
    ["primary-foreground", "primary"],
    ["primary-foreground", "primary-hover"],
    ["live-text", "background"],
    ["live-text", "muted"],
    ["live-foreground", "live"],
    ["destructive", "background"],
    ["done", "background"],
    ["primary-foreground", "done"],
    ["warning", "background"],
    ["warning", "warning-surface"],
  ])("%s on %s reaches 4.5:1", (text, surface) => {
    expect(contrast(text, surface)).toBeGreaterThanOrEqual(4.5);
  });

  it("gives a field a border that reaches 3:1 on white", () => {
    expect(contrast("input", "background")).toBeGreaterThanOrEqual(3);
  });

  it("writes no colour inside a component", () => {
    const literal = /#[0-9a-f]{3}(?:[0-9a-f]{3})?\b|\b(?:rgb|rgba|hsl|hsla|oklch)\(/i;
    const named =
      /(?<![\w-])(?:text|bg|border|ring|outline|fill|stroke|from|via|to|decoration|divide|shadow|accent|caret)-(?:white|black|(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone)-\d)/;
    const found = ["app", "components"].flatMap(sources).flatMap((file) =>
      // The web manifest is a data file that browsers read without the stylesheet.
      file === "app/manifest.ts"
        ? []
        : read(file)
            .split("\n")
            .flatMap((line, index) => (literal.test(line) || named.test(line) ? [`${file}:${index + 1}`] : [])),
    );
    expect(found).toEqual([]);
  });
});

describe("name", () => {
  it("is Mosap Academy everywhere, with no old name left", () => {
    expect(AR.app.brand).toBe("Mosap Academy");
    const old = ["app", "components", "lib"].flatMap(sources).filter((file) => read(file).includes("منصة الكورسات"));
    expect(old).toEqual([]);
  });

  it.each([
    ["app/login/page.tsx"],
    ["app/join/[code]/page.tsx"],
    ["app/reset/page.tsx"],
    ["app/courses/page.tsx"],
    ["app/s/[sessionId]/page.tsx"],
    ["app/view/[materialId]/page.tsx"],
    ["app/not-found.tsx"],
    ["app/admin/page.tsx"],
    ["app/admin/courses/[courseId]/page.tsx"],
    ["app/admin/cohorts/[cohortId]/page.tsx"],
    ["app/admin/sessions/[sessionId]/page.tsx"],
  ])("%s has its own title", (file) => {
    expect(read(file)).toMatch(/export const metadata\b[\s\S]*?title:/);
  });
});

/** Width and height from a PNG's header. */
function pngSize(file: string) {
  const bytes = fs.readFileSync(path.join(root, file));
  expect(bytes.subarray(1, 4).toString()).toBe("PNG");
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
}

describe("icons and link preview", () => {
  it.each([
    ["app/apple-icon.png", 180, 180],
    ["public/icons/icon-192.png", 192, 192],
    ["public/icons/icon-512.png", 512, 512],
    ["app/opengraph-image.png", 1200, 630],
  ])("%s is %i x %i", (file, width, height) => {
    expect(pngSize(file)).toEqual([width, height]);
  });

  it("has an svg icon with the mark's orange dot", () => {
    const svg = read("app/icon.svg");
    expect(svg).toContain("#07565f");
    expect(svg).toContain("#ff7a2f");
    expect(svg).toContain("M18 21a11 11 0 1 1 11 11H16a7 7 0 0 0-7 7v3");
  });
});
