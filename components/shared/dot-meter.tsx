import { cn } from "@/lib/utils";

const TONE = {
  ink: "bg-foreground border-foreground",
  warning: "bg-warning border-warning",
  destructive: "bg-destructive border-destructive",
} as const;

/** Ordinal meters (UI §8.4, §11.4): filled and hollow dots beside a word, never colour alone. */
export function DotMeter({
  filled,
  of,
  label,
  tone = "ink",
}: {
  readonly filled: number;
  readonly of: number;
  readonly label: string;
  readonly tone?: keyof typeof TONE;
}) {
  return (
    <span className="inline-flex items-center gap-2">
      <span aria-hidden className="inline-flex gap-1">
        {Array.from({ length: of }, (_, index) => (
          <span key={index} className={cn("size-2 rounded-full border", index < filled ? TONE[tone] : "border-border-strong bg-transparent")} />
        ))}
      </span>
      <span className="sr-only">{`${filled} of ${of}: `}</span>
      {label}
    </span>
  );
}
