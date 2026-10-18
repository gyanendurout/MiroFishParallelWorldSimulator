import { CircleXIcon, TriangleAlertIcon } from "lucide-react";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { formatUsd } from "@/lib/utils/format";

export type CostLevel = "ok" | "warning" | "reached";
type CostLine = Readonly<{ label: string; amountUsd: number }>;
type CostVariant = "today" | "scenario" | "run";
type CostBadgeProps = Readonly<{
  amountUsd: number;
  capUsd?: number;
  variant: CostVariant;
  breakdown?: readonly CostLine[];
}>;

const WARNING_RATIO = 0.8;
const PERCENT = 100;
const LEVEL_TEXT: Record<CostLevel, string> = {
  ok: "text-foreground",
  warning: "text-warning-ink",
  reached: "text-destructive",
};
const LEVEL_FILL: Record<CostLevel, string> = {
  ok: "bg-foreground",
  warning: "bg-warning",
  reached: "bg-destructive",
};

/** UI §5.8: below 80% of the cap ink, 80–99% warning, ≥ 100% "Cap reached"; no cap means always ok. */
export function costLevel(amountUsd: number, capUsd?: number): CostLevel {
  if (!capUsd || capUsd <= 0) return "ok";
  const ratio = amountUsd / capUsd;
  if (ratio >= 1) return "reached";
  return ratio >= WARNING_RATIO ? "warning" : "ok";
}

export function spokenUsd(amountUsd: number): string {
  return `${amountUsd.toFixed(2)} US dollars`;
}

function visibleText(amountUsd: number, capUsd: number | undefined, variant: CostVariant): string {
  if (variant === "today") return `Today ${formatUsd(amountUsd)}`;
  return capUsd ? `${formatUsd(amountUsd)} / ${formatUsd(capUsd)}` : formatUsd(amountUsd);
}

function spokenText(amountUsd: number, capUsd: number | undefined, variant: CostVariant): string {
  const level = costLevel(amountUsd, capUsd);
  return [
    variant === "today" ? "Cost today" : "Cost",
    spokenUsd(amountUsd),
    capUsd ? `of a ${spokenUsd(capUsd)} cap` : null,
    level === "reached" ? "cap reached" : null,
  ]
    .filter(Boolean)
    .join(", ");
}

function Meter({ ratio, level }: { readonly ratio: number; readonly level: CostLevel }) {
  return (
    <span aria-hidden className="h-1.5 w-10 overflow-hidden rounded-full bg-muted">
      <span
        className={cn("block h-full rounded-full", LEVEL_FILL[level])}
        style={{ width: `${Math.min(PERCENT, ratio * PERCENT)}%` }}
      />
    </span>
  );
}

function Breakdown({ lines }: { readonly lines: readonly CostLine[] }) {
  return (
    <dl className="grid grid-cols-[1fr_auto] gap-x-4 readout text-xs">
      {lines.map((line) => (
        <div key={line.label} className="contents">
          <dt>{line.label}</dt>
          <dd className="text-right">{formatUsd(line.amountUsd)}</dd>
        </div>
      ))}
    </dl>
  );
}

/** UI §5.8 (+ §11.0 caps): readout pill, optional cap meter and breakdown tooltip; spoken amount for assistive tech. */
export function CostBadge({ amountUsd, capUsd, variant, breakdown }: CostBadgeProps) {
  const level = costLevel(amountUsd, capUsd);
  const badge = (
    <span
      className={cn(
        "inline-flex h-7 items-center gap-2 rounded-full border border-border bg-card px-2.5 readout text-sm whitespace-nowrap",
        LEVEL_TEXT[level],
      )}
    >
      <span className="sr-only">{spokenText(amountUsd, capUsd, variant)}</span>
      {level === "warning" ? <TriangleAlertIcon aria-hidden className="size-3.5" /> : null}
      {level === "reached" ? <CircleXIcon aria-hidden className="size-3.5" /> : null}
      <span aria-hidden>{visibleText(amountUsd, capUsd, variant)}</span>
      {capUsd ? <Meter ratio={amountUsd / capUsd} level={level} /> : null}
      {level === "reached" ? <span aria-hidden>Cap reached</span> : null}
    </span>
  );
  if (!breakdown?.length) return badge;
  return (
    <Tooltip>
      <TooltipTrigger render={<span tabIndex={0} className="rounded-full" />}>
        {badge}
      </TooltipTrigger>
      <TooltipContent>
        <Breakdown lines={breakdown} />
      </TooltipContent>
    </Tooltip>
  );
}
