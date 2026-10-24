// Re-themed per docs/UI_DESIGN_SYSTEM.md §5.0 (phase 4 plan T4.1.5).
import type * as React from "react";

import { cn } from "@/lib/utils";

// A muted block that breathes only when motion is allowed; give it the radius of the content it stands for.
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden
      className={cn("rounded-md bg-muted motion-safe:animate-breathe", className)}
      {...props}
    />
  );
}

export { Skeleton };
