const WIDTH = 120;
const BAND_OPACITY = 0.35;

/** UI §11.4 predictions: 120 px muted track, band in world at 35%, median tick in foreground; inputs are 0–1 fractions of the track. */
export function RangeBar({ median, low, high }: { readonly median: number; readonly low: number | null; readonly high: number | null }) {
  return (
    <svg width={WIDTH} height={12} aria-hidden className="shrink-0">
      <rect x={0} y={4} width={WIDTH} height={4} rx={2} fill="var(--muted)" />
      {low !== null && high !== null ? (
        <rect x={low * WIDTH} y={2} width={Math.max(2, (high - low) * WIDTH)} height={8} rx={2} fill="var(--world)" fillOpacity={BAND_OPACITY} />
      ) : null}
      <rect x={Math.min(WIDTH - 2, Math.max(0, median * WIDTH - 1))} y={0} width={2} height={12} fill="var(--foreground)" />
    </svg>
  );
}
