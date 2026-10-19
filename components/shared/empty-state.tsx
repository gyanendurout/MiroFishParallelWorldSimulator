import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

type EmptyStateProps = Readonly<{
  icon?: LucideIcon;
  title: string;
  body: string;
  action?: ReactNode;
  link?: ReactNode;
  surface?: "paper" | "observatory";
  className?: string;
}>;

/**
 * UI §5.8 / §8.5: what fills this area + how to fill it + one action, as one serif line and one sans sentence. The
 * observatory variant is centred and sits on the window's graticule: render it inside an ObservatoryWindow, which
 * owns the dot grid (a second grid here would double the dots).
 */
export function EmptyState({
  icon: Icon,
  title,
  body,
  action,
  link,
  surface = "paper",
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-start gap-3 py-10",
        surface === "observatory" && "items-center px-6 text-center",
        className,
      )}
    >
      {Icon ? (
        <Icon aria-hidden strokeWidth={1.25} className="size-8 text-muted-foreground" />
      ) : null}
      <p className="max-w-[32ch] font-serif text-display-sm">{title}</p>
      <p className="max-w-[60ch] text-muted-foreground">{body}</p>
      {action || link ? (
        <div className="mt-2 flex flex-wrap items-center gap-4">
          {action}
          {link}
        </div>
      ) : null}
    </div>
  );
}
