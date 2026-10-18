"use client";

import { ThemeProvider as NextThemesProvider } from "next-themes";
import type { ReactNode } from "react";

/** UI §3.1: class-based themes, system default, no transition flash, stored as "pws-theme". */
export function ThemeProvider({ children }: { readonly children: ReactNode }) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
      storageKey="pws-theme"
    >
      {children}
    </NextThemesProvider>
  );
}
