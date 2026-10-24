import { segmentColor } from "@/components/charts/palette";
import { initialsOf } from "@/lib/utils/format";

type AvatarSize = 24 | 28 | 32 | 40 | 56;
type AgentAvatarProps = Readonly<{ name: string; slot: number | null; size?: AvatarSize }>;

const INITIALS_SCALE = 0.38;
const MIN_TEXT_PX = 12; // nothing below 12 px (UI §3.7), even on the 24 px quote-card avatar

/**
 * UI §5.3: initials on the segment ink mixed 18% into the card, with a 2 px ring in that ink; never photos or
 * generated faces. Decorative: the agent's name is always written next to it.
 */
export function AgentAvatar({ name, slot, size = 32 }: AgentAvatarProps) {
  const ink = slot ? segmentColor(slot) : "var(--viz-other)";
  return (
    <span
      aria-hidden
      className="inline-grid shrink-0 place-items-center rounded-full leading-none font-semibold text-foreground select-none"
      style={{
        width: size,
        height: size,
        fontSize: Math.max(MIN_TEXT_PX, Math.round(size * INITIALS_SCALE)),
        backgroundColor: `color-mix(in oklab, ${ink} 18%, var(--card))`,
        boxShadow: `0 0 0 2px ${ink}`,
      }}
    >
      {initialsOf(name)}
    </span>
  );
}
