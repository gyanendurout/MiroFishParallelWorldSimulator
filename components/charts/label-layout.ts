export const END_LABEL_FONT_PX = 12;
export const END_LABEL_GAP = 8;

export type LabelSlot = Readonly<{ key: string; y: number }>;
/** A direct label at a line's end: text, and the data point (x, value) it belongs to. */
export type EndLabelSpec = Readonly<{ key: string; text: string; x: number; value: number }>;

/**
 * Vertical label positions in px (y grows downward) at least `gap` apart, in the order of their anchors, kept inside
 * [top, bottom] whenever they fit: crowded labels push down, and a stack that overruns the bottom slides back up.
 */
export function spreadWithin(
  slots: readonly LabelSlot[],
  gap: number,
  top: number,
  bottom: number,
): Record<string, number> {
  const sorted = slots.toSorted((a, b) => a.y - b.y);
  const pushedDown = sorted.reduce<number[]>((placed, slot) => {
    const previous = placed.at(-1);
    return [...placed, Math.max(slot.y, top, previous === undefined ? top : previous + gap)];
  }, []);
  const slidUp = pushedDown.reduceRight<number[]>((placed, y) => {
    const next = placed[0];
    return [Math.min(y, next === undefined ? bottom : next - gap), ...placed];
  }, []);
  return Object.fromEntries(sorted.map((slot, index) => [slot.key, slidUp[index] ?? slot.y]));
}
