/**
 * UI §7.4 texture fallback (print, forced colours): 45° hatching = negative bins, 135° = positive, so the angle
 * carries the sign. Rendered once in the root layout; app/globals.css switches bins to these fills.
 */
export function TexturePatterns() {
  return (
    <svg aria-hidden width="0" height="0" className="absolute">
      <defs>
        <pattern
          id="pws-tex-neg"
          width="6"
          height="6"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <path d="M0 0V6" stroke="var(--foreground)" strokeWidth="1.5" />
        </pattern>
        <pattern
          id="pws-tex-pos"
          width="6"
          height="6"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(135)"
        >
          <path d="M0 0V6" stroke="var(--foreground)" strokeWidth="1.5" />
        </pattern>
      </defs>
    </svg>
  );
}
