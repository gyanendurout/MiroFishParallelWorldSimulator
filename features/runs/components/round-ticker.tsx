/** UI §2 signature: mono R08/16 with rolling digits; each digit re-mounts on change so `animate-tick` replays. */
export function RoundTicker({ round, total }: { readonly round: number; readonly total: number }) {
  const digits = `R${String(round).padStart(2, "0")}`.split("");
  return (
    <span className="readout inline-flex items-baseline text-xl font-medium">
      <span className="sr-only">
        Round {round} of {total}
      </span>
      <span aria-hidden className="inline-flex overflow-hidden">
        {digits.map((digit, i) => (
          <span key={`${i}-${digit}`} className="motion-safe:animate-tick">
            {digit}
          </span>
        ))}
      </span>
      <span aria-hidden className="text-muted-foreground">
        /{String(total).padStart(2, "0")}
      </span>
    </span>
  );
}
