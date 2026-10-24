import Link from "next/link";
import type { ReactNode } from "react";

import { CostBadge } from "@/components/shared/cost-badge";
import { StatusPill } from "@/components/shared/status-pill";
import { cn } from "@/lib/utils";

import type { ScenarioCardModel } from "../view-models";

type ScenarioCardProps = Readonly<{
  model: ScenarioCardModel;
  /** 1-based position on the dashboard, printed as an editorial index ("01"). */
  index?: number;
  featured?: boolean;
  menu?: ReactNode;
}>;

const INDEX_DIGITS = 2;

/** Kicker (index + template) on the left; status pill and menu above the stretched link on the right. */
function CardTop({ model, index, menu }: Omit<ScenarioCardProps, "featured">) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="flex min-w-0 items-baseline gap-2 kicker">
        {index ? (
          <span className="shrink-0 readout text-muted-foreground tabular-nums">
            {String(index).padStart(INDEX_DIGITS, "0")}
          </span>
        ) : null}
        <span className="truncate">
          {model.isExample ? `Example · ${model.templateLabel}` : model.templateLabel}
        </span>
      </span>
      <span className="relative z-10 flex shrink-0 items-center gap-1">
        <StatusPill status={model.pill} label={model.pillLabel} />
        {menu}
      </span>
    </div>
  );
}

/**
 * UI §5.2: stretched-link card (one <a>), question in serif (clamped, full text in title), menu as a sibling button.
 * The link's own outline is suppressed because the whole card shows the ring via has-[a:focus-visible].
 */
export function ScenarioCard({ model, index, featured = false, menu }: ScenarioCardProps) {
  return (
    <article
      className={cn(
        "group relative flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-card px-6 pt-5 pb-6 shadow-sheet transition-[box-shadow,border-color,transform] duration-(--dur-2) hover:-translate-y-px hover:border-border-strong hover:shadow-lift has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-ring",
        featured && "md:col-span-2 md:px-8 md:pt-6 md:pb-7",
      )}
    >
      <CardTop model={model} index={index} menu={menu} />
      <h2
        title={model.question}
        className={cn(
          "line-clamp-3 max-w-[34ch] font-serif text-balance",
          featured ? "text-display-md" : "text-display-sm",
        )}
      >
        <Link
          href={model.href}
          className="outline-none after:absolute after:inset-0 after:rounded-lg after:content-['']"
        >
          {model.question}
        </Link>
      </h2>
      <footer className="mt-auto flex items-center justify-between gap-3 border-t border-border pt-3">
        <span
          className={cn(
            "readout text-sm",
            model.footerTone === "destructive" ? "text-destructive" : "text-muted-foreground",
          )}
        >
          {model.footer}
        </span>
        <span className="relative z-10">
          <CostBadge variant="scenario" amountUsd={model.costUsd} />
        </span>
      </footer>
    </article>
  );
}
