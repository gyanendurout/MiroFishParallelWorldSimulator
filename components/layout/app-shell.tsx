import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

import { Masthead } from "./masthead";
import { OfflineStrip } from "./offline-strip";
import type { Crumb } from "./trail";

export type ShellWidth = "page" | "wide" | "report";

const WIDTH: Record<ShellWidth, string> = {
  page: "max-w-page",
  wide: "max-w-wide",
  report: "max-w-report",
};

type AppShellProps = Readonly<{
  trail: readonly Crumb[];
  children: ReactNode;
  banners?: ReactNode;
  cost?: ReactNode;
  width?: ShellWidth;
}>;

/** UI §5.1: masthead → offline strip → banners → <main id="main">. Rendered by every page so the trail can carry page data (PD-07). */
export function AppShell({ trail, children, banners, cost, width = "page" }: AppShellProps) {
  return (
    <>
      <Masthead trail={trail} cost={cost} />
      <OfflineStrip />
      {banners}
      {/* main is a landmark focused on route change, not an interactive control: no visible ring */}
      <main
        id="main"
        tabIndex={-1}
        className={cn(
          "mx-auto w-full px-gutter pt-stack pb-section focus:outline-none",
          WIDTH[width],
        )}
      >
        {children}
      </main>
    </>
  );
}
