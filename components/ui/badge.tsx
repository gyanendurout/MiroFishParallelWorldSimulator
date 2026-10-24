// Re-themed per docs/UI_DESIGN_SYSTEM.md §5.0 (phase 4 plan T4.1.5).
import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

// A 4 px chip (UI §3.6 controls and chips). Never signal: vermilion is for acting, and status has StatusPill.
const badgeVariants = cva(
  "group/badge inline-flex h-6 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-md border border-transparent px-2 text-xs font-medium whitespace-nowrap transition-colors duration-(--dur-2) [&>svg]:pointer-events-none [&>svg]:size-3!",
  {
    variants: {
      variant: {
        default: "bg-secondary text-secondary-foreground [a]:hover:bg-accent",
        secondary: "bg-muted text-muted-foreground [a]:hover:bg-accent",
        destructive: "border-destructive bg-card text-destructive [a]:hover:bg-accent",
        outline: "border-border-strong text-foreground [a]:hover:bg-accent",
        ghost: "text-foreground hover:bg-accent",
        link: "text-signal-ink underline underline-offset-3",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

function Badge({
  className,
  variant = "default",
  render,
  ...props
}: useRender.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(
      {
        className: cn(badgeVariants({ variant }), className),
      },
      props,
    ),
    render,
    state: {
      slot: "badge",
      variant,
    },
  });
}

export { Badge, badgeVariants };
