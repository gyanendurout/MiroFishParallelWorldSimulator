"use client";

import { fontVariables } from "./fonts";
import "./globals.css";

type GlobalErrorProps = Readonly<{ retry: () => void }>;

/**
 * Last-resort boundary: it replaces the root layout, so it brings its own `<html>` and `<body>`. No masthead (it may
 * be what failed), no provider; it names what happened, says the work is safe and offers one recovery action.
 */
export default function GlobalError({ retry }: GlobalErrorProps) {
  return (
    <html lang="en" className={fontVariables}>
      <body>
        <main className="mx-auto flex min-h-dvh max-w-measure flex-col justify-center gap-5 px-gutter py-section">
          <p className="kicker">Interrupted</p>
          <h1 className="font-serif text-display-lg">The app stopped before it finished.</h1>
          <p className="font-serif text-lead text-ink-2 italic">
            Your scenarios, runs and reports are safe. Try again; if it keeps failing, ask whoever runs this app to check its log.
          </p>
          <div>
            <button
              type="button"
              onClick={retry}
              className="inline-flex min-h-11 items-center rounded-md bg-primary px-5 font-medium text-primary-foreground"
            >
              Try again
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
