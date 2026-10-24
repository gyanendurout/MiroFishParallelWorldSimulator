"use client";

// Re-themed per docs/UI_DESIGN_SYSTEM.md §5.0 (phase 4 plan T4.1.5).
import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { LoaderCircleIcon } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

import { buttonVariants, type ButtonVariantProps } from "./button-variants";

type ButtonProps = ButtonPrimitive.Props &
  ButtonVariantProps & {
    readonly loading?: boolean;
    readonly icon?: ReactNode;
  };

/**
 * Pass `icon` on async buttons so the spinner swaps in place and the width stays locked. A client component on
 * purpose: Server Components pass `render={<Button … />}` to Base UI triggers, and only an unrendered client
 * element can receive the trigger's label and handlers. Style links with `buttonVariants` from ./button-variants.
 */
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

export { Button };
