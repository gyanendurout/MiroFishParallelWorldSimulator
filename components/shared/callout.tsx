import {
  LightbulbIcon,
  MicroscopeIcon,
  NotebookPenIcon,
  RouteIcon,
  TriangleAlertIcon,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export type CalloutVariant = "insight" | "risk" | "method" | "limitation" | "pivot";

const VARIANTS: Record<CalloutVariant, Readonly<{ className: string; Icon: LucideIcon }>> = {
  insight: { className: "border-primary bg-signal-wash", Icon: LightbulbIcon },
  risk: { className: "border-warning bg-warning-wash", Icon: TriangleAlertIcon },
  method: { className: "border-world bg-world-wash", Icon: MicroscopeIcon },
  limitation: { className: "border-border-strong bg-transparent", Icon: NotebookPenIcon },
  pivot: { className: "border-foreground bg-card", Icon: RouteIcon },
};

type CalloutProps = Readonly<{
  variant: CalloutVariant;
  title: string;
  children: ReactNode;
  className?: string;
}>;

/**
 * UI §5.6 + §11.4 (`pivot` = "What would change our mind"): 3 px rule + wash, sans title and body; at most one per
 * section. A note, not a landmark: callouts sit inside sections and articles.
 */
export function Callout({ variant, title, children, className }: CalloutProps) {
  const { className: tone, Icon } = VARIANTS[variant];
  return (
    <div
      role="note"
      className={cn("flex flex-col gap-2 rounded-r-lg border-l-3 px-5 py-4", tone, className)}
    >
      <p className="flex items-center gap-2 font-semibold">
        <Icon aria-hidden className="size-4 shrink-0" />
        {title}
      </p>
      <div className="text-md text-foreground [&_p]:max-w-[66ch]">{children}</div>
    </div>
  );
}
