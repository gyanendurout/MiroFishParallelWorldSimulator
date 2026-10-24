"use client";

import { useTheme } from "next-themes";
import type { CSSProperties } from "react";
import { Toaster as Sonner } from "sonner";

import { useMediaQuery } from "@/components/shared/use-media-query";

const VISIBLE_TOASTS = 3;
const TOAST_DURATION_MS = 5_000;

// Sonner colours its toasts through these variables on the toaster; pointing them at the scope tokens keeps toasts
// on the popover surface in both themes. Its own rules outrank single classes, hence the few `!` modifiers.
const TOKEN_STYLE = {
  "--normal-bg": "var(--popover)",
  "--normal-text": "var(--popover-foreground)",
  "--normal-border": "var(--border)",
  "--border-radius": "calc(var(--radius) + 4px)",
  zIndex: "var(--z-toast)",
} as CSSProperties;

/** UI §5.8: bottom-right from 768 px, top-center below; max 3; 5 s (errors persist via notify.error). */
export function Toaster() {
  const { resolvedTheme } = useTheme();
  const isWide = useMediaQuery("(min-width: 48rem)");
  return (
    <Sonner
      theme={resolvedTheme === "dark" ? "dark" : "light"}
      position={isWide ? "bottom-right" : "top-center"}
      visibleToasts={VISIBLE_TOASTS}
      duration={TOAST_DURATION_MS}
      style={TOKEN_STYLE}
      toastOptions={{
        classNames: {
          toast: "font-sans shadow-float!",
          description: "text-ink-2!",
          actionButton: "rounded-md! border! border-border-strong! bg-secondary! text-foreground!",
          closeButton: "border-border! bg-popover! text-muted-foreground! hover:text-foreground!",
        },
      }}
    />
  );
}
