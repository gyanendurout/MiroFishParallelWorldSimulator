/** Editable SegmentBar arithmetic (UI §5.3): whole percent, total locked at 100, no segment under 3%. */
export const MIN_SHARE = 3;
const PERCENT = 100;

/** Moves the boundary between segments `boundary` and `boundary + 1` by `delta` whole percent; totals never change. */
export function moveBoundary(
  shares: readonly number[],
  boundary: number,
  delta: number,
  min = MIN_SHARE,
): number[] {
  const left = shares[boundary];
  const right = shares[boundary + 1];
  if (left === undefined || right === undefined) return [...shares];
  const applied = Math.max(min - left, Math.min(right - min, Math.round(delta)));
  return shares.map((share, i) => {
    if (i === boundary) return share + applied;
    return i === boundary + 1 ? share - applied : share;
  });
}

/** A pointer movement of `px` on a bar `widthPx` wide, in percent of the bar (not yet rounded). */
export function pixelsToPercent(px: number, widthPx: number): number {
  return widthPx > 0 ? (px / widthPx) * PERCENT : 0;
}

type Side = Readonly<{ name: string; share: number }>;

/** aria-valuetext of a boundary handle: "Club players 34%, Recreational 28%". */
export function boundaryValueText(left: Side, right: Side): string {
  return `${left.name} ${left.share}%, ${right.name} ${right.share}%`;
}
