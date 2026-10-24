"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** UI §6.1: running cards refresh every 3 s, only while something runs and the tab is visible. */
export function RefreshWhileRunning({
  active,
  intervalMs,
}: {
  readonly active: boolean;
  readonly intervalMs: number;
}) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [active, intervalMs, router]);
  return null;
}
