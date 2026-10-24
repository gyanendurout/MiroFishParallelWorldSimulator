// Re-themed per docs/UI_DESIGN_SYSTEM.md §5.0 (phase 4 plan T4.1.5).
import type * as React from "react";

import { cn } from "@/lib/utils";

// Same field treatment as Input (card surface, border-input, base outline focus, destructive border when invalid),
// at least 96 px tall and growing with its content.
function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "field-sizing-content min-h-24 w-full min-w-0 rounded-md border border-input bg-card px-3 py-2 text-base text-foreground transition-colors duration-(--dur-2) placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-45 aria-invalid:border-destructive md:text-md",
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
