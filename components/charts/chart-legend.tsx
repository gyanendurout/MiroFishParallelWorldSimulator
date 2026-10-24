import { cn } from "@/lib/utils";

export type LegendMark = "line" | "rect" | "dot";
export type LegendItem = Readonly<{
  id: string;
  label: string;
  color: string;
  mark: LegendMark;
  dimmed?: boolean;
}>;

const SWATCH: Record<LegendMark, string> = {
  line: "h-0.5 w-4 rounded-full",
  dot: "size-2 rounded-full",
  rect: "size-2.5 rounded-[1px]",
};

function Swatch({ mark, color }: Pick<LegendItem, "mark" | "color">) {
  return (
    <span aria-hidden className={cn("shrink-0", SWATCH[mark])} style={{ backgroundColor: color }} />
  );
}

type ChartLegendProps = Readonly<{
  items: readonly LegendItem[];
  onToggle?: (id: string) => void;
}>;

/** UI §7.3: above the plot, left-aligned; the swatch mirrors the mark; click or Enter isolates a series. */
export function ChartLegend({ items, onToggle }: ChartLegendProps) {
  return (
    <ul aria-label="Legend" className="flex flex-wrap gap-x-4 gap-y-1">
      {items.map((item) => (
        <li key={item.id}>
          {onToggle ? (
            <button
              type="button"
              aria-pressed={!item.dimmed}
              onClick={() => onToggle(item.id)}
              className={cn(
                "inline-flex min-h-6 cursor-pointer items-center gap-2 rounded-sm text-sm transition-colors duration-(--dur-2) hover:text-foreground pointer-coarse:min-h-11",
                item.dimmed ? "text-muted-foreground" : "text-foreground",
              )}
            >
              <Swatch mark={item.mark} color={item.color} />
              {item.label}
            </button>
          ) : (
            <span className="inline-flex min-h-6 items-center gap-2 text-sm text-foreground">
              <Swatch mark={item.mark} color={item.color} />
              {item.label}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
