"use client";

// Re-themed per docs/UI_DESIGN_SYSTEM.md §5.0 (phase 4 plan T4.1.5).
import { Tabs as TabsPrimitive } from "@base-ui/react/tabs";

import { cn } from "@/lib/utils";

// Underline tabs: 2 px signal indicator, active label 600, hairline strip, no pills. On narrow screens the strip
// scrolls inside itself and its trailing edge fades out to hint at more tabs (an alpha mask, not a displayed colour;
// only the trailing edge, so the first label is never clipped); the page never scrolls sideways.
function Tabs({ className, ...props }: TabsPrimitive.Root.Props) {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      className={cn("flex flex-col gap-6", className)}
      {...props}
    />
  );
}

function TabsList({ className, ...props }: TabsPrimitive.List.Props) {
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      className={cn(
        "relative flex w-full [scrollbar-width:none] items-end gap-6 overflow-x-auto border-b border-border [mask-image:linear-gradient(to_right,black_calc(100%-1.5rem),transparent)] md:[mask-image:none]",
        className,
      )}
      {...props}
    />
  );
}

function TabsTrigger({ className, ...props }: TabsPrimitive.Tab.Props) {
  return (
    <TabsPrimitive.Tab
      data-slot="tabs-trigger"
      className={cn(
        "relative inline-flex h-11 shrink-0 items-center gap-1.5 px-0.5 text-md font-medium whitespace-nowrap text-muted-foreground transition-colors duration-(--dur-2) hover:text-foreground disabled:cursor-not-allowed disabled:opacity-45 data-active:font-semibold data-active:text-foreground [&_svg]:size-4",
        "after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:bg-primary after:opacity-0 after:transition-opacity after:duration-(--dur-3) data-active:after:opacity-100",
        className,
      )}
      {...props}
    />
  );
}

function TabsContent({ className, ...props }: TabsPrimitive.Panel.Props) {
  return (
    <TabsPrimitive.Panel data-slot="tabs-content" className={cn("flex-1", className)} {...props} />
  );
}

export { Tabs, TabsList, TabsTrigger, TabsContent };
