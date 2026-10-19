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

/** This system's single-series colour: ink on paper, world-glow in the observatory (UI §7.2). */
export function singleSeriesColor(surface: SurfaceKind): string {
  return surface === "observatory" ? VIZ.glow : VIZ.ink;
}
