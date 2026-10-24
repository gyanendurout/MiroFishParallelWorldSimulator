/** Chart colours by job (UI §3.3, §7.2). SVG and Recharts take raw scope variables, never --color-* aliases (§10.2). */
export type SurfaceKind = "paper" | "observatory";
export type SeqStep = 1 | 2 | 3 | 4 | 5 | 6 | 7;

const FIRST_SLOT = 1;
const LAST_SLOT = 8;

export const VIZ = {
  grid: "var(--viz-grid)",
  axis: "var(--viz-axis)",
  other: "var(--viz-other)",
  ink: "var(--foreground)",
  glow: "var(--world-glow)",
  world: "var(--world)",
  signal: "var(--primary)",
  surface: "var(--card)",
  worldWash: "var(--world-wash)",
  sentiment: [
    "var(--viz-sent-n2)",
    "var(--viz-sent-n1)",
    "var(--viz-sent-0)",
    "var(--viz-sent-p1)",
    "var(--viz-sent-p2)",
  ],
} as const;

/** Sequential world ramp step (1 low … 7 high); ordinal use starts at step 3. */
export function seqColor(step: SeqStep): string {
  return `var(--viz-seq-${step})`;
}

/** Segments keep the slot stored at world build (never re-derived from rank or filter); slots clamp to 1–8. */
export function segmentColor(slot: number): string {
  const clamped = Math.min(LAST_SLOT, Math.max(FIRST_SLOT, Math.round(slot)));
  return `var(--viz-cat-${clamped})`;
}

/**
 * Slots under 3:1 against the light paper (saffron 4, persimmon 6; UI §3.3 relief rule). Their order is fixed by the
 * CVD-adjacency search, so instead of moving them every chart that draws them must label them directly.
 */
const RELIEF_SLOT_COLORS: ReadonlySet<string> = new Set([segmentColor(4), segmentColor(6)]);

/** True when a mark in this colour needs a visible direct label (an end label, a value label or a legend row). */
export function needsDirectLabel(color: string): boolean {
  return RELIEF_SLOT_COLORS.has(color);
}

/** This system's single-series colour: ink on paper, world-glow in the observatory (UI §7.2). */
export function singleSeriesColor(surface: SurfaceKind): string {
  return surface === "observatory" ? VIZ.glow : VIZ.ink;
}
