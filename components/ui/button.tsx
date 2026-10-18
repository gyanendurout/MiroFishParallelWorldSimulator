// Re-themed per docs/UI_DESIGN_SYSTEM.md §5.0 (phase 4 plan T4.1.5).
import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import { LoaderCircleIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

// Token colours, base outline focus, sizes 32/40/48 px, coarse pointers ≥ 44 px, press = 1 px down, loading swaps
// the leading icon for a spinner while the label stays. The default variant is `secondary`: vermilion appears only
// where a page asks for `variant="primary"` (one per view).
const buttonVariants = cva(
  "group/button relative inline-flex shrink-0 items-center justify-center gap-2 rounded-md border border-transparent font-medium whitespace-nowrap transition-[background-color,border-color,color,transform] duration-(--dur-2) ease-move select-none active:translate-y-px active:duration-(--dur-1) disabled:cursor-not-allowed disabled:opacity-45 aria-disabled:cursor-not-allowed aria-disabled:opacity-45 pointer-coarse:min-h-11 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        primary:
          "bg-primary text-primary-foreground hover:bg-primary-hover active:bg-primary-hover",
        secondary: "border-border-strong bg-secondary text-secondary-foreground hover:bg-accent",
        outline: "border-input bg-card text-foreground hover:bg-accent",
        ghost: "text-foreground hover:bg-accent",
        destructive:
          "bg-destructive text-destructive-foreground hover:brightness-95 active:brightness-90",
        "destructive-outline": "border-destructive bg-card text-destructive hover:bg-accent",
        link: "border-0 text-signal-ink underline decoration-1 underline-offset-3 hover:decoration-2",
      },
      size: {
        sm: "h-8 px-3 text-sm",
        md: "h-10 px-4 text-md",
        lg: "h-12 px-5 text-base",
        inline: "h-auto p-0",
        icon: "size-10 pointer-coarse:min-w-11",
        "icon-sm": "size-8 pointer-coarse:min-w-11",
      },
    },
    defaultVariants: { variant: "secondary", size: "md" },
  },
);

type ButtonProps = ButtonPrimitive.Props &
  VariantProps<typeof buttonVariants> & {
    readonly loading?: boolean;
    readonly icon?: ReactNode;
  };

/** Pass `icon` on async buttons so the spinner swaps in place and the width stays locked. */
function Button({
  className,
  variant,
  size,
  loading = false,
  icon,
  disabled,
  children,
  ...props
}: ButtonProps) {
  return (
    <ButtonPrimitive
      data-slot="button"
      aria-busy={loading || undefined}
      disabled={disabled || loading}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    >
      {loading ? <LoaderCircleIcon aria-hidden className="motion-safe:animate-spin" /> : icon}
      {children}
    </ButtonPrimitive>
  );
}

export { Button, buttonVariants };
