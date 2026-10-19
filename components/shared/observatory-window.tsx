import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

type ObservatoryWindowProps = Readonly<{
  label: string;
  header?: ReactNode;
  children: ReactNode;
  graticule?: boolean;
  className?: string;
}>;

/**
 * UI §3.5: the simulated world behind inset glass (bezel, top highlight, soft shadow, static graticule). Dark in
 * both themes; bleeds edge to edge with radius 0 below 768 px. A labelled region, so it is reachable as a landmark.
 */
export function ObservatoryWindow({
  label,
  header,
  children,
  graticule = true,
  className,
}: ObservatoryWindowProps) {
  return (
    <section
      data-surface="observatory"
      aria-label={label}
      className={cn(
        "relative -mx-gutter overflow-hidden shadow-window md:mx-0 md:rounded-window",
        graticule && "graticule",
        className,
      )}
    >
      {header}
      {children}
    </section>
  );
}
