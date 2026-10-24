/**
 * `pnpm check:tokens`: the design-token gate (docs/UI_DESIGN_SYSTEM.md §3.4, §10.4). Parses the four colour
 * scopes of app/globals.css, converts every oklch() token to sRGB (fails when out of gamut), asserts the text
 * and UI contrast pairs of §3.4, and validates the categorical press inks with the dataviz checks: OKLCH
 * lightness band, chroma floor, CVD separation (Machado 2009 severity 1.0, OKLab ΔE×100), normal-vision floor
 * and mark contrast (below 3:1 is a relief warning: direct labels or the table view). Self-contained so CI
 * needs nothing outside the repository (phase 4 plan PD-03).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const GAMUT_EPSILON = 0.0008;
const BAND_EPSILON = 0.001;
const BAND = { light: [0.43, 0.77], dark: [0.48, 0.67] };
const CHROMA_FLOOR = 0.1;
const CVD_TARGET = 8;
const CVD_FLOOR = 6;
const NORMAL_FLOOR = 15;
const MARK_CONTRAST = 3;
const TEXT_CONTRAST = 4.5;
const MACHADO = {
  protan: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deutan: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
};
const TEXT_TOKENS = [
  "foreground",
  "ink-2",
  "muted-foreground",
  "signal-ink",
  "world-ink",
  "positive-ink",
  "negative-ink",
  "warning-ink",
];
const TEXT_SURFACES = ["background", "card", "muted", "popover"];
/** [foreground token, background token, minimum ratio] from the UI table of §3.4. */
const UI_PAIRS = [
  ["primary-foreground", "primary", 4.5],
  ["destructive-foreground", "destructive", 4.5],
  ["world-foreground", "world", 4.5],
  ["input", "background", 3],
  ["input", "card", 3],
  ["ring", "background", 3],
  ["ring", "card", 3],
  ["primary", "background", 3],
  ["warning", "card", 3],
  ["positive", "card", 3],
  ["negative", "card", 3],
  ["foreground", "accent", 4.5],
  ["foreground", "secondary", 4.5],
  ["foreground", "signal-wash", 4.5],
  ["foreground", "world-wash", 4.5],
  ["foreground", "warning-wash", 4.5],
  ["foreground", "mark", 4.5],
  ["muted-foreground", "accent", 4.5],
];
const CHART_SURFACES = ["card", "background"];
const SCOPE_SELECTORS = {
  root: ":root",
  shared: '.dark, [data-surface="observatory"]',
  dark: ".dark",
  observatory: '[data-surface="observatory"]',
  observatoryDark: '.dark [data-surface="observatory"]',
};

/** @param {string} value @returns {{ l: number, c: number, h: number } | null} */
export function parseOklch(value) {
  const match = /oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*[\d.]+%?)?\s*\)/.exec(value);
  return match ? { l: Number(match[1]), c: Number(match[2]), h: Number(match[3]) } : null;
}

/** @param {{ l: number, c: number, h: number }} colour @returns {number[]} linear sRGB */
function oklchToLinear({ l, c, h }) {
  const rad = (h * Math.PI) / 180;
  const a = c * Math.cos(rad);
  const b = c * Math.sin(rad);
  const l3 = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m3 = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s3 = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3,
    -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3,
    -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3,
  ];
}

/** @param {number} channel linear @returns {number} gamma-encoded, clamped to 0..1 */
const encode = (channel) => {
  const x = Math.min(1, Math.max(0, channel));
  return x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055;
};
/** @param {number} channel gamma-encoded @returns {number} linear */
const decode = (channel) =>
  channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
/** @param {string} hex @returns {number[]} linear sRGB */
const hexToLinear = (hex) => [1, 3, 5].map((i) => decode(parseInt(hex.slice(i, i + 2), 16) / 255));

/** @param {string} value an oklch() colour @returns {{ hex: string, inGamut: boolean }} */
export function oklchToHex(value) {
  const parsed = parseOklch(value);
  if (!parsed) throw new Error(`not an oklch() colour: ${value}`);
  const linear = oklchToLinear(parsed);
  const inGamut = linear.every((x) => x >= -GAMUT_EPSILON && x <= 1 + GAMUT_EPSILON);
  const bytes = linear.map((x) =>
    Math.round(encode(x) * 255)
      .toString(16)
      .padStart(2, "0"),
  );
  return { hex: `#${bytes.join("")}`, inGamut };
}

/** @param {number[]} rgb linear sRGB @returns {number[]} OKLab */
function oklabFromLinear([r, g, b]) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** @param {string} hex @returns {{ l: number, c: number }} OKLCH lightness and chroma */
export function hexToOklch(hex) {
  const [l, a, b] = oklabFromLinear(hexToLinear(hex));
  return { l, c: Math.hypot(a, b) };
}

/** @param {string} hex @returns {number} WCAG relative luminance */
const luminance = (hex) => {
  const [r, g, b] = hexToLinear(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** WCAG 2.x contrast ratio. @param {string} a @param {string} b @returns {number} */
export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** @param {string} hex @param {"protan" | "deutan"} kind @returns {number[]} simulated linear sRGB */
const simulate = (hex, kind) => {
  const [r, g, b] = hexToLinear(hex);
  return MACHADO[kind].map(([x, y, z]) => Math.min(1, Math.max(0, x * r + y * g + z * b)));
};

/**
 * OKLab ΔE×100, optionally under a simulated deficiency.
 * @param {string} a @param {string} b @param {"protan" | "deutan"} [kind] @returns {number}
 */
export function deltaE(a, b, kind) {
  const [l1, a1, b1] = oklabFromLinear(kind ? simulate(a, kind) : hexToLinear(a));
  const [l2, a2, b2] = oklabFromLinear(kind ? simulate(b, kind) : hexToLinear(b));
  return 100 * Math.hypot(l1 - l2, a1 - a2, b1 - b2);
}

/** @param {number} n @param {"adjacent" | "all"} pairs @returns {number[][]} index pairs */
const pairsOf = (n, pairs) =>
  pairs === "all"
    ? Array.from({ length: n }, (_, i) =>
        Array.from({ length: n - i - 1 }, (_, k) => [i, i + 1 + k]),
      ).flat()
    : Array.from({ length: n - 1 }, (_, i) => [i, i + 1]);

/**
 * Per-colour checks: lightness band and chroma floor fail; mark contrast below 3:1 warns (relief rule).
 * @param {string[]} hexes @param {"light" | "dark"} mode @param {string} surface
 * @returns {{ failures: string[], warnings: string[] }}
 */
function checkSwatches(hexes, mode, surface) {
  const [lo, hi] = BAND[mode];
  const failures = [];
  const warnings = [];
  for (const hex of hexes) {
    const { l, c } = hexToOklch(hex);
    if (l < lo - BAND_EPSILON || l > hi + BAND_EPSILON) {
      failures.push(`${hex} lightness ${l.toFixed(3)} outside ${lo}–${hi}`);
    }
    if (c < CHROMA_FLOOR - BAND_EPSILON)
      failures.push(`${hex} chroma ${c.toFixed(3)} below ${CHROMA_FLOOR}`);
    const ratio = contrast(hex, surface);
    if (ratio < MARK_CONTRAST) {
      warnings.push(
        `${hex} ${ratio.toFixed(2)}:1 on ${surface} (relief: direct labels or table view)`,
      );
    }
  }
  return { failures, warnings };
}

/**
 * @param {string[]} hexes palette in slot order
 * @param {{ mode: "light" | "dark", surface: string, pairs?: "adjacent" | "all" }} options
 * @returns {{ ok: boolean, failures: string[], warnings: string[], worstCvd: number, worstNormal: number }}
 */
export function validateCategorical(hexes, { mode, surface, pairs = "adjacent" }) {
  const { failures, warnings } = checkSwatches(hexes, mode, surface);
  const list = pairsOf(hexes.length, pairs);
  const worstCvd = Math.min(
    ...list.flatMap(([i, j]) =>
      ["protan", "deutan"].map((kind) => deltaE(hexes[i], hexes[j], kind)),
    ),
  );
  const worstNormal = Math.min(...list.map(([i, j]) => deltaE(hexes[i], hexes[j])));
  if (worstCvd < CVD_FLOOR) failures.push(`CVD ΔE ${worstCvd.toFixed(1)} below ${CVD_FLOOR}`);
  else if (worstCvd < CVD_TARGET) {
    warnings.push(`CVD ΔE ${worstCvd.toFixed(1)} in the 6–8 band (secondary encoding required)`);
  }
  if (worstNormal < NORMAL_FLOOR) {
    failures.push(`normal-vision ΔE ${worstNormal.toFixed(1)} below ${NORMAL_FLOOR}`);
  }
  return { ok: failures.length === 0, failures, warnings, worstCvd, worstNormal };
}

/** @param {string} css @returns {Map<string, Record<string, string>>} oklch() tokens per selector */
function tokenBlocks(css) {
  const blocks = new Map();
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const [, rawSelector, body] of clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    // The capture starts after the previous brace, so drop at-rules such as `@import …;` before the selector.
    const selector = (rawSelector.split(";").at(-1) ?? "")
      .replace(/\s+/g, " ")
      .replace(/'/g, '"')
      .trim();
    const tokens = Object.fromEntries(
      [...body.matchAll(/--([a-z0-9-]+)\s*:\s*(oklch\([^)]*\))/g)].map(([, name, value]) => [
        name,
        value,
      ]),
    );
    blocks.set(selector, { ...(blocks.get(selector) ?? {}), ...tokens });
  }
  return blocks;
}

/**
 * @param {string} css
 * @returns {Record<"paperLight" | "paperDark" | "observatoryLight" | "observatoryDark", Record<string, string>>}
 */
export function readScopes(css) {
  const blocks = tokenBlocks(css);
  /** @param {string} selector @returns {Record<string, string>} */
  const block = (selector) => {
    const found = blocks.get(selector);
    if (!found) throw new Error(`missing scope block: ${selector}`);
    return found;
  };
  const root = block(SCOPE_SELECTORS.root);
  const shared = block(SCOPE_SELECTORS.shared);
  const dark = block(SCOPE_SELECTORS.dark);
  const observatory = block(SCOPE_SELECTORS.observatory);
  const observatoryDark = block(SCOPE_SELECTORS.observatoryDark);
  return {
    paperLight: { ...root },
    paperDark: { ...root, ...shared, ...dark },
    observatoryLight: { ...root, ...shared, ...observatory },
    observatoryDark: { ...root, ...shared, ...dark, ...observatory, ...observatoryDark },
  };
}

/**
 * @param {string} scope @param {Record<string, string>} tokens @param {string[]} failures
 * @returns {(name: string) => string} token name → hex, recording out-of-gamut tokens once
 */
function hexResolver(scope, tokens, failures) {
  const cache = new Map();
  return (name) => {
    if (cache.has(name)) return cache.get(name);
    const value = tokens[name];
    if (!value) throw new Error(`missing token --${name} in ${scope}`);
    const { hex, inGamut } = oklchToHex(value);
    if (!inGamut) failures.push(`gamut ${scope} --${name} ${value} is outside sRGB`);
    cache.set(name, hex);
    return hex;
  };
}

/**
 * @param {string} scope @param {(name: string) => string} hex @param {string[]} failures
 * @returns {number[]} the minimum contrast of each text token across the text surfaces
 */
function checkContrast(scope, hex, failures) {
  const textMins = TEXT_TOKENS.map((token) =>
    Math.min(...TEXT_SURFACES.map((surface) => contrast(hex(token), hex(surface)))),
  );
  textMins.forEach((min, i) => {
    if (min < TEXT_CONTRAST)
      failures.push(`text ${scope} ${TEXT_TOKENS[i]} ${min.toFixed(2)}:1 < 4.5`);
  });
  for (const [fg, bg, min] of UI_PAIRS) {
    const ratio = contrast(hex(fg), hex(bg));
    if (ratio < min) failures.push(`ui ${scope} ${fg} on ${bg} ${ratio.toFixed(2)}:1 < ${min}`);
  }
  return textMins;
}

/**
 * @param {string} scope @param {Record<string, string>} tokens @param {string[]} failures @param {string[]} warnings
 * @returns {string} one summary line for the scope
 */
function checkScope(scope, tokens, failures, warnings) {
  const hex = hexResolver(scope, tokens, failures);
  for (const name of Object.keys(tokens)) hex(name);
  const textMins = checkContrast(scope, hex, failures);
  const inks = Array.from({ length: 8 }, (_, i) => hex(`viz-cat-${i + 1}`));
  const mode = scope === "paperLight" ? "light" : "dark";
  const results = CHART_SURFACES.flatMap((surface) => [
    validateCategorical(inks, { mode, surface: hex(surface) }),
    validateCategorical(inks.slice(0, 3), { mode, surface: hex(surface), pairs: "all" }),
  ]);
  for (const result of results) {
    failures.push(...result.failures.map((failure) => `viz ${scope} ${failure}`));
    warnings.push(...result.warnings.map((warning) => `viz ${scope} ${warning}`));
  }
  const [adjacent, firstThree] = results;
  return [
    `${scope.padEnd(17)} text min ${Math.min(...textMins).toFixed(2)}:1`,
    `inks adjacent CVD ${adjacent.worstCvd.toFixed(1)} / normal ${adjacent.worstNormal.toFixed(1)}`,
    `first three all-pairs ${firstThree.ok ? "PASS" : "FAIL"}`,
  ].join(" · ");
}

/** @param {string} css @returns {{ failures: string[], warnings: string[], lines: string[] }} */
export function checkTokens(css) {
  const failures = [];
  const warnings = [];
  const lines = Object.entries(readScopes(css)).map(([scope, tokens]) =>
    checkScope(scope, tokens, failures, warnings),
  );
  return { failures: [...new Set(failures)], warnings: [...new Set(warnings)], lines };
}

function main() {
  const css = readFileSync(fileURLToPath(new URL("../app/globals.css", import.meta.url)), "utf8");
  const { failures, warnings, lines } = checkTokens(css);
  for (const line of lines) console.log(line);
  for (const warning of warnings) console.log(`  warn  ${warning}`);
  for (const failure of failures) console.error(`  FAIL  ${failure}`);
  console.log(
    failures.length === 0 ? "check:tokens PASS" : `check:tokens FAIL (${failures.length})`,
  );
  process.exitCode = failures.length === 0 ? 0 : 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
