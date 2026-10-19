"use client";

import { MenuIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

import { NavLink } from "./nav-link";
import { ThemeToggle } from "./theme-toggle";

/** Below 768 px: one menu button opens Scenarios, Settings and Theme (UI §4.1). */
export function MastheadMenu({ className }: { readonly className?: string }) {
  return (
    <Sheet>
      <SheetTrigger
        render={<Button variant="ghost" size="icon" aria-label="Menu" className={className} />}
      >
        <MenuIcon aria-hidden className="size-5" />
      </SheetTrigger>
      <SheetContent side="right" className="gap-6 p-6 data-[side=right]:w-[min(20rem,85vw)]">
        <SheetHeader className="p-0">
          <SheetTitle>Menu</SheetTitle>
        </SheetHeader>
        <nav aria-label="Main" className="flex flex-col gap-1">
          <NavLink href="/">Scenarios</NavLink>
          <NavLink href="/settings">Settings</NavLink>
        </nav>
        <div className="flex flex-col gap-2 border-t border-border pt-4">
          <p className="kicker">Theme</p>
          <ThemeToggle />
        </div>
      </SheetContent>
    </Sheet>
  );
}
