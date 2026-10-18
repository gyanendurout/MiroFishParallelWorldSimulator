import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  checkTokens,
  contrast,
  oklchToHex,
  readScopes,
  validateCategorical,
} from "./check-tokens.mjs";

const LIGHT_INKS = [
  "#3b6ac5",
  "#3c8836",
  "#d56e9e",
  "#ddac2d",
  "#7a59c3",
  "#dd7b2b",
  "#249e85",
  "#cf4946",
];
const PAPER_SHEET = "#fdfbf7";

describe("oklchToHex", () => {
  it("converts the ink token to its documented swatch", () => {
    expect(oklchToHex("oklch(0.215 0.012 70)")).toEqual({ hex: "#1d1914", inGamut: true });
  });

  it("converts the signal token to its documented swatch", () => {
    expect(oklchToHex("oklch(0.560 0.170 40)").hex).toBe("#c2460d");
  });

  it("flags a colour outside the sRGB gamut", () => {
    expect(oklchToHex("oklch(0.7 0.4 150)").inGamut).toBe(false);
  });
});

describe("contrast", () => {
  it("is 21:1 for white on black", () => {
    expect(contrast("#ffffff", "#000000")).toBeCloseTo(21, 5);
  });
});

describe("validateCategorical", () => {
  it("passes the documented light press inks on the paper sheet", () => {
    const result = validateCategorical(LIGHT_INKS, { mode: "light", surface: PAPER_SHEET });

    expect(result.failures).toEqual([]);
    expect(result.worstCvd).toBeGreaterThanOrEqual(8);
    expect(result.worstNormal).toBeGreaterThanOrEqual(15);
  });

  it("fails two nearly identical neighbours on the normal-vision floor", () => {
    const result = validateCategorical(["#3b6ac5", "#3d6cc7", "#3c8836"], {
      mode: "light",
      surface: PAPER_SHEET,
    });

    expect(result.ok).toBe(false);
    expect(result.failures.some((failure) => failure.startsWith("normal-vision"))).toBe(true);
  });
});

describe("readScopes", () => {
  it("cascades dark accents, night paper and the observatories over :root", () => {
    const css = `@import "tailwindcss";
      @custom-variant dark (&:where(.dark, .dark *));
      :root { --a: oklch(0.1 0 0); --b: oklch(0.2 0 0); }
      @media screen {
        /* comment */
        .dark, [data-surface="observatory"] { --b: oklch(0.3 0 0); }
        .dark { --a: oklch(0.4 0 0); }
        [data-surface="observatory"] { --a: oklch(0.5 0 0); }
        .dark [data-surface="observatory"] { --a: oklch(0.6 0 0); }
      }`;

    const scopes = readScopes(css);

    expect(scopes.paperLight).toEqual({ a: "oklch(0.1 0 0)", b: "oklch(0.2 0 0)" });
    expect(scopes.paperDark).toEqual({ a: "oklch(0.4 0 0)", b: "oklch(0.3 0 0)" });
    expect(scopes.observatoryLight).toEqual({ a: "oklch(0.5 0 0)", b: "oklch(0.3 0 0)" });
    expect(scopes.observatoryDark.a).toBe("oklch(0.6 0 0)");
  });
});

describe("app/globals.css", () => {
  const css = readFileSync("app/globals.css", "utf8");

  it("passes every token check", () => {
    expect(checkTokens(css).failures).toEqual([]);
  });

  it("catches a paper foreground that no longer reads", () => {
    const broken = css.replace(/(--foreground:\s*)oklch\([^)]*\)/, "$1oklch(0.700 0.012 70)");

    expect(
      checkTokens(broken).failures.some((failure) =>
        failure.startsWith("text paperLight foreground"),
      ),
    ).toBe(true);
  });
});
