"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

/** UI §9.1: on route change focus <main>; Next.js' route announcer reads the new title. Query-only changes keep focus. */
export function RouteFocus() {
  const pathname = usePathname();
  const previous = useRef(pathname);
  useEffect(() => {
    if (previous.current === pathname) return;
    previous.current = pathname;
    document.getElementById("main")?.focus({ preventScroll: true });
  }, [pathname]);
  return null;
}
