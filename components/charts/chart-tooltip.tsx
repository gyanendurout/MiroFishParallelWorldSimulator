export type TooltipRow = Readonly<{ key: string; label: string; value: string; color: string }>;

type ChartTooltipCardProps = Readonly<{ heading: string; rows: readonly TooltipRow[] }>;

/** UI §7.3: value first (600), series second (muted), keyed by a short line stroke; text is escaped by React. */
export function ChartTooltipCard({ heading, rows }: ChartTooltipCardProps) {
  return (
    <div className="rounded-lg border border-border bg-popover px-3 py-2 text-sm text-popover-foreground shadow-float">
      <p className="readout text-xs text-muted-foreground">{heading}</p>
      <ul className="mt-1 flex flex-col gap-0.5">
        {rows.map((row) => (
          <li key={row.key} className="flex items-center gap-2">
            <span
              aria-hidden
              className="h-0.5 w-3 shrink-0 rounded-full"
              style={{ backgroundColor: row.color }}
            />
            <span className="font-semibold">{row.value}</span>
            <span className="text-muted-foreground">{row.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
