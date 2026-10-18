import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

const ROOTS = ["app", "components", "features"];
const BANNED: ReadonlyArray<readonly [RegExp, string]> = [
  [/#[0-9a-fA-F]{6}(?:[0-9a-fA-F]{2})?\b/, "hex colour literal"],
  [/\b(?:rgb|rgba|hsl|hsla|oklch|oklab)\(/, "colour function literal"],
  [/\bdark:/, "dark: variant"],
  [/-\[#/, "arbitrary colour class"],
  [/\bwindow\.(?:confirm|alert|prompt)\(/, "browser dialog (use ConfirmInline or ConfirmDialog)"],
  [
    /\bfrom\s+["']cn["']/,
    "cn from the package (import { cn } from @/lib/utils, which knows the PWS type scale; CONVENTIONS §10)",
  ],
];

const LANE_B_ROUTES = join(process.cwd(), "app", "api");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (path === LANE_B_ROUTES) return [];
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(?:ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe("tokens only (CONVENTIONS §10, UI §10.2)", () => {
  const files = ROOTS.flatMap((root) => sourceFiles(join(process.cwd(), root))).map((file) =>
    relative(process.cwd(), file),
  );

  it.each(files)("%s has no colour literals, dark: variants or browser dialogs", (file) => {
    const source = readFileSync(join(process.cwd(), file), "utf8");

    expect(BANNED.filter(([pattern]) => pattern.test(source)).map(([, why]) => why)).toEqual([]);
  });
});
