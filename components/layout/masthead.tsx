import Link from "next/link";
import type { ReactNode } from "react";

import { APP_NAME, APP_SHORT } from "@/lib/config/app";
import { cn } from "@/lib/utils";

import { LogoMark } from "./logo-mark";
import { MastheadMenu } from "./masthead-menu";
import { NavLink } from "./nav-link";
import { ThemeMenu } from "./theme-menu";
import { backCrumb, type Crumb } from "./trail";

function Trail({ trail }: { readonly trail: readonly Crumb[] }) {
  return (
    <nav aria-label="Breadcrumb" className="hidden min-w-0 md:block">
      <ol className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
        {trail.map((crumb, index) => {
          const isLast = index === trail.length - 1;
          return (
            <li key={`${index}-${crumb.label}`} className="flex min-w-0 items-center gap-2">
              {index > 0 ? <span aria-hidden>›</span> : null}
              {crumb.href && !isLast ? (
                <Link
                  href={crumb.href}
                  title={crumb.label}
                  className="truncate underline-offset-3 hover:text-foreground hover:underline"
                >
                  {crumb.label}
                </Link>
              ) : (
                <span
                  title={crumb.label}
                  aria-current={isLast ? "page" : undefined}
                  className="truncate text-foreground"
                >
                  {crumb.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** FR-MOCK-06: CSS-only, shown when the root layout marks the body `data-mock="true"` (PD-39). */
function MockMarker() {
  return (
    <span
      data-testid="mock-marker"
      className="readout hidden h-6 shrink-0 items-center rounded-full border border-border-strong px-2 text-xs text-world-ink in-data-[mock=true]:inline-flex"
    >
      Mock
    </span>
  );
}

function Wordmark({ hasBack }: { readonly hasBack: boolean }) {
  return (
    <Link
      href="/"
      className={cn(
        // 18 px wordmark in Newsreader 500 (UI §3.9); "PWS" below 768 px. The visible text is the link's name
        // (WCAG 2.5.3 label in name), so there is no aria-label.
        "min-h-10 shrink-0 items-center gap-2 font-serif text-[1.125rem] leading-none font-medium whitespace-nowrap",
        hasBack ? "hidden md:flex" : "flex",
      )}
    >
      <LogoMark />
      <span className="hidden md:inline">{APP_NAME}</span>
      <span className="md:hidden">{APP_SHORT}</span>
    </Link>
  );
}

type MastheadProps = Readonly<{ trail: readonly Crumb[]; cost?: ReactNode }>;

/**
 * UI §4.1: sticky masthead on grained paper, 56 px (52 px below 768 px), no side rail. The double rule is a
 * hairline under the bar, a 3 px paper gap, then a stronger rule (UI §3.5).
 */
export function Masthead({ trail, cost }: MastheadProps) {
  const back = backCrumb(trail);
  return (
    <header
      data-print="hide"
      className="sticky top-0 z-(--z-header) border-b border-border-strong bg-background bg-(image:--grain) pb-0.75"
    >
      <div className="flex h-13 items-center gap-4 border-b border-border px-gutter md:h-14 md:gap-6">
        <Wordmark hasBack={back !== null} />
        <MockMarker />
        {back?.href ? (
          <Link
            href={back.href}
            className="min-h-10 min-w-0 content-center truncate text-md md:hidden"
          >
            <span aria-hidden>‹ </span>
            {back.label}
          </Link>
        ) : null}
        <Trail trail={trail} />
        <div className="ml-auto flex shrink-0 items-center gap-1 md:gap-2">
          {cost}
          <ThemeMenu className="hidden md:inline-flex" />
          <NavLink href="/settings" className="hidden md:inline-flex">
            Settings
          </NavLink>
          <MastheadMenu className="md:hidden" />
        </div>
      </div>
    </header>
  );
}
