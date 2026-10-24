"use client";

import { useEffect, useState } from "react";

const KEY = "pws-audit-rail";

/** Open/closed preference of the audit rail in localStorage (default open); every access is guarded, never required. */
export function useRailPreference(): readonly [boolean, (open: boolean) => void] {
  const [open, setOpen] = useState(true);
  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(KEY);
      // Reading the stored preference once after mount is the point of this effect.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (stored === "closed") setOpen(false);
    } catch {
      /* storage blocked: stay open */
    }
  }, []);
  const update = (next: boolean) => {
    setOpen(next);
    try {
      window.localStorage.setItem(KEY, next ? "open" : "closed");
    } catch {
      /* the preference is a convenience only */
    }
  };
  return [open, update];
}
