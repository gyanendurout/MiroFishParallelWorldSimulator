import type { Metadata } from "next";
import Link from "next/link";

import { AppShell } from "@/components/layout/app-shell";
import { buttonVariants } from "@/components/ui/button-variants";

export const metadata: Metadata = { title: "Not found" };

/** 404 in the editorial voice: what happened, where to go. AppShell keeps the masthead and the skip-link target. */
export default function NotFound() {
  return (
    <AppShell trail={[{ label: "Scenarios", href: "/" }, { label: "Not found" }]}>
      <section
        aria-labelledby="not-found-title"
        className="flex max-w-measure flex-col gap-5 py-section"
      >
        <p className="kicker">
          <span className="readout">404</span> · Off the map
        </p>
        <h1 id="not-found-title" className="font-serif text-display-lg">
          No world was ever built at this address.
        </h1>
        <p className="font-serif text-lead text-ink-2 italic">
          The link may be old, or the scenario it pointed to was deleted with its runs and reports.
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-4">
          <Link href="/" className={buttonVariants({ variant: "primary" })}>
            Back to your scenarios
          </Link>
          <Link
            href="/scenarios/new"
            className="text-signal-ink underline decoration-1 underline-offset-3 hover:decoration-2"
          >
            Start a new scenario
          </Link>
        </div>
      </section>
    </AppShell>
  );
}
