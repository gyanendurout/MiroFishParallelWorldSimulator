"use client";

import Link from "next/link";

import { AppShell } from "@/components/layout/app-shell";
import { ErrorState } from "@/components/shared/error-state";

type RouteErrorProps = Readonly<{ error: unknown; retry: () => void }>;

/** The digest matches the server log line; the message is never shown (production messages are generic anyway). */
function digestOf(error: unknown): string | undefined {
  if (!(error instanceof Error)) return undefined;
  const { digest } = error as Error & { digest?: unknown };
  return typeof digest === "string" ? digest : undefined;
}

/**
 * Route error boundary (Next 16 `retry` re-fetches the segment). Editorial header + ErrorState: what happened, what
 * still works, what to do; the AppShell keeps the masthead and the skip-link target.
 */
export default function RouteError({ error, retry }: RouteErrorProps) {
  const digest = digestOf(error);
  return (
    <AppShell trail={[{ label: "Scenarios", href: "/" }, { label: "Something went wrong" }]}>
      <section
        aria-labelledby="route-error-title"
        className="flex max-w-measure flex-col gap-4 py-stack"
      >
        <p className="kicker">Interrupted</p>
        <h1 id="route-error-title" className="font-serif text-display-lg">
          This page stopped before it finished.
        </h1>
        <ErrorState
          title="Couldn’t load this page."
          body="Your scenarios, runs and reports are safe. Try again; if it keeps failing, copy the details for whoever runs this app."
          onRetry={retry}
          retryLabel="Try again"
          secondary={
            <Link
              href="/"
              className="inline-flex min-h-9 items-center px-2 text-signal-ink underline decoration-1 underline-offset-3 hover:decoration-2"
            >
              Back to your scenarios
            </Link>
          }
          details={digest ? { code: "INTERNAL", requestId: digest } : undefined}
        />
      </section>
    </AppShell>
  );
}
