"use client";

import { ThemeProvider as NextThemesProvider } from "next-themes";
import type { ReactNode } from "react";

/**
 * UI §3.1: class-based themes, system default, no transition flash, stored as "pws-theme". `nonce` is the per-request
 * CSP nonce (proxy.ts) for next-themes' inline pre-hydration script.
 */
export function ThemeProvider({
  children,
  nonce,
}: {
  readonly children: ReactNode;
  readonly nonce?: string;
}) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
      storageKey="pws-theme"
      nonce={nonce}
    >
      {children}
    </NextThemesProvider>
  );
}
