const TRAITS = [
  ["o", "Openness"],
  ["c", "Conscientiousness"],
  ["e", "Extraversion"],
  ["a", "Agreeableness"],
  ["n", "Neuroticism"],
] as const;
const PERCENT = 100;

type Ocean = Readonly<Record<"o" | "c" | "e" | "a" | "n", number>>;

/** Five labelled mini bars (0..1), ink on a muted track. */
export function OceanBars({ ocean }: Readonly<{ ocean: Ocean }>) {
  return (
    <dl className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-1.5 text-sm">
      {TRAITS.map(([key, label]) => (
        <div key={key} className="contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="h-1.5 rounded-full bg-muted">
            <div className="h-full rounded-full bg-foreground" style={{ width: `${Math.round(ocean[key] * PERCENT)}%` }} />
          </dd>
          <dd className="readout text-xs">{Math.round(ocean[key] * PERCENT)}</dd>
        </div>
      ))}
    </dl>
  );
}
