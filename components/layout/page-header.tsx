import type { ReactNode } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

type PageHeaderProps = Readonly<{
  kicker?: ReactNode;
  title: string;
  titleSize?: "lg" | "xl";
  dek?: string;
  meta?: readonly string[];
  actions?: ReactNode;
  className?: string;
}>;

/**
 * UI §5.1: kicker → serif question (wraps, never truncates) → dek → readout meta → actions (one primary), closed by
 * a hairline. The title spans 8/12 columns from 1024 px with the actions bottom-aligned right. Pass the primary
 * action first: below 768 px it fills the row under the title while secondary and overflow actions keep their width.
 */
export function PageHeader({
  kicker,
  title,
  titleSize = "lg",
  dek,
  meta,
  actions,
  className,
}: PageHeaderProps) {
  return (
    <header
      className={cn(
        "grid gap-5 border-b border-border pb-6 lg:grid-cols-12 lg:items-end lg:gap-x-8",
        className,
      )}
    >
      <div className="flex flex-col gap-3 lg:col-span-8">
        {kicker ? <div className="flex flex-wrap items-center gap-3">{kicker}</div> : null}
        <h1
          className={cn("font-serif", titleSize === "xl" ? "text-display-xl" : "text-display-lg")}
        >
          {title}
        </h1>
        {dek ? <p className="max-w-measure font-serif text-lead text-ink-2 italic">{dek}</p> : null}
        {meta?.length ? (
          <p className="readout text-sm text-muted-foreground">{meta.join(" · ")}</p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex flex-wrap items-center gap-2 lg:col-span-4 lg:justify-end [&>*:first-child]:flex-1 md:[&>*:first-child]:flex-none">
          {actions}
        </div>
      ) : null}
    </header>
  );
}

/** First-load skeleton: kicker 20%, title 80% / 55%, meta 40% (UI §5.1). */
export function PageHeaderSkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-3 border-b border-border pb-6">
      <Skeleton className="h-4 w-1/5" />
      <Skeleton className="h-10 w-4/5" />
      <Skeleton className="h-10 w-[55%]" />
      <Skeleton className="h-4 w-2/5" />
    </div>
  );
}
