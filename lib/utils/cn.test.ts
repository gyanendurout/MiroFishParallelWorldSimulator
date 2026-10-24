import { describe, expect, it } from "vitest";

import { cn } from "./index";

describe("cn knows the PWS scales (app/globals.css @theme)", () => {
  it.each([
    ["text-display-lg", "text-foreground"],
    ["text-quote", "text-signal-ink"],
    ["text-prose", "text-ink-2"],
    ["text-lead", "text-muted-foreground"],
    ["text-stat", "text-world-ink"],
  ])("keeps the type size %s next to the colour %s", (size, colour) => {
    expect(cn(size, colour)).toBe(`${size} ${colour}`);
  });

  it.each([
    ["text-sm", "text-display-md", "text-display-md"],
    ["text-display-sm", "text-lead", "text-lead"],
    ["text-hero", "text-stat", "text-stat"],
    ["px-4", "px-gutter", "px-gutter"],
    ["gap-stack", "gap-4", "gap-4"],
    ["mt-2", "mt-section", "mt-section"],
    ["max-w-page", "max-w-measure", "max-w-measure"],
    ["rounded-lg", "rounded-window", "rounded-window"],
    ["shadow-sheet", "shadow-lift", "shadow-lift"],
    ["shadow-float", "shadow-overlay", "shadow-overlay"],
    ["ease-enter", "ease-move", "ease-move"],
    ["animate-spin", "animate-breathe", "animate-breathe"],
    ["tracking-tight", "tracking-kicker", "tracking-kicker"],
  ])("lets a later %s give way: %s wins", (first, second, merged) => {
    expect(cn(first, second)).toBe(merged);
  });

  it("still joins conditional classes like clsx", () => {
    expect(cn("readout", false && "hidden", { kicker: true })).toBe("readout kicker");
  });
});
