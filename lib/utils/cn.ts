import { createCn } from "cn/config";

/**
 * Class-name merging (clsx + tailwind-merge semantics, shadcn's `cn` engine) taught the PWS scales of
 * app/globals.css `@theme inline` (docs/UI_DESIGN_SYSTEM.md §3.6–§3.8, §3.10). Without them an unknown size
 * reads as a colour, so `cn("text-display-lg", "text-foreground")` would drop the size, and `px-4 px-gutter`
 * would keep both. Add a name here whenever the token sheet adds one to these scales.
 */
export const cn = createCn({
  extend: {
    theme: {
      text: [
        "display-xl",
        "display-lg",
        "display-md",
        "display-sm",
        "lead",
        "quote",
        "prose",
        "stat",
        "hero",
      ],
      spacing: ["gutter", "stack", "section"],
      container: ["measure", "page", "report", "wide"],
      radius: ["window"],
      shadow: ["sheet", "lift", "float", "overlay", "window"],
      ease: ["enter", "exit", "move", "emphasis"],
      animate: ["arrive", "tick", "beacon", "breathe"],
      tracking: ["kicker"],
    },
  },
});
