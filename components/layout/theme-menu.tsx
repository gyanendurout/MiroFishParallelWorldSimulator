"use client";

import { ContrastIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

import { ThemeToggle } from "./theme-toggle";

/** The masthead's theme button (≥ 768 px): a popover holding the System · Light · Dark toggle. */
export function ThemeMenu({ className }: { readonly className?: string }) {
  return (
    <Popover>
      <PopoverTrigger
        render={<Button variant="ghost" size="icon-sm" aria-label="Theme" className={className} />}
      >
        <ContrastIcon aria-hidden className="size-5" />
      </PopoverTrigger>
      <PopoverContent align="end" aria-label="Theme" className="w-auto p-2">
        <ThemeToggle />
      </PopoverContent>
    </Popover>
  );
}
