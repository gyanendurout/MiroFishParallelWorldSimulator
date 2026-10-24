"use client";

import { useState } from "react";

import { ErrorState } from "@/components/shared/error-state";

/** Gallery-only: an inline ErrorState whose Retry works, so the button can be exercised by hand and by e2e. */
export function RetryableErrorDemo() {
  const [retries, setRetries] = useState(0);
  return (
    <div className="flex w-full max-w-xl flex-col gap-2">
      <ErrorState
        title="Couldn’t fetch example.com/launch."
        body="The site didn’t answer within 10 seconds. Try again, or paste the text instead."
        onRetry={() => setRetries((count) => count + 1)}
      />
      <p className="readout text-xs text-muted-foreground" aria-live="polite">
        Retried {retries} {retries === 1 ? "time" : "times"}
      </p>
    </div>
  );
}
