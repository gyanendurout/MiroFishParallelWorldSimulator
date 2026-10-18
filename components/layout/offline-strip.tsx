"use client";

import { WifiOffIcon } from "lucide-react";
import { useSyncExternalStore } from "react";

const subscribe = (onChange: () => void) => {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
};

/** UI §5.1: "Offline. Live updates paused." strip under the masthead (icon + label, never colour alone). */
export function OfflineStrip() {
  const isOnline = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
  if (isOnline) return null;
  return (
    <p
      role="status"
      className="flex items-center gap-2 border-b border-border bg-warning-wash px-gutter py-2 text-sm"
    >
      <WifiOffIcon aria-hidden className="size-4 text-warning-ink" /> Offline. Live updates paused.
    </p>
  );
}
