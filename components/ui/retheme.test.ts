import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const UI_DIR = join(process.cwd(), "components/ui");
const FORBIDDEN: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bdark:/, "dark: variant (tokens swap with the theme)"],
  [
    /\b(?:bg|text|fill|stroke|border|ring)-(?:black|white)\b/,
    "black/white (use *-foreground or bg-scrim)",
  ],
  [
    /\bshadow-(?:xs|sm|md|lg|xl|2xl)\b/,
    "Tailwind shadow (use shadow-sheet, shadow-float, shadow-overlay)",
  ],
  [
    /\bring-(?:\[|\d|ring|destructive|foreground)/,
    "ring (focus is the base outline; invalid is a destructive border)",
  ],
  [/\boutline-(?:none|hidden)\b/, "outline removal (hides the focus ring)"],
  [/\bz-50\b/, "literal z-index (use z-(--z-overlay) or z-(--z-popover))"],
  [/\banimate-pulse\b/, "pulse (skeletons use motion-safe:animate-breathe)"],
  [/\bbackdrop-blur/, "backdrop blur (the scrim isolates overlays)"],
];

describe("re-themed shadcn primitives (UI_DESIGN_SYSTEM §5.0)", () => {
  const files = readdirSync(UI_DIR).filter(
    (file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file),
  );

  it.each(files)("%s uses only PWS tokens and the base focus ring", (file) => {
    const source = readFileSync(join(UI_DIR, file), "utf8");

    const problems = FORBIDDEN.filter(([pattern]) => pattern.test(source)).map(([, why]) => why);

    expect(problems).toEqual([]);
  });
});
