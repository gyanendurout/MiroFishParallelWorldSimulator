"use client";

import { useTheme } from "next-themes";
import { useEffect, useState, type RefObject } from "react";

export type ChartColors = Readonly<{
  surface: string;
  card: string;
  ink: string;
  muted: string;
  axis: string;
  glow: string;
  signal: string;
  seq: readonly string[];
  cat: readonly string[];
}>;

const SEQ_STEPS = [3, 4, 5, 6, 7] as const;
const CAT_SLOTS = [1, 2, 3, 4, 5, 6] as const;

const read = (style: CSSStyleDeclaration, name: string): string =>
  style.getPropertyValue(name).trim();

/** Canvas cannot use var(): read the resolved token values from an element's scope (UI §7.4). */
export function readChartColors(element: Element): ChartColors {
  const style = getComputedStyle(element);
  return {
    surface: read(style, "--background"),
    card: read(style, "--card"),
    ink: read(style, "--foreground"),
    muted: read(style, "--muted-foreground"),
    axis: read(style, "--viz-axis"),
    glow: read(style, "--world-glow"),
    signal: read(style, "--primary"),
    seq: SEQ_STEPS.map((step) => read(style, `--viz-seq-${step}`)),
    cat: CAT_SLOTS.map((slot) => read(style, `--viz-cat-${slot}`)),
  };
}

/** Re-resolves when the theme changes (UI §10.2); null until mounted. */
export function useChartColors(ref: RefObject<Element | null>): ChartColors | null {
  const { resolvedTheme } = useTheme();
  const [colors, setColors] = useState<ChartColors | null>(null);
  useEffect(() => {
    if (ref.current) setColors(readChartColors(ref.current));
  }, [ref, resolvedTheme]);
  return colors;
}
